import crypto from 'node:crypto';
import type pg from 'pg';
import {
  computeAvailableSeats,
  getOccupiedSeats,
  getOccupiedSeatsByEventIds,
} from '../purchases/availability.service.js';
import type { EventRecord, EventStatus, PublicEventDTO } from './events.types.js';

export class EventError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date | string;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapEventRow(row: EventRow): EventRecord {
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: toIso(row.starts_at),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export interface EventInput {
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

function assertFutureDate(startsAt: string): Date {
  const parsed = new Date(startsAt);
  if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
    throw new EventError(422, 'starts_at_must_be_future');
  }
  return parsed;
}

export async function createEvent(
  db: pg.Pool,
  organizerId: string,
  input: EventInput,
): Promise<EventRecord> {
  const startsAtDate = assertFutureDate(input.startsAt);
  const id = `evt_${crypto.randomBytes(4).toString('hex')}`;

  const result = await db.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
     RETURNING *`,
    [
      id,
      organizerId,
      input.name.trim(),
      startsAtDate.toISOString(),
      input.location.trim(),
      input.capacity,
      input.priceCents,
    ],
  );

  return mapEventRow(result.rows[0]);
}

export async function listOrganizerEvents(
  db: pg.Pool,
  organizerId: string,
): Promise<EventRecord[]> {
  const result = await db.query<EventRow>(
    `SELECT * FROM events
     WHERE organizer_id = $1
     ORDER BY created_at DESC`,
    [organizerId],
  );
  return result.rows.map(mapEventRow);
}

export async function getOrganizerEventById(
  db: pg.Pool,
  eventId: string,
  organizerId: string,
): Promise<EventRecord | null> {
  const result = await db.query<EventRow>(
    `SELECT * FROM events
     WHERE id = $1 AND organizer_id = $2`,
    [eventId, organizerId],
  );
  return result.rows[0] ? mapEventRow(result.rows[0]) : null;
}

export async function updateEvent(
  db: pg.Pool,
  eventId: string,
  organizerId: string,
  input: EventInput,
): Promise<EventRecord> {
  const startsAtDate = assertFutureDate(input.startsAt);

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const currentRes = await client.query<EventRow>(
      `SELECT * FROM events
       WHERE id = $1 AND organizer_id = $2
       FOR UPDATE`,
      [eventId, organizerId],
    );
    const current = currentRes.rows[0];
    if (!current) {
      throw new EventError(404, 'event_not_found');
    }
    if (current.status === 'cancelled') {
      throw new EventError(409, 'event_cancelled');
    }

    const occupiedSeats = await getOccupiedSeats(client, eventId);
    if (input.capacity < occupiedSeats) {
      throw new EventError(409, 'capacity_below_occupied');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET name = $1,
           starts_at = $2,
           location = $3,
           capacity = $4,
           price_cents = $5,
           updated_at = NOW()
       WHERE id = $6
       RETURNING *`,
      [
        input.name.trim(),
        startsAtDate.toISOString(),
        input.location.trim(),
        input.capacity,
        input.priceCents,
        eventId,
      ],
    );

    await client.query('COMMIT');
    return mapEventRow(updatedRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function publishEvent(
  db: pg.Pool,
  eventId: string,
  organizerId: string,
): Promise<EventRecord> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const currentRes = await client.query<EventRow>(
      `SELECT * FROM events
       WHERE id = $1 AND organizer_id = $2
       FOR UPDATE`,
      [eventId, organizerId],
    );
    const current = currentRes.rows[0];
    if (!current) {
      throw new EventError(404, 'event_not_found');
    }
    if (current.status === 'cancelled') {
      throw new EventError(409, 'event_cancelled');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'published', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [eventId],
    );

    await client.query('COMMIT');
    return mapEventRow(updatedRes.rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listPublishedEvents(db: pg.Pool): Promise<PublicEventDTO[]> {
  const result = await db.query<EventRow>(
    `SELECT * FROM events
     WHERE status = 'published'
     ORDER BY starts_at ASC`,
  );

  const occupiedMap = await getOccupiedSeatsByEventIds(
    db,
    result.rows.map((r) => r.id),
  );

  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    startsAt: toIso(row.starts_at),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    availableSeats: computeAvailableSeats(row.capacity, occupiedMap.get(row.id) ?? 0, row.status),
  }));
}
