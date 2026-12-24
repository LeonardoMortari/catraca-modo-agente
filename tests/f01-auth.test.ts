import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed, SEED_USERS } from '../src/db/seed.js';

function extractCookieHeader(res: { headers: Record<string, unknown> }): string {
  const setCookie = res.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : String(setCookie ?? '');
  return raw.split(';')[0];
}

describe('F01: Auth, accounts and access control (R13)', () => {
  const db = createPool();
  let app: FastifyInstance;

  beforeAll(async () => {
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db, logger: false });
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('registers a participant, authenticates /me, logs out and clears session (F01-AC01)', async () => {
    const email = `part-${Date.now()}@example.com`;
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Ana Teste', email, password: 'Password123' },
    });

    expect(regRes.statusCode).toBe(201);
    const body = regRes.json();
    expect(body.user.email).toBe(email);
    expect(body.user.role).toBe('participant');
    const cookie = extractCookieHeader(regRes);
    expect(cookie).toContain('catraca_session=');

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.email).toBe(email);

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(logoutRes.statusCode).toBe(200);

    const meAfterLogout = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie },
    });
    expect(meAfterLogout.json().user).toBeNull();
  });

  it('logs in all seed accounts after re-running idempotent seed (F01-AC02)', async () => {
    await runSeed(db);
    for (const seedUser of SEED_USERS) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: seedUser.email, password: seedUser.password },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.role).toBe(seedUser.role);
    }
  });

  it('blocks visitor (401) and participant (403) from organizer endpoints while allowing organizer (F01-AC03, R13)', async () => {
    const visitorRes = await app.inject({ method: 'GET', url: '/api/organizer/ping' });
    expect(visitorRes.statusCode).toBe(401);

    const partLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'participante@catraca.local', password: 'Catraca123!' },
    });
    const partCookie = extractCookieHeader(partLogin);
    const partRes = await app.inject({
      method: 'GET',
      url: '/api/organizer/ping',
      headers: { cookie: partCookie },
    });
    expect(partRes.statusCode).toBe(403);

    const orgLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'org-a@catraca.local', password: 'Catraca123!' },
    });
    const orgCookie = extractCookieHeader(orgLogin);
    const orgRes = await app.inject({
      method: 'GET',
      url: '/api/organizer/ping',
      headers: { cookie: orgCookie },
    });
    expect(orgRes.statusCode).toBe(200);
    expect(orgRes.json().organizerId).toBe('usr_org_a');
  });

  it('prevents self-registering as organizer even when role is passed in body (F01-AC04, R13)', async () => {
    const email = `sneaky-${Date.now()}@example.com`;
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Sneaky', email, password: 'Password123', role: 'organizer' },
    });
    expect(regRes.statusCode).toBe(201);
    expect(regRes.json().user.role).toBe('participant');

    const cookie = extractCookieHeader(regRes);
    const orgRes = await app.inject({
      method: 'GET',
      url: '/api/organizer/ping',
      headers: { cookie },
    });
    expect(orgRes.statusCode).toBe(403);
  });
});
