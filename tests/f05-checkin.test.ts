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

describe('F05: Ticket check-in precedence, concurrency and tenant isolation (R04, R09, R10, R13)', () => {
  const db = createPool();
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
  let partCookie: string;

  async function createAndPublishEvent(cookie: string, name: string): Promise<string> {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie },
      payload: {
        name,
        startsAt: futureIso(30),
        location: 'Casa de Shows F05',
        capacity: 10,
        priceCents: 10000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const eventId = createRes.json().event.id as string;

    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/publish`,
      headers: { cookie },
    });
    expect(pubRes.statusCode).toBe(200);
    return eventId;
  }

  async function buyTicket(eventId: string, cardNumber: string): Promise<{ ticketId: string; code: string }> {
    const res = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber },
    });
    expect(res.statusCode).toBe(202);
    const body = res.json() as { ticketId: string; code: string };
    return { ticketId: body.ticketId, code: body.code };
  }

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

    const loginB = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'org-b@catraca.local', password: 'Catraca123!' },
    });
    orgBCookie = cookieFrom(loginB);

    const regPart = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Participante F05',
        email: `f05-buyer-${Date.now()}@example.com`,
        password: 'Password123',
      },
    });
    partCookie = cookieFrom(regPart);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('enforces all 5 literal R10 check-in messages in exact precedence order (CF-10)', async () => {
    const e1 = await createAndPublishEvent(orgACookie, 'Evento F05 E1');
    const e2 = await createAndPublishEvent(orgBCookie, 'Evento F05 E2');

    // Buy confirmed (C1), declined (C2) in E1, and confirmed (C3) in E2
    const c1 = await buyTicket(e1, '4000000000000001');
    const c2 = await buyTicket(e1, '4000000000000002');
    const c3 = await buyTicket(e2, '4000000000000001');

    // Process fast gateway jobs (50-100ms in test env)
    await sleep(150);
    await processDuePaymentJobs(db);

    // Buy pending ticket in E1 using slow card (300-500ms in test env) and test immediately
    const cPending = await buyTicket(e1, '4000000000000004');

    // 1a. Non-existent code -> Ingresso inválido para este evento
    const nonexistentRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: 'ZZZZZZZZ' },
    });
    expect(nonexistentRes.statusCode).toBe(200);
    expect(nonexistentRes.json()).toEqual({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });

    // 1b. Code belonging to another organizer's event E2 tested on E1 -> Ingresso inválido para este evento
    const wrongEventRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: c3.code },
    });
    expect(wrongEventRes.statusCode).toBe(200);
    expect(wrongEventRes.json()).toEqual({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });

    // Ensure C3 in E2 was NOT checked in
    const c3Db = await db.query<{ checked_in: boolean }>(
      'SELECT checked_in FROM tickets WHERE id = $1',
      [c3.ticketId],
    );
    expect(c3Db.rows[0].checked_in).toBe(false);

    // 3a. Declined ticket -> Ingresso não confirmado
    const declinedRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: c2.code },
    });
    expect(declinedRes.statusCode).toBe(200);
    expect(declinedRes.json()).toEqual({
      allowed: false,
      reason: 'not_confirmed',
      message: 'Ingresso não confirmado',
    });

    // 3b. Pending ticket -> Ingresso não confirmado
    const pendingRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: cPending.code },
    });
    expect(pendingRes.statusCode).toBe(200);
    expect(pendingRes.json()).toEqual({
      allowed: false,
      reason: 'not_confirmed',
      message: 'Ingresso não confirmado',
    });

    // 5. Valid confirmed ticket (also verifies trim + uppercase normalization) -> Entrada liberada
    const firstCheckinRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: `  ${c1.code.toLowerCase()}  ` },
    });
    expect(firstCheckinRes.statusCode).toBe(200);
    expect(firstCheckinRes.json()).toEqual({
      allowed: true,
      reason: 'ok',
      message: 'Entrada liberada',
    });

    // Verify DB: checked_in = true, checked_in_at IS NOT NULL, status remains 'confirmed'
    const c1Db = await db.query<{ status: string; checked_in: boolean; checked_in_at: Date | null }>(
      'SELECT status, checked_in, checked_in_at FROM tickets WHERE id = $1',
      [c1.ticketId],
    );
    expect(c1Db.rows[0].status).toBe('confirmed');
    expect(c1Db.rows[0].checked_in).toBe(true);
    expect(c1Db.rows[0].checked_in_at).not.toBeNull();

    // 4. Second check-in attempt on C1 -> Ingresso já utilizado
    const secondCheckinRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: c1.code },
    });
    expect(secondCheckinRes.statusCode).toBe(200);
    expect(secondCheckinRes.json()).toEqual({
      allowed: false,
      reason: 'already_used',
      message: 'Ingresso já utilizado',
    });

    // 2. Cancelled event with refunded ticket must return "Evento cancelado" (NOT "Ingresso não confirmado")
    const eCancelled = await createAndPublishEvent(orgACookie, 'Evento F05 Cancelado');
    const cRefunded = await buyTicket(eCancelled, '4000000000000001');
    await sleep(150);
    await processDuePaymentJobs(db);

    await db.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [eCancelled]);
    await db.query("UPDATE tickets SET status = 'refunded' WHERE id = $1", [cRefunded.ticketId]);

    const cancelledTicketRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eCancelled}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: cRefunded.code },
    });
    expect(cancelledTicketRes.statusCode).toBe(200);
    expect(cancelledTicketRes.json()).toEqual({
      allowed: false,
      reason: 'event_cancelled',
      message: 'Evento cancelado',
    });

    // Rule 1 still precedes Rule 2: invalid ticket code on cancelled event -> Ingresso inválido para este evento
    const invalidOnCancelledRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eCancelled}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: 'ZZZZZZZZ' },
    });
    expect(invalidOnCancelledRes.statusCode).toBe(200);
    expect(invalidOnCancelledRes.json()).toEqual({
      allowed: false,
      reason: 'invalid_ticket',
      message: 'Ingresso inválido para este evento',
    });

    // Rule 2 precedes Rule 4: already-used ticket on cancelled event -> Evento cancelado
    await db.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [e1]);
    const usedOnCancelledRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${e1}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: c1.code },
    });
    expect(usedOnCancelledRes.statusCode).toBe(200);
    expect(usedOnCancelledRes.json()).toEqual({
      allowed: false,
      reason: 'event_cancelled',
      message: 'Evento cancelado',
    });
  });

  it('prevents duplicate check-in under concurrent requests via row lock (R10)', async () => {
    const evId = await createAndPublishEvent(orgACookie, 'Evento F05 Concorrência');
    const ticket = await buyTicket(evId, '4000000000000001');
    await sleep(150);
    await processDuePaymentJobs(db);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/organizer/events/${evId}/checkin`,
          headers: { cookie: orgACookie },
          payload: { code: ticket.code },
        }),
      ),
    );

    const bodies = responses.map((r) => r.json() as { allowed: boolean; reason: string; message: string });
    const allowedCount = bodies.filter((b) => b.allowed && b.reason === 'ok' && b.message === 'Entrada liberada').length;
    const alreadyUsedCount = bodies.filter(
      (b) => !b.allowed && b.reason === 'already_used' && b.message === 'Ingresso já utilizado',
    ).length;

    expect(allowedCount).toBe(1);
    expect(alreadyUsedCount).toBe(9);
  });

  it('enforces tenant and role isolation (R13, CF-09) and validates input', async () => {
    const evId = await createAndPublishEvent(orgACookie, 'Evento F05 Isolamento');
    const ticket = await buyTicket(evId, '4000000000000001');
    await sleep(150);
    await processDuePaymentJobs(db);

    // Organizer B -> 404
    const orgBRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/checkin`,
      headers: { cookie: orgBCookie },
      payload: { code: ticket.code },
    });
    expect(orgBRes.statusCode).toBe(404);

    // Participant -> 403
    const partRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/checkin`,
      headers: { cookie: partCookie },
      payload: { code: ticket.code },
    });
    expect(partRes.statusCode).toBe(403);

    // Visitor (unauthenticated) -> 401
    const visitorRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/checkin`,
      payload: { code: ticket.code },
    });
    expect(visitorRes.statusCode).toBe(401);

    // Blank code by Owner -> 422
    const blankCodeRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/checkin`,
      headers: { cookie: orgACookie },
      payload: { code: '   ' },
    });
    expect(blankCodeRes.statusCode).toBe(422);
    expect(blankCodeRes.json()).toEqual({ error: 'invalid_request' });

    // Ticket must remain unused
    const dbRow = await db.query<{ status: string; checked_in: boolean }>(
      'SELECT status, checked_in FROM tickets WHERE id = $1',
      [ticket.ticketId],
    );
    expect(dbRow.rows[0].status).toBe('confirmed');
    expect(dbRow.rows[0].checked_in).toBe(false);
  });
});
