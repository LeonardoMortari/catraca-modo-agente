import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { requireEventOwner } from '../events/events.guards.js';
import { CancellationError, cancelEvent } from './cancellation.service.js';

export async function registerCancellationRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/cancel',
    async (request, reply) => {
      const owned = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!owned) return;

      try {
        const result = await cancelEvent(db, owned.id, request.user!.id);
        return reply.status(200).send(result);
      } catch (err) {
        if (err instanceof CancellationError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    },
  );
}
