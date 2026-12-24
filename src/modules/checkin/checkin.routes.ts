import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireEventOwner } from '../events/events.guards.js';
import { performCheckin } from './checkin.service.js';

const checkinBodySchema = z.object({
  code: z.string().trim().min(1),
});

export async function registerCheckinRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/checkin',
    async (request, reply) => {
      const owned = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!owned) return;

      const parsed = checkinBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(422).send({ error: 'invalid_request' });
      }

      const result = await performCheckin(db, owned.id, parsed.data.code);
      return reply.status(200).send(result);
    },
  );
}
