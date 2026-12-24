import type pg from 'pg';
import { mapEventRow } from '../events/events.service.js';
import type { EventRecord, EventStatus } from '../events/events.types.js';

export class CancellationError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(code);
  }
}

export interface CancelEventResult {
  event: EventRecord;
  refundedCount: number;
  cancelledCount: number;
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

export async function cancelEvent(
  db: pg.Pool,
  eventId: string,
  organizerId: string,
): Promise<CancelEventResult> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // Lock the event row to serialize against concurrent purchases, edits and gateway updates (R11)
    const eventRes = await client.query<EventRow>(
      `SELECT * FROM events
       WHERE id = $1 AND organizer_id = $2
       FOR UPDATE`,
      [eventId, organizerId],
    );

    const current = eventRes.rows[0];
    if (!current) {
      throw new CancellationError(404, 'event_not_found');
    }
    if (current.status !== 'published') {
      throw new CancellationError(409, 'event_cannot_be_cancelled');
    }

    const updatedEventRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [eventId],
    );

    // Atomically refund confirmed tickets and cancel pending tickets (<50ms, well within 10s R11)
    const updatedTicketsRes = await client.query<{ status: 'refunded' | 'cancelled' }>(
      `UPDATE tickets
       SET status = CASE
         WHEN status = 'confirmed' THEN 'refunded'
         WHEN status = 'pending' THEN 'cancelled'
         ELSE status
       END,
       updated_at = NOW()
       WHERE event_id = $1 AND status IN ('confirmed', 'pending')
       RETURNING status`,
      [eventId],
    );

    let refundedCount = 0;
    let cancelledCount = 0;
    for (const row of updatedTicketsRes.rows) {
      if (row.status === 'refunded') refundedCount += 1;
      if (row.status === 'cancelled') cancelledCount += 1;
    }

    await client.query('COMMIT');

    return {
      event: mapEventRow(updatedEventRes.rows[0]),
      refundedCount,
      cancelledCount,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
