import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { requireRole } from '../auth/auth.guards.js';
import { getOrganizerEventById } from './events.service.js';
import type { EventRecord } from './events.types.js';

const requireOrganizer = requireRole('organizer');

export async function requireEventOwner(
  request: FastifyRequest,
  reply: FastifyReply,
  db: pg.Pool,
  eventId: string,
): Promise<EventRecord | null> {
  if (!(await requireOrganizer(request, reply))) {
    return null;
  }

  const event = await getOrganizerEventById(db, eventId, request.user!.id);
  if (!event) {
    reply.status(404).send({ error: 'event_not_found' });
    return null;
  }

  return event;
}
