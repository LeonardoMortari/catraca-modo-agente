import type pg from 'pg';

export async function processDuePaymentJobs(db: pg.Pool): Promise<number> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const jobsRes = await client.query<{
      id: string;
      ticket_id: string;
      expected_status: 'confirmed' | 'declined';
    }>(
      `SELECT id, ticket_id, expected_status
       FROM payment_jobs
       WHERE processed_at IS NULL AND process_at <= NOW()
       ORDER BY process_at ASC
       LIMIT 50
       FOR UPDATE SKIP LOCKED`,
    );

    for (const job of jobsRes.rows) {
      // Conditional update prevents late gateway responses from overwriting cancelled/refunded (R11)
      await client.query(
        `UPDATE tickets
         SET status = $1, updated_at = NOW()
         WHERE id = $2
           AND status = 'pending'
           AND EXISTS (
             SELECT 1 FROM events e
             WHERE e.id = tickets.event_id AND e.status = 'published'
           )`,
        [job.expected_status, job.ticket_id],
      );

      await client.query(
        `UPDATE payment_jobs
         SET processed_at = NOW()
         WHERE id = $1`,
        [job.id],
      );
    }

    await client.query('COMMIT');
    return jobsRes.rows.length;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export function startGatewayWorker(db: pg.Pool, intervalMs = 250): () => void {
  let running = false;

  const timer = setInterval(() => {
    if (running) return;
    running = true;
    processDuePaymentJobs(db)
      .catch((err) => {
        // Ignore transient startup errors before migrations run
        if (typeof err === 'object' && err !== null && 'code' in err && err.code === '42P01') {
          return;
        }
        console.error('[gateway-worker] Error processing payment jobs:', err);
      })
      .finally(() => {
        running = false;
      });
  }, intervalMs);

  return () => {
    clearInterval(timer);
  };
}
