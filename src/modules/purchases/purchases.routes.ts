import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { requireRole } from '../auth/auth.guards.js';
import { createPurchase, listUserTickets, PurchaseError } from './purchase.service.js';

export async function registerPurchasesRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  const requireParticipant = requireRole('participant');

  app.post<{ Params: { eventId: string }; Body: { cardNumber?: unknown } }>(
    '/api/events/:eventId/purchases',
    async (request, reply) => {
      if (!(await requireParticipant(request, reply))) return;

      const cardNumber =
        typeof request.body === 'object' && request.body !== null && 'cardNumber' in request.body
          ? String((request.body as { cardNumber?: unknown }).cardNumber ?? '')
          : '';

      try {
        const result = await createPurchase(db, {
          eventId: request.params.eventId,
          userId: request.user!.id,
          buyerEmail: request.user!.email,
          cardNumber,
        });
        return reply.status(202).send(result);
      } catch (err) {
        if (err instanceof PurchaseError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    },
  );

  app.get('/api/my-tickets', async (request, reply) => {
    if (!(await requireParticipant(request, reply))) return;
    const tickets = await listUserTickets(db, request.user!.id);
    return reply.status(200).send({ tickets });
  });
}
