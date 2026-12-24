import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireRole } from '../auth/auth.guards.js';
import { requireEventOwner } from './events.guards.js';
import {
  createEvent,
  EventError,
  listOrganizerEvents,
  listPublishedEvents,
  publishEvent,
  updateEvent,
} from './events.service.js';

const eventBodySchema = z.object({
  name: z.string().trim().min(1),
  startsAt: z.string().min(1),
  location: z.string().trim().min(1),
  capacity: z.number().int().min(1),
  priceCents: z.number().int().min(1),
});

export async function registerEventsRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  const requireOrganizer = requireRole('organizer');

  app.get('/api/events', async (_request, reply) => {
    const events = await listPublishedEvents(db);
    return reply.status(200).send({ events });
  });

  app.get('/api/organizer/events', async (request, reply) => {
    if (!(await requireOrganizer(request, reply))) return;
    const events = await listOrganizerEvents(db, request.user!.id);
    return reply.status(200).send({ events });
  });

  app.post('/api/organizer/events', async (request, reply) => {
    if (!(await requireOrganizer(request, reply))) return;
    const parsed = eventBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(422).send({ error: 'invalid_request' });
    }

    try {
      const event = await createEvent(db, request.user!.id, parsed.data);
      return reply.status(201).send({ event });
    } catch (err) {
      if (err instanceof EventError) {
        return reply.status(err.statusCode).send({ error: err.code });
      }
      throw err;
    }
  });

  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    async (request, reply) => {
      const event = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!event) return;
      return reply.status(200).send({ event });
    },
  );

  app.put<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    async (request, reply) => {
      const owned = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!owned) return;

      const parsed = eventBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(422).send({ error: 'invalid_request' });
      }

      try {
        const event = await updateEvent(db, owned.id, request.user!.id, parsed.data);
        return reply.status(200).send({ event });
      } catch (err) {
        if (err instanceof EventError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    },
  );

  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/publish',
    async (request, reply) => {
      const owned = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!owned) return;

      try {
        const event = await publishEvent(db, owned.id, request.user!.id);
        return reply.status(200).send({ event });
      } catch (err) {
        if (err instanceof EventError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    },
  );
}
