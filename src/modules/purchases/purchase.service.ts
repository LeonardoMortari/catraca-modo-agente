import crypto from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { getOccupiedSeats } from './availability.service.js';
import { evaluateSimulatedCard, isValidCardNumber } from './gateway.logic.js';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export class PurchaseError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

export interface CreatePurchaseInput {
  eventId: string;
  userId: string | null;
  buyerEmail: string;
  cardNumber: string;
}

export interface CreatedPurchaseDTO {
  ticketId: string;
  code: string;
  status: 'pending';
}

export interface TicketDetailDTO {
  ticketId: string;
  code: string;
  eventId: string;
  status: TicketStatus;
  checkedIn: boolean;
}

export interface UserTicketDTO {
  ticketId: string;
  eventId: string;
  eventName: string;
  eventStartsAt: string;
  eventLocation: string;
  code: string;
  status: TicketStatus;
  pricePaidCents: number;
  checkedIn: boolean;
  createdAt: string;
}

const emailValidator = z.string().trim().email();
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateTicketCode(length = 8): string {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

export async function createPurchase(
  db: pg.Pool,
  input: CreatePurchaseInput,
): Promise<CreatedPurchaseDTO> {
  const emailParsed = emailValidator.safeParse(input.buyerEmail);
  if (!emailParsed.success || typeof input.cardNumber !== 'string' || !isValidCardNumber(input.cardNumber)) {
    throw new PurchaseError(422, 'invalid_request');
  }

  const normalizedEmail = emailParsed.data.toLowerCase();
  const gatewayDecision = evaluateSimulatedCard(input.cardNumber);

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // Row-level pessimistic lock serializes concurrent purchases for the same event (R07)
    const eventRes = await client.query<{
      id: string;
      status: 'draft' | 'published' | 'cancelled';
      capacity: number;
      price_cents: number;
    }>(
      `SELECT id, status, capacity, price_cents
       FROM events
       WHERE id = $1
       FOR UPDATE`,
      [input.eventId],
    );

    const event = eventRes.rows[0];
    if (!event || event.status !== 'published') {
      throw new PurchaseError(404, 'event_not_available');
    }

    const occupied = await getOccupiedSeats(client, event.id);
    if (occupied >= event.capacity) {
      throw new PurchaseError(409, 'sold_out');
    }

    const ticketId = `tkt_${crypto.randomBytes(6).toString('hex')}`;
    let code = generateTicketCode(8);
    let inserted = false;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        await client.query(
          `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, status, price_paid_cents, checked_in)
           VALUES ($1, $2, $3, $4, $5, 'pending', $6, FALSE)`,
          [ticketId, event.id, input.userId, normalizedEmail, code, event.price_cents],
        );
        inserted = true;
        break;
      } catch (err: unknown) {
        if (typeof err === 'object' && err !== null && 'code' in err && err.code === '23505') {
          code = generateTicketCode(8);
          continue;
        }
        throw err;
      }
    }

    if (!inserted) {
      throw new Error('Failed to generate unique ticket code');
    }

    const jobId = `job_${crypto.randomBytes(6).toString('hex')}`;
    await client.query(
      `INSERT INTO payment_jobs (id, ticket_id, expected_status, process_at)
       VALUES ($1, $2, $3, NOW() + ($4 || ' milliseconds')::interval)`,
      [jobId, ticketId, gatewayDecision.expectedStatus, String(gatewayDecision.delayMs)],
    );

    await client.query('COMMIT');
    return { ticketId, code, status: 'pending' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listUserTickets(db: pg.Pool, userId: string): Promise<UserTicketDTO[]> {
  const result = await db.query<{
    id: string;
    event_id: string;
    event_name: string;
    event_starts_at: Date | string;
    event_location: string;
    code: string;
    status: TicketStatus;
    price_paid_cents: number;
    checked_in: boolean;
    created_at: Date | string;
  }>(
    `SELECT t.id, t.event_id, e.name AS event_name, e.starts_at AS event_starts_at,
            e.location AS event_location, t.code, t.status, t.price_paid_cents,
            t.checked_in, t.created_at
     FROM tickets t
     INNER JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC`,
    [userId],
  );

  return result.rows.map((row) => ({
    ticketId: row.id,
    eventId: row.event_id,
    eventName: row.event_name,
    eventStartsAt:
      row.event_starts_at instanceof Date
        ? row.event_starts_at.toISOString()
        : new Date(row.event_starts_at).toISOString(),
    eventLocation: row.event_location,
    code: row.code,
    status: row.status,
    pricePaidCents: row.price_paid_cents,
    checkedIn: row.checked_in,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : new Date(row.created_at).toISOString(),
  }));
}

export async function getTicketById(
  db: pg.Pool,
  ticketId: string,
): Promise<TicketDetailDTO | null> {
  const result = await db.query<{
    id: string;
    code: string;
    event_id: string;
    status: TicketStatus;
    checked_in: boolean;
  }>(
    `SELECT id, code, event_id, status, checked_in
     FROM tickets
     WHERE id = $1`,
    [ticketId],
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    ticketId: row.id,
    code: row.code,
    eventId: row.event_id,
    status: row.status,
    checkedIn: row.checked_in,
  };
}
