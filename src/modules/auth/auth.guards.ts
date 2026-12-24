import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { getUserBySessionToken, SESSION_COOKIE_NAME } from './auth.service.js';
import type { UserRole } from './auth.types.js';

export async function attachSessionUser(request: FastifyRequest, db: pg.Pool): Promise<void> {
  const token = request.cookies?.[SESSION_COOKIE_NAME];
  request.user = await getUserBySessionToken(db, token);
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<boolean> {
  if (!request.user) {
    reply.status(401).send({ error: 'unauthorized' });
    return false;
  }
  return true;
}

export function requireRole(role: UserRole) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<boolean> => {
    if (!request.user) {
      reply.status(401).send({ error: 'unauthorized' });
      return false;
    }
    if (request.user.role !== role) {
      reply.status(403).send({ error: 'forbidden' });
      return false;
    }
    return true;
  };
}
