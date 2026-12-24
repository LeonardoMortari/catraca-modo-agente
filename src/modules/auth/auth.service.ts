import crypto from 'node:crypto';
import type pg from 'pg';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import type { SessionUser, UserRole } from './auth.types.js';

export const SESSION_COOKIE_NAME = 'catraca_session';
const SESSION_TTL_DAYS = 7;

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

export async function createSession(db: pg.Pool, userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO sessions (token, user_id, expires_at)
     VALUES ($1, $2, NOW() + ($3 || ' days')::interval)`,
    [token, userId, String(SESSION_TTL_DAYS)],
  );
  return token;
}

export async function deleteSession(db: pg.Pool, token: string | undefined): Promise<void> {
  if (!token) return;
  await db.query('DELETE FROM sessions WHERE token = $1', [token]);
}

export async function getUserBySessionToken(
  db: pg.Pool,
  token: string | undefined,
): Promise<SessionUser | null> {
  if (!token) return null;
  const result = await db.query<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
  }>(
    `SELECT u.id, u.name, u.email, u.role
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token = $1 AND s.expires_at > NOW()`,
    [token],
  );
  return result.rows[0] ?? null;
}

export async function registerParticipant(
  db: pg.Pool,
  input: { name: string; email: string; password: string },
): Promise<{ user: SessionUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
  const passwordHash = await hashPassword(input.password);

  try {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'participant')`,
      [id, name, email, passwordHash],
    );
  } catch (err: unknown) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
      throw new AuthError(409, 'email_already_exists');
    }
    throw err;
  }

  const user: SessionUser = { id, name, email, role: 'participant' };
  const token = await createSession(db, id);
  return { user, token };
}

export async function loginUser(
  db: pg.Pool,
  input: { email: string; password: string },
): Promise<{ user: SessionUser; token: string }> {
  const email = input.email.trim().toLowerCase();
  const result = await db.query<{
    id: string;
    name: string;
    email: string;
    password_hash: string;
    role: UserRole;
  }>(
    `SELECT id, name, email, password_hash, role
     FROM users
     WHERE email = $1`,
    [email],
  );

  const row = result.rows[0];
  if (!row) {
    throw new AuthError(401, 'invalid_credentials');
  }

  const valid = await verifyPassword(input.password, row.password_hash);
  if (!valid) {
    throw new AuthError(401, 'invalid_credentials');
  }

  const user: SessionUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
  const token = await createSession(db, row.id);
  return { user, token };
}
