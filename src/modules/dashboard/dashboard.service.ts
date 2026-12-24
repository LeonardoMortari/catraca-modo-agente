import type pg from 'pg';
import { computeAvailableSeats } from '../purchases/availability.service.js';

export interface EventDashboardMetrics {
  confirmed: number;
  pending: number;
  checkins: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface DashboardRow {
  capacity: number;
  event_status: 'draft' | 'published' | 'cancelled';
  confirmed: number;
  pending: number;
  checkins: number;
  revenue_cents: number;
  refunded: number;
}

export async function getEventDashboard(
  db: pg.Pool,
  eventId: string,
): Promise<EventDashboardMetrics | null> {
  const result = await db.query<DashboardRow>(
    `SELECT
       e.capacity,
       e.status AS event_status,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
       COUNT(t.id) FILTER (WHERE t.status = 'pending')::int AS pending,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in = TRUE)::int AS checkins,
       COALESCE(SUM(t.price_paid_cents) FILTER (WHERE t.status = 'confirmed'), 0)::int AS revenue_cents,
       COUNT(t.id) FILTER (WHERE t.status = 'refunded')::int AS refunded
     FROM events e
     LEFT JOIN tickets t ON t.event_id = e.id
     WHERE e.id = $1
     GROUP BY e.id, e.capacity, e.status`,
    [eventId],
  );

  const row = result.rows[0];
  if (!row) {
    return null;
  }

  const confirmed = Number(row.confirmed ?? 0);
  const pending = Number(row.pending ?? 0);
  const checkins = Number(row.checkins ?? 0);
  const revenueCents = Number(row.revenue_cents ?? 0);
  const refunded = Number(row.refunded ?? 0);
  const availableSeats = computeAvailableSeats(
    row.capacity,
    confirmed + pending,
    row.event_status,
  );

  return {
    confirmed,
    pending,
    checkins,
    availableSeats,
    revenueCents,
    refunded,
  };
}
