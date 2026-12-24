import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { listPublishedEvents } from '../events/events.service.js';
import { createPurchase, getTicketById, PurchaseError } from '../purchases/purchase.service.js';
import { requirePartnerApiKey } from './partner.guards.js';

const partnerPurchaseBodySchema = z.object({
  buyerEmail: z.string().trim().email(),
  cardNumber: z.string().regex(/^\d{16}$/),
});

export async function registerPartnerRoutes(app: FastifyInstance, db: pg.Pool): Promise<void> {
  await app.register(async (partnerApp) => {
    partnerApp.addHook('onRequest', async (request, reply) => {
      if (!(await requirePartnerApiKey(request, reply))) {
        return reply;
      }
    });

    partnerApp.get('/api/partner/events', async (_request, reply) => {
      const events = await listPublishedEvents(db);
      const payload = events.map((event) => ({
        id: event.id,
        name: event.name,
        startsAt: event.startsAt,
        priceCents: event.priceCents,
        availableSeats: event.availableSeats,
      }));
      return reply.status(200).send(payload);
    });

    partnerApp.post<{ Params: { eventId: string }; Body: unknown }>(
      '/api/partner/events/:eventId/purchases',
      async (request, reply) => {
        const parsed = partnerPurchaseBodySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(422).send({ error: 'invalid_request' });
        }

        try {
          const result = await createPurchase(db, {
            eventId: request.params.eventId,
            userId: null,
            buyerEmail: parsed.data.buyerEmail,
            cardNumber: parsed.data.cardNumber,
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

    partnerApp.get<{ Params: { ticketId: string } }>(
      '/api/partner/tickets/:ticketId',
      async (request, reply) => {
        const ticket = await getTicketById(db, request.params.ticketId);
        if (!ticket) {
          return reply.status(404).send({ error: 'ticket_not_found' });
        }
        return reply.status(200).send({
          ticketId: ticket.ticketId,
          code: ticket.code,
          eventId: ticket.eventId,
          status: ticket.status,
          checkedIn: ticket.checkedIn,
        });
      },
    );
  });
}
