import type pg from 'pg';

type Queryable = pg.Pool | pg.PoolClient;

export async function getOccupiedSeats(db: Queryable, eventId: string): Promise<number> {
  const result = await db.query<{ occupied: number }>(
    `SELECT COUNT(*)::int AS occupied
     FROM tickets
     WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId],
  );
  return result.rows[0]?.occupied ?? 0;
}

export async function getOccupiedSeatsByEventIds(
  db: Queryable,
  eventIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (eventIds.length === 0) return map;

  const result = await db.query<{ event_id: string; occupied: number }>(
    `SELECT event_id, COUNT(*)::int AS occupied
     FROM tickets
     WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed')
     GROUP BY event_id`,
    [eventIds],
  );

  for (const row of result.rows) {
    map.set(row.event_id, row.occupied);
  }
  return map;
}

export function computeAvailableSeats(
  capacity: number,
  occupiedSeats: number,
  eventStatus: 'draft' | 'published' | 'cancelled',
): number {
  if (eventStatus === 'cancelled') {
    return 0;
  }
  return Math.max(0, capacity - occupiedSeats);
}

export async function getEventAvailability(
  db: Queryable,
  eventId: string,
): Promise<{ occupiedSeats: number; availableSeats: number } | null> {
  const eventRes = await db.query<{
    capacity: number;
    status: 'draft' | 'published' | 'cancelled';
  }>('SELECT capacity, status FROM events WHERE id = $1', [eventId]);

  const event = eventRes.rows[0];
  if (!event) return null;

  const occupiedSeats = await getOccupiedSeats(db, eventId);
  const availableSeats = computeAvailableSeats(event.capacity, occupiedSeats, event.status);
  return { occupiedSeats, availableSeats };
}
