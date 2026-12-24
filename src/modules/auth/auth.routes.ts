import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import {
  AuthError,
  deleteSession,
  loginUser,
  registerParticipant,
  SESSION_COOKIE_NAME,
} from './auth.service.js';
import { requireRole } from './auth.guards.js';

const registerSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().email(),
  password: z.string().min(6),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function registerAuthRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  const requireOrganizer = requireRole('organizer');

  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(422).send({ error: 'invalid_request' });
    }

    try {
      const { user, token } = await registerParticipant(db, parsed.data);
      reply.setCookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return reply.status(201).send({ user });
    } catch (err) {
      if (err instanceof AuthError) {
        return reply.status(err.statusCode).send({ error: err.code });
      }
      throw err;
    }
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(422).send({ error: 'invalid_request' });
    }

    try {
      const { user, token } = await loginUser(db, parsed.data);
      reply.setCookie(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return reply.status(200).send({ user });
    } catch (err) {
      if (err instanceof AuthError) {
        return reply.status(err.statusCode).send({ error: err.code });
      }
      throw err;
    }
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    await deleteSession(db, token);
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.status(200).send({ ok: true });
  });

  app.get('/api/auth/me', async (request, reply) => {
    return reply.status(200).send({ user: request.user });
  });

  app.get('/api/organizer/ping', async (request, reply) => {
    if (!(await requireOrganizer(request, reply))) return;
    return reply.status(200).send({ ok: true, organizerId: request.user!.id });
  });
}
