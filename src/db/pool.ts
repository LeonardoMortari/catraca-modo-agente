import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export function createPool(connectionString = env.databaseUrl): pg.Pool {
  return new Pool({
    connectionString,
    max: 50,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
}

export const pool = createPool();
