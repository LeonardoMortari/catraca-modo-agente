import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed } from '../src/db/seed.js';

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const sc = res.headers['set-cookie'];
  const raw = Array.isArray(sc) ? sc[0] : String(sc ?? '');
  return raw.split(';')[0];
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

function pastIso(daysAgo = 1): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

describe('F02: Event management, storefront and organizer isolation (R01-R04, R13)', () => {
  const db = createPool();
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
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
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('rejects past date, zero capacity, and zero price on create and edit (R01)', async () => {
    const pastCreate = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Passado',
        startsAt: pastIso(1),
        location: 'Bar',
        capacity: 10,
        priceCents: 5000,
      },
    });
    expect(pastCreate.statusCode).toBe(422);

    const zeroCap = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Sem Lotação',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 0,
        priceCents: 5000,
      },
    });
    expect(zeroCap.statusCode).toBe(422);

    const zeroPrice = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Grátis',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 10,
        priceCents: 0,
      },
    });
    expect(zeroPrice.statusCode).toBe(422);

    const validCreate = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Válido F02',
        startsAt: futureIso(15),
        location: 'Porão',
        capacity: 5,
        priceCents: 10000,
      },
    });
    expect(validCreate.statusCode).toBe(201);
    const evId = validCreate.json().event.id;

    const pastEdit = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${evId}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Editado Passado',
        startsAt: pastIso(2),
        location: 'Porão',
        capacity: 5,
        priceCents: 10000,
      },
    });
    expect(pastEdit.statusCode).toBe(422);
  });

  it('starts as draft hidden from storefront, publishes to storefront, edits validly, and isolates Organizers A and B (R02, R03, R04, R13)', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Jazz no Porão F02',
        startsAt: futureIso(30),
        location: 'Porão Central',
        capacity: 2,
        priceCents: 10000,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const ev = createRes.json().event;
    expect(ev.status).toBe('draft');

    const publicDraft = await app.inject({ method: 'GET', url: '/api/events' });
    expect(publicDraft.json().events.some((e: { id: string }) => e.id === ev.id)).toBe(false);

    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${ev.id}/publish`,
      headers: { cookie: orgACookie },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().event.status).toBe('published');

    const publicAfter = await app.inject({ method: 'GET', url: '/api/events' });
    const found = publicAfter.json().events.find((e: { id: string }) => e.id === ev.id);
    expect(found).toBeDefined();
    expect(found.priceCents).toBe(10000);
    expect(found.availableSeats).toBe(2);

    const editRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${ev.id}`,
      headers: { cookie: orgACookie },
      payload: {
        name: 'Jazz no Porão F02 Editado',
        startsAt: futureIso(35),
        location: 'Porão Central',
        capacity: 3,
        priceCents: 15000,
      },
    });
    expect(editRes.statusCode).toBe(200);
    expect(editRes.json().event.capacity).toBe(3);
    expect(editRes.json().event.priceCents).toBe(15000);

    // Organizer B isolation (R13, CF-02)
    const listB = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      headers: { cookie: orgBCookie },
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().events.some((e: { id: string }) => e.id === ev.id)).toBe(false);

    const directB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${ev.id}`,
      headers: { cookie: orgBCookie },
    });
    expect(directB.statusCode).toBe(404);
    expect(directB.body).not.toContain('Jazz no Porão');

    // Participant and visitor blocked (R13, CF-01)
    const directPart = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${ev.id}`,
      headers: { cookie: partCookie },
    });
    expect(directPart.statusCode).toBe(403);
    expect(directPart.body).not.toContain('Jazz no Porão');

    const directVisitor = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${ev.id}`,
    });
    expect(directVisitor.statusCode).toBe(401);
  });
});
