import type pg from 'pg';

export type CheckinReason =
  | 'invalid_ticket'
  | 'event_cancelled'
  | 'not_confirmed'
  | 'already_used'
  | 'ok';

export interface CheckinResult {
  allowed: boolean;
  reason: CheckinReason;
  message: string;
}

interface EventStatusRow {
  id: string;
  status: 'draft' | 'published' | 'cancelled';
}

interface TicketCheckinRow {
  id: string;
  event_id: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
  checked_in: boolean;
}

export async function performCheckin(
  db: pg.Pool,
  eventId: string,
  rawCode: string,
): Promise<CheckinResult> {
  const code = rawCode.trim().toUpperCase();
  const client = await db.connect();

  try {
    await client.query('BEGIN');

    const eventRes = await client.query<EventStatusRow>(
      'SELECT id, status FROM events WHERE id = $1 FOR SHARE',
      [eventId],
    );

    const ticketRes = await client.query<TicketCheckinRow>(
      `SELECT id, event_id, status, checked_in
       FROM tickets
       WHERE code = $1 AND event_id = $2
       FOR UPDATE`,
      [code, eventId],
    );

    const event = eventRes.rows[0];
    const ticket = ticketRes.rows[0];

    // 1. Ingresso inexistente ou pertencente a outro evento
    if (!event || !ticket) {
      await client.query('COMMIT');
      return {
        allowed: false,
        reason: 'invalid_ticket',
        message: 'Ingresso inválido para este evento',
      };
    }

    // 2. Evento cancelado
    if (event.status === 'cancelled') {
      await client.query('COMMIT');
      return {
        allowed: false,
        reason: 'event_cancelled',
        message: 'Evento cancelado',
      };
    }

    // 3. Ingresso não confirmado (pending, declined, cancelled, refunded)
    if (ticket.status !== 'confirmed') {
      await client.query('COMMIT');
      return {
        allowed: false,
        reason: 'not_confirmed',
        message: 'Ingresso não confirmado',
      };
    }

    // 4. Ingresso já utilizado
    if (ticket.checked_in) {
      await client.query('COMMIT');
      return {
        allowed: false,
        reason: 'already_used',
        message: 'Ingresso já utilizado',
      };
    }

    // 5. Liberar entrada mantendo tickets.status = 'confirmed'
    const updateRes = await client.query(
      `UPDATE tickets
       SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND checked_in = FALSE`,
      [ticket.id],
    );

    await client.query('COMMIT');

    if (updateRes.rowCount === 0) {
      return {
        allowed: false,
        reason: 'already_used',
        message: 'Ingresso já utilizado',
      };
    }

    return {
      allowed: true,
      reason: 'ok',
      message: 'Entrada liberada',
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
