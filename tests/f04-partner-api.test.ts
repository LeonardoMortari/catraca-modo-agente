import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { runMigrations } from '../src/db/migrate.js';
import { createPool } from '../src/db/pool.js';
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

describe('F04: Partner API fixed contract (R02, R05-R09, CF-06, CF-07, CF-08)', () => {
  const db = createPool();
  const apiKey = env.partnerApiKey;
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
        name: 'Compradora F04',
        email: `f04-buyer-${Date.now()}@example.com`,
        password: 'Password123',
      },
    });
    partCookie = cookieFrom(regPart);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('enforces X-Api-Key with 401 unauthorized on all 3 partner routes when missing or invalid', async () => {
    const routes: Array<{ method: 'GET' | 'POST'; url: string; payload?: Record<string, unknown> }> = [
      { method: 'GET', url: '/api/partner/events' },
      {
        method: 'POST',
        url: '/api/partner/events/evt_x/purchases',
        payload: { buyerEmail: 'invalid', cardNumber: '123' },
      },
      { method: 'GET', url: '/api/partner/tickets/tkt_x' },
    ];

    for (const route of routes) {
      const missingRes = await app.inject({
        method: route.method,
        url: route.url,
        payload: route.payload,
      });
      expect(missingRes.statusCode).toBe(401);
      expect(missingRes.json()).toEqual({ error: 'unauthorized' });

      const wrongRes = await app.inject({
        method: route.method,
        url: route.url,
        headers: { 'X-Api-Key': 'chave-errada' },
        payload: route.payload,
      });
      expect(wrongRes.statusCode).toBe(401);
      expect(wrongRes.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('validates body (422) before checking event existence (404), rejects draft events, and returns 404 ticket_not_found', async () => {
    // Invalid cardNumber on nonexistent event -> MUST be 422 before 404
    const badCard = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'ana@example.com', cardNumber: '123' },
    });
    expect(badCard.statusCode).toBe(422);
    expect(badCard.json()).toEqual({ error: 'invalid_request' });

    // Invalid email on nonexistent event -> 422
    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'x-api-key': apiKey },
      payload: { buyerEmail: 'email-invalido', cardNumber: '4000000000000001' },
    });
    expect(badEmail.statusCode).toBe(422);
    expect(badEmail.json()).toEqual({ error: 'invalid_request' });

    // Missing required fields -> 422
    const missingField = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'ana@example.com' },
    });
    expect(missingField.statusCode).toBe(422);
    expect(missingField.json()).toEqual({ error: 'invalid_request' });

    // Non-string cardNumber -> 422
    const nonStringCard = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'ana@example.com', cardNumber: 4000000000000001 },
    });
    expect(nonStringCard.statusCode).toBe(422);
    expect(nonStringCard.json()).toEqual({ error: 'invalid_request' });

    // Valid body on nonexistent event -> 404 event_not_available
    const notFoundEvent = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' },
    });
    expect(notFoundEvent.statusCode).toBe(404);
    expect(notFoundEvent.json()).toEqual({ error: 'event_not_available' });

    // Draft event -> hidden from GET /api/partner/events and 404 on purchase
    const draftCreate = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Rascunho F04',
        startsAt: futureIso(25),
        location: 'Porão',
        capacity: 2,
        priceCents: 10000,
      },
    });
    const draftId = draftCreate.json().event.id as string;

    const eventsBeforePublish = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'X-Api-Key': apiKey },
    });
    expect(eventsBeforePublish.statusCode).toBe(200);
    const listBefore = eventsBeforePublish.json() as Array<{ id: string }>;
    expect(Array.isArray(listBefore)).toBe(true);
    expect(listBefore.some((ev) => ev.id === draftId)).toBe(false);

    const buyDraft = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${draftId}/purchases`,
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' },
    });
    expect(buyDraft.statusCode).toBe(404);
    expect(buyDraft.json()).toEqual({ error: 'event_not_available' });

    // Nonexistent ticket -> 404 ticket_not_found
    const missingTicket = await app.inject({
      method: 'GET',
      url: '/api/partner/tickets/tkt_inexistente',
      headers: { 'X-Api-Key': apiKey },
    });
    expect(missingTicket.statusCode).toBe(404);
    expect(missingTicket.json()).toEqual({ error: 'ticket_not_found' });
  });

  it('lists published events with exact contract fields and integrates storefront + partner purchases and ticket lookup (CF-06, CF-07, CF-08)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Jazz Parceiro F04',
        startsAt: futureIso(30),
        location: 'Porão',
        capacity: 2,
        priceCents: 10000,
      },
    });
    const evId = createRes.json().event.id as string;

    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });

    // GET /api/partner/events returns exact 5 fields
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'X-Api-Key': apiKey },
    });
    expect(listRes.statusCode).toBe(200);
    const events = listRes.json() as Array<Record<string, unknown>>;
    const ev = events.find((item) => item.id === evId);
    expect(ev).toBeDefined();
    expect(Object.keys(ev!).sort()).toEqual([
      'availableSeats',
      'id',
      'name',
      'priceCents',
      'startsAt',
    ]);
    expect(ev).toMatchObject({
      id: evId,
      name: 'Jazz Parceiro F04',
      priceCents: 10000,
      availableSeats: 2,
    });

    // Purchase T1 via storefront (authenticated participant, card 0001)
    const sfRes = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(sfRes.statusCode).toBe(202);
    const t1 = sfRes.json() as { ticketId: string; code: string; status: string };

    // Partner API must be able to look up storefront ticket T1 (CF-08)
    const t1Lookup = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t1.ticketId}`,
      headers: { 'X-Api-Key': apiKey },
    });
    expect(t1Lookup.statusCode).toBe(200);
    const t1Body = t1Lookup.json() as Record<string, unknown>;
    expect(Object.keys(t1Body).sort()).toEqual([
      'checkedIn',
      'code',
      'eventId',
      'status',
      'ticketId',
    ]);
    expect(t1Body).toEqual({
      ticketId: t1.ticketId,
      code: t1.code,
      eventId: evId,
      status: 'pending',
      checkedIn: false,
    });

    // Purchase T2 via Partner API (card 0004 -> slow declined) occupies 2nd and last seat
    const partnerRes = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${evId}/purchases`,
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'parceiro@example.com', cardNumber: '4000000000000004' },
    });
    expect(partnerRes.statusCode).toBe(202);
    const t2 = partnerRes.json() as { ticketId: string; code: string; status: string };
    expect(t2.status).toBe('pending');
    expect(t2.code).toHaveLength(8);

    // Partner purchase must store user_id = NULL
    const dbT2 = await db.query<{ user_id: string | null }>(
      'SELECT user_id FROM tickets WHERE id = $1',
      [t2.ticketId],
    );
    expect(dbT2.rows[0].user_id).toBeNull();

    // Available seats should now be 0
    const listSoldOut = (
      await app.inject({
        method: 'GET',
        url: '/api/partner/events',
        headers: { 'X-Api-Key': apiKey },
      })
    ).json() as Array<{ id: string; availableSeats: number }>;
    expect(listSoldOut.find((item) => item.id === evId)?.availableSeats).toBe(0);

    // 3rd purchase via Partner API must return 409 sold_out
    const thirdRes = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${evId}/purchases`,
      headers: { 'X-Api-Key': apiKey },
      payload: { buyerEmail: 'terceiro@example.com', cardNumber: '4000000000000001' },
    });
    expect(thirdRes.statusCode).toBe(409);
    expect(thirdRes.json()).toEqual({ error: 'sold_out' });

    // Wait for simulated gateway delays and process due jobs
    await sleep(650);
    await processDuePaymentJobs(db);

    // T1 (storefront) is confirmed; T2 (partner) is declined and seat is released
    const t1After = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t1.ticketId}`,
      headers: { 'X-Api-Key': apiKey },
    });
    expect(t1After.statusCode).toBe(200);
    expect(t1After.json()).toEqual({
      ticketId: t1.ticketId,
      code: t1.code,
      eventId: evId,
      status: 'confirmed',
      checkedIn: false,
    });

    const t2After = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t2.ticketId}`,
      headers: { 'X-Api-Key': apiKey },
    });
    expect(t2After.statusCode).toBe(200);
    expect(t2After.json()).toEqual({
      ticketId: t2.ticketId,
      code: t2.code,
      eventId: evId,
      status: 'declined',
      checkedIn: false,
    });

    const listAfterRelease = (
      await app.inject({
        method: 'GET',
        url: '/api/partner/events',
        headers: { 'X-Api-Key': apiKey },
      })
    ).json() as Array<{ id: string; availableSeats: number }>;
    expect(listAfterRelease.find((item) => item.id === evId)?.availableSeats).toBe(1);
  });

  it('guarantees exact capacity under 30 simultaneous Partner API purchases in 2 independent rounds (CF-07, R07)', async () => {
    for (const round of [1, 2]) {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/organizer/events',
        headers: { cookie: orgACookie },
        payload: {
          name: `Concorrência Partner F04 Rodada ${round}`,
          startsAt: futureIso(30),
          location: 'Arena',
          capacity: 5,
          priceCents: 2500,
        },
      });
      const evId = createRes.json().event.id as string;

      await app.inject({
        method: 'POST',
        url: `/api/organizer/events/${evId}/publish`,
        headers: { cookie: orgACookie },
      });

      const responses = await Promise.all(
        Array.from({ length: 30 }, (_, idx) =>
          app.inject({
            method: 'POST',
            url: `/api/partner/events/${evId}/purchases`,
            headers: { 'X-Api-Key': apiKey },
            payload: {
              buyerEmail: `partner-r${round}-${idx}@example.com`,
              cardNumber: '4000000000000001',
            },
          }),
        ),
      );

      const accepted = responses.filter((r) => r.statusCode === 202);
      const soldOut = responses.filter((r) => r.statusCode === 409);
      expect(accepted).toHaveLength(5);
      expect(soldOut).toHaveLength(25);
      for (const r of soldOut) {
        expect(r.json()).toEqual({ error: 'sold_out' });
      }

      const dbCount = await db.query<{ cnt: number }>(
        'SELECT COUNT(*)::int AS cnt FROM tickets WHERE event_id = $1',
        [evId],
      );
      expect(dbCount.rows[0].cnt).toBe(5);

      await sleep(150);
      await processDuePaymentJobs(db);

      for (const r of accepted) {
        const { ticketId } = r.json() as { ticketId: string };
        const lookup = await app.inject({
          method: 'GET',
          url: `/api/partner/tickets/${ticketId}`,
          headers: { 'X-Api-Key': apiKey },
        });
        expect(lookup.statusCode).toBe(200);
        expect(lookup.json().status).toBe('confirmed');
      }

      const listAfter = (
        await app.inject({
          method: 'GET',
          url: '/api/partner/events',
          headers: { 'X-Api-Key': apiKey },
        })
      ).json() as Array<{ id: string; availableSeats: number }>;
      expect(listAfter.find((item) => item.id === evId)?.availableSeats).toBe(0);
    }
  });
});
