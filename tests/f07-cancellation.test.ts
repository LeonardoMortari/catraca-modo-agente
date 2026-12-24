import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { env } from '../src/config/env.js';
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

describe('F07: Irreversible event cancellation and full cross-feature integration (R02, R05, R10-R13, CF-13..CF-17)', () => {
  const db = createPool();
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
  let partCookie: string;
  const apiKeyHeader = { 'x-api-key': env.partnerApiKey };

  beforeAll(async () => {
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db, logger: false });

    orgACookie = cookieFrom(
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'org-a@catraca.local', password: 'Catraca123!' },
      }),
    );

    orgBCookie = cookieFrom(
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'org-b@catraca.local', password: 'Catraca123!' },
      }),
    );

    partCookie = cookieFrom(
      await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'participante@catraca.local', password: 'Catraca123!' },
      }),
    );
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('cancels published event irreversibly, refunds confirmed, cancels pending, resists late gateway callback, blocks storefront/API/edit/checkin and zeros dashboard revenue (CF-13..CF-17)', async () => {
    // 1. Create and publish E3 (capacity 5, R$ 50,00)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Cancelamento E3',
        startsAt: futureIso(30),
        location: 'Teatro',
        capacity: 5,
        priceCents: 5000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const e3Id = createRes.json().event.id as string;

    // Draft cannot be cancelled
    const cancelDraft = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/cancel`,
      headers: { cookie: orgACookie },
    });
    expect(cancelDraft.statusCode).toBe(409);

    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/publish`,
      headers: { cookie: orgACookie },
    });

    // 2. Partner API slow approval purchase (card 0003 -> T5) + fast approval (card 0001 -> T6) + storefront purchase (T7)
    const t5Res = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${e3Id}/purchases`,
      headers: apiKeyHeader,
      payload: { buyerEmail: 't5@example.com', cardNumber: '4000000000000003' },
    });
    expect(t5Res.statusCode).toBe(202);
    const t5 = t5Res.json() as { ticketId: string; code: string };

    const t6Res = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${e3Id}/purchases`,
      headers: apiKeyHeader,
      payload: { buyerEmail: 't6@example.com', cardNumber: '4000000000000001' },
    });
    expect(t6Res.statusCode).toBe(202);
    const t6 = t6Res.json() as { ticketId: string; code: string };

    const t7Res = await app.inject({
      method: 'POST',
      url: `/api/events/${e3Id}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(t7Res.statusCode).toBe(202);
    const t7 = t7Res.json() as { ticketId: string; code: string };

    // Wait only for fast cards (0001: 50-100ms in test env) while slow card (0003: 300-500ms) is still pending
    await sleep(150);
    await processDuePaymentJobs(db);

    const t5Before = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t5.ticketId}`,
      headers: apiKeyHeader,
    });
    const t6Before = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t6.ticketId}`,
      headers: apiKeyHeader,
    });
    expect(t5Before.json().status).toBe('pending');
    expect(t6Before.json().status).toBe('confirmed');

    // 3. Cancel E3 while T5 is still pending and T6/T7 are confirmed
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/cancel`,
      headers: { cookie: orgACookie },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().event.status).toBe('cancelled');
    expect(cancelRes.json().refundedCount).toBe(2);
    expect(cancelRes.json().cancelledCount).toBe(1);

    // 4. CF-13: removed from storefront, edit and republish blocked
    const storefrontRes = await app.inject({ method: 'GET', url: '/api/events' });
    expect(storefrontRes.json().events.some((e: { id: string }) => e.id === e3Id)).toBe(false);

    const editCancelled = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${e3Id}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Tentativa Edição',
        startsAt: futureIso(40),
        location: 'Outro',
        capacity: 10,
        priceCents: 6000,
      },
    });
    expect(editCancelled.statusCode).toBe(409);

    const republishCancelled = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/publish`,
      headers: { cookie: orgACookie },
    });
    expect(republishCancelled.statusCode).toBe(409);

    const cancelAgain = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/cancel`,
      headers: { cookie: orgACookie },
    });
    expect(cancelAgain.statusCode).toBe(409);

    // 5. CF-15: removed from partner API listing and purchases rejected with 404 event_not_available
    const partnerEvents = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: apiKeyHeader,
    });
    expect(partnerEvents.json().some((e: { id: string }) => e.id === e3Id)).toBe(false);

    const partnerBuyCancelled = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${e3Id}/purchases`,
      headers: apiKeyHeader,
      payload: { buyerEmail: 'late@example.com', cardNumber: '4000000000000001' },
    });
    expect(partnerBuyCancelled.statusCode).toBe(404);
    expect(partnerBuyCancelled.json()).toEqual({ error: 'event_not_available' });

    // 6. CF-14: T6/T7 refunded, T5 cancelled immediately, and T5 STAYS cancelled after slow gateway completes!
    const t5AfterCancel = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t5.ticketId}`,
      headers: apiKeyHeader,
    });
    const t6AfterCancel = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t6.ticketId}`,
      headers: apiKeyHeader,
    });
    expect(t5AfterCancel.json().status).toBe('cancelled');
    expect(t6AfterCancel.json().status).toBe('refunded');

    await sleep(500);
    await processDuePaymentJobs(db);

    const t5AfterLateGateway = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${t5.ticketId}`,
      headers: apiKeyHeader,
    });
    expect(t5AfterLateGateway.json().status).toBe('cancelled');

    const myTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      headers: { cookie: partCookie },
    });
    const myT7 = (myTicketsRes.json().tickets as Array<{ ticketId: string; status: string }>).find(
      (t) => t.ticketId === t7.ticketId,
    );
    expect(myT7?.status).toBe('refunded');

    // 7. CF-16: check-in of C6 on cancelled E3 returns "Evento cancelado" (R10)
    const checkinC6 = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e3Id}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: t6.code },
    });
    expect(checkinC6.statusCode).toBe(200);
    expect(checkinC6.json().allowed).toBe(false);
    expect(checkinC6.json().message).toBe('Evento cancelado');

    // 8. CF-17: dashboard shows Confirmed 0, Pending 0, Checkins 0, Available 0, Revenue 0, Refunded 2
    const dashRes = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${e3Id}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 2,
    });
  });

  it('blocks Organizer B, participant and visitor from cancelling Organizer A event (R13, CF-13)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Protegido F07',
        startsAt: futureIso(30),
        location: 'Clube',
        capacity: 5,
        priceCents: 3000,
      },
    });
    const evId = createRes.json().event.id as string;
    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });

    const byOrgB = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/cancel`,
      headers: { cookie: orgBCookie },
    });
    expect(byOrgB.statusCode).toBe(404);

    const byPart = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/cancel`,
      headers: { cookie: partCookie },
    });
    expect(byPart.statusCode).toBe(403);

    const byVisitor = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/cancel`,
    });
    expect(byVisitor.statusCode).toBe(401);

    // Still published
    const evCheck = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}`,
      headers: { cookie: orgACookie },
    });
    expect(evCheck.json().event.status).toBe('published');
  });
});
