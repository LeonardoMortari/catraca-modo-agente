import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed } from '../src/db/seed.js';
import { createPurchase } from '../src/modules/purchases/purchase.service.js';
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

function uniqueCode(): string {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

describe('F06: Event dashboard metrics and access isolation (R04, R05, R12, R13)', () => {
  const db = createPool();
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
  let partCookie: string;
  let participantUserId: string;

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

    const loginPart = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'participante@catraca.local', password: 'Catraca123!' },
    });
    partCookie = cookieFrom(loginPart);
    participantUserId = loginPart.json().user.id;
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('returns all 6 indicators initially zeroed with availableSeats equal to capacity (C01, F06-AC01)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Inicial F06',
        startsAt: futureIso(25),
        location: 'Sala Principal',
        capacity: 2,
        priceCents: 10000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const evId = createRes.json().event.id as string;

    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });
    expect(pubRes.statusCode).toBe(200);

    const dashRes = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      availableSeats: 2,
      revenueCents: 0,
      refunded: 0,
    });
  });

  it('aggregates storefront + external (user_id NULL) sales, respects price snapshots (10000+10000+15000=35000), and counts checked-in tickets in both confirmed and checkins (R05, R12, CF-12)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Painel Completo F06',
        startsAt: futureIso(30),
        location: 'Porão Central',
        capacity: 2,
        priceCents: 10000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const evId = createRes.json().event.id as string;

    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });

    // Purchase 1 (storefront, user_id set, fast approved at R$ 100,00)
    const p1 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(p1.statusCode).toBe(202);
    const ticket1Id = p1.json().ticketId as string;

    await sleep(150);
    await processDuePaymentJobs(db);

    // Purchase 2 (storefront, slow declined ...0004) occupies 2nd seat while pending
    const p2 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000004' },
    });
    expect(p2.statusCode).toBe(202);

    const dashWhilePending = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashWhilePending.statusCode).toBe(200);
    expect(dashWhilePending.json()).toEqual({
      confirmed: 1,
      pending: 1,
      checkins: 0,
      availableSeats: 0,
      revenueCents: 10000,
      refunded: 0,
    });

    // Wait for slow card 0004 to be declined -> releases seat, excluded from revenue
    await sleep(600);
    await processDuePaymentJobs(db);

    const dashAfterDecline = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashAfterDecline.statusCode).toBe(200);
    expect(dashAfterDecline.json()).toEqual({
      confirmed: 1,
      pending: 0,
      checkins: 0,
      availableSeats: 1,
      revenueCents: 10000,
      refunded: 0,
    });

    // Purchase 3 (storefront, approved at R$ 100,00)
    const p3 = await app.inject({
      method: 'POST',
      url: `/api/events/${evId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' },
    });
    expect(p3.statusCode).toBe(202);
    await sleep(150);
    await processDuePaymentJobs(db);

    const dashTwoConfirmed = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashTwoConfirmed.statusCode).toBe(200);
    expect(dashTwoConfirmed.json()).toEqual({
      confirmed: 2,
      pending: 0,
      checkins: 0,
      availableSeats: 0,
      revenueCents: 20000,
      refunded: 0,
    });

    // Organizer A raises price to R$ 150,00 and capacity to 3
    const editRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${evId}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Painel Completo F06',
        startsAt: futureIso(30),
        location: 'Porão Central',
        capacity: 3,
        priceCents: 15000,
      },
    });
    expect(editRes.statusCode).toBe(200);

    // Purchase 4 via external/partner channel (userId = null) at new price R$ 150,00
    const externalTicket = await createPurchase(db, {
      eventId: evId,
      userId: null,
      buyerEmail: 'externo@parceiro.local',
      cardNumber: '4000000000000001',
    });
    await sleep(150);
    await processDuePaymentJobs(db);

    const extRow = await db.query<{ user_id: string | null; price_paid_cents: number }>(
      'SELECT user_id, price_paid_cents FROM tickets WHERE id = $1',
      [externalTicket.ticketId],
    );
    expect(extRow.rows[0].user_id).toBeNull();
    expect(extRow.rows[0].price_paid_cents).toBe(15000);

    const dashUnified = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashUnified.statusCode).toBe(200);
    expect(dashUnified.json()).toEqual({
      confirmed: 3,
      pending: 0,
      checkins: 0,
      availableSeats: 0,
      revenueCents: 35000,
      refunded: 0,
    });

    // Check-in 1 confirmed ticket: must remain counted in BOTH confirmed and checkins (R12)
    await db.query(
      'UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW() WHERE id = $1',
      [ticket1Id],
    );

    const dashAfterCheckin = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashAfterCheckin.statusCode).toBe(200);
    expect(dashAfterCheckin.json()).toEqual({
      confirmed: 3,
      pending: 0,
      checkins: 1,
      availableSeats: 0,
      revenueCents: 35000,
      refunded: 0,
    });
  });

  it('excludes pending, declined, cancelled, and refunded from revenueCents, counts refunded, and returns availableSeats 0 when event is cancelled (R05, R12)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Status Mistos F06',
        startsAt: futureIso(40),
        location: 'Teatro',
        capacity: 6,
        priceCents: 12000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const evId = createRes.json().event.id as string;

    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${evId}/publish`,
      headers: { cookie: orgACookie },
    });

    const fixtures: Array<{
      userId: string | null;
      status: 'confirmed' | 'pending' | 'declined' | 'cancelled' | 'refunded';
      pricePaidCents: number;
      checkedIn: boolean;
    }> = [
      { userId: participantUserId, status: 'confirmed', pricePaidCents: 12000, checkedIn: true },
      { userId: participantUserId, status: 'pending', pricePaidCents: 12000, checkedIn: false },
      { userId: null, status: 'declined', pricePaidCents: 12000, checkedIn: false },
      { userId: null, status: 'cancelled', pricePaidCents: 12000, checkedIn: false },
      { userId: participantUserId, status: 'refunded', pricePaidCents: 12000, checkedIn: false },
      { userId: null, status: 'refunded', pricePaidCents: 15000, checkedIn: false },
    ];

    for (const item of fixtures) {
      const id = `tkt_${crypto.randomBytes(6).toString('hex')}`;
      await db.query(
        `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, status, price_paid_cents, checked_in, checked_in_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          id,
          evId,
          item.userId,
          'teste-f06@catraca.local',
          uniqueCode(),
          item.status,
          item.pricePaidCents,
          item.checkedIn,
          item.checkedIn ? new Date().toISOString() : null,
        ],
      );
    }

    const dashPublished = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashPublished.statusCode).toBe(200);
    expect(dashPublished.json()).toEqual({
      confirmed: 1,
      pending: 1,
      checkins: 1,
      availableSeats: 4,
      revenueCents: 12000,
      refunded: 2,
    });

    // Cancel event and transition confirmed -> refunded and pending -> cancelled
    await db.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [evId]);
    await db.query(
      "UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'",
      [evId],
    );
    await db.query(
      "UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'",
      [evId],
    );

    const dashCancelled = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgACookie },
    });
    expect(dashCancelled.statusCode).toBe(200);
    expect(dashCancelled.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkins: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 3,
    });
  });

  it('blocks Organizer B (404), Participant (403), and unauthenticated Visitor (401) from accessing event dashboard (R13, CF-11, C05)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Restrito F06',
        startsAt: futureIso(20),
        location: 'Clube Privado',
        capacity: 10,
        priceCents: 5000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const evId = createRes.json().event.id as string;

    const resOrgB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: orgBCookie },
    });
    expect(resOrgB.statusCode).toBe(404);
    expect(resOrgB.json()).toEqual({ error: 'event_not_found' });
    expect(resOrgB.body).not.toContain('revenueCents');

    const resPart = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
      headers: { cookie: partCookie },
    });
    expect(resPart.statusCode).toBe(403);
    expect(resPart.body).not.toContain('revenueCents');

    const resVisitor = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${evId}/dashboard`,
    });
    expect(resVisitor.statusCode).toBe(401);
    expect(resVisitor.body).not.toContain('revenueCents');
  });
});
