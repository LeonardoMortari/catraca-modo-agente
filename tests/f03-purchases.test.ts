import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed } from '../src/db/seed.js';
import { processDuePaymentJobs } from '../src/modules/purchases/gateway.worker.js';

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const sc = res.headers['set-cookie'];
  const raw = Array.isArray(sc) ? sc[0] : String(sc ?? '');
  return raw.split(';')[0];
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('F03: Purchases, concurrency lock, simulated gateway and My Tickets (R03, R05-R09)', () => {
  const db = createPool();
  let app: FastifyInstance;
  let orgACookie: string;
  let partCookie: string;

  beforeAll(async () => {
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db, logger: false });

    const loginA = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'org-a@catraca.local', password: 'Catraca123!' },
    });
    orgACookie = cookieFrom(loginA);

    const regPart = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Compradora F03',
        email: `f03-buyer-${Date.now()}@example.com`,
        password: 'Password123',
      },
    });
    partCookie = cookieFrom(regPart);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('rejects draft purchase (CF-04) and invalid card numbers before creating ticket (R06)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Rascunho F03',
        startsAt: futureIso(20),
        location: 'Bar',
        capacity: 2,
        priceCents: 10000,
      },
    });
    const draftId = createRes.json().event.id;

    const buyDraft = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(buyDraft.statusCode).toBe(404);
    expect(buyDraft.json()).toEqual({ error: 'event_not_available' });

    const badCard = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '123' },
    });
    expect(badCard.statusCode).toBe(422);
    expect(badCard.json()).toEqual({ error: 'invalid_request' });
  });

  it('handles full purchase lifecycle, seat hold/release on 0004, capacity lock and price snapshot (R03, R05, R06, R08, R09, CF-03, CF-05)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Ciclo F03',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: 2,
        priceCents: 10000,
      },
    });
    const evId = createRes.json().event.id;
    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });

    // Purchase 1 (card 0001 -> fast approved)
    const p1 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(p1.statusCode).toBe(202);
    const t1 = p1.json();
    expect(t1.status).toBe('pending');
    expect(t1.code).toHaveLength(8);

    // Purchase 2 (card 0004 -> slow declined) occupies last seat
    const p2 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000004' },
    });
    expect(p2.statusCode).toBe(202);
    const t2 = p2.json();

    // Sold out while p2 is still pending
    const pSoldOut = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(pSoldOut.statusCode).toBe(409);
    expect(pSoldOut.json()).toEqual({ error: 'sold_out' });

    // Reducing capacity below occupied (2) must fail (R03)
    const reduceCap = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${evId}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Ciclo F03',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: 1,
        priceCents: 10000,
      },
    });
    expect(reduceCap.statusCode).toBe(409);
    expect(reduceCap.json()).toEqual({ error: 'capacity_below_occupied' });

    // Wait for fast + slow test gateway delays and process jobs
    await sleep(650);
    await processDuePaymentJobs(db);

    // Check my tickets: t1 confirmed, t2 declined
    const myTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      headers: { cookie: partCookie },
    });
    expect(myTicketsRes.statusCode).toBe(200);
    const myTickets = myTicketsRes.json().tickets as Array<{
      ticketId: string;
      status: string;
      pricePaidCents: number;
    }>;
    expect(myTickets.find((t) => t.ticketId === t1.ticketId)?.status).toBe('confirmed');
    expect(myTickets.find((t) => t.ticketId === t2.ticketId)?.status).toBe('declined');

    // Seat released after t2 declined -> availableSeats should be 1
    const pubList = await app.inject({ method: 'GET', url: '/api/events' });
    const pubEv = pubList.json().events.find((e: { id: string }) => e.id === evId);
    expect(pubEv.availableSeats).toBe(1);

    // Increase capacity to 3 and change price to 15000 (R03)
    const editOk = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${evId}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Ciclo F03',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: 3,
        priceCents: 15000,
      },
    });
    expect(editOk.statusCode).toBe(200);

    // New purchase must snapshot new price (15000), while t1 keeps 10000
    const p3 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(p3.statusCode).toBe(202);
    const t3 = p3.json();

    const myTicketsAfter = (
      await app.inject({
        method: 'GET',
        url: '/api/my-tickets',
        headers: { cookie: partCookie },
      })
    ).json().tickets as Array<{ ticketId: string; pricePaidCents: number }>;

    expect(myTicketsAfter.find((t) => t.ticketId === t1.ticketId)?.pricePaidCents).toBe(10000);
    expect(myTicketsAfter.find((t) => t.ticketId === t3.ticketId)?.pricePaidCents).toBe(15000);
  });

  it('guarantees exact capacity under 30 simultaneous purchases in 2 independent rounds (R07)', async () => {
    for (const round of [1, 2]) {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/organizer/events',
        headers: { cookie: orgACookie },
        payload: {
          name: `Concorrência F03 Rodada ${round}`,
          startsAt: futureIso(30),
          location: 'Arena',
          capacity: 5,
          priceCents: 1000,
        },
      });
      const evId = createRes.json().event.id;
      await app.inject({
        method: 'POST',
        url: `/api/organizer/events/${evId}/publish`,
        headers: { cookie: orgACookie },
      });

      const responses = await Promise.all(
        Array.from({ length: 30 }, () =>
          app.inject({
            method: 'POST',
            url: `/api/events/${evId}/purchases`,
            headers: { cookie: partCookie },
            payload: { cardNumber: '4000000000000001' },
          }),
        ),
      );

      const count202 = responses.filter((r) => r.statusCode === 202).length;
      const count409 = responses.filter((r) => r.statusCode === 409).length;
      expect(count202).toBe(5);
      expect(count409).toBe(25);

      const dbCount = await db.query<{ cnt: number }>(
        'SELECT COUNT(*)::int AS cnt FROM tickets WHERE event_id = $1',
        [evId],
      );
      expect(dbCount.rows[0].cnt).toBe(5);
    }
  });
});
