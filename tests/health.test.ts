import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import { runSeed, SEED_USERS } from '../src/db/seed.js';

describe('Harness baseline: health, migrations and idempotent seed', () => {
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

  it('responds 200 on GET /health', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', service: 'catraca' });
  });

  it('runs seed idempotently without duplicating users', async () => {
    await expect(runSeed(db)).resolves.toBeUndefined();

    const result = await db.query<{ email: string; role: string }>(
      'SELECT email, role FROM users WHERE email = ANY($1) ORDER BY email',
      [SEED_USERS.map((u) => u.email.toLowerCase())],
    );

    expect(result.rows).toHaveLength(3);
    expect(result.rows.filter((r) => r.role === 'organizer')).toHaveLength(2);
    expect(result.rows.filter((r) => r.role === 'participant')).toHaveLength(1);
  });
});
