import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { requireEventOwner } from '../events/events.guards.js';
import { getEventDashboard } from './dashboard.service.js';

export async function registerDashboardRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/dashboard',
    async (request, reply) => {
      const owned = await requireEventOwner(request, reply, db, request.params.eventId);
      if (!owned) return;

      const metrics = await getEventDashboard(db, owned.id);
      if (!metrics) {
        return reply.status(404).send({ error: 'event_not_found' });
      }

      return reply.status(200).send(metrics);
    },
  );
}
