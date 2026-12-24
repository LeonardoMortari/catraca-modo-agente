import React, { useState } from 'react';
import { apiFetch, ApiClientError } from '../lib/api';

export interface CheckinResult {
  allowed: boolean;
  reason: 'invalid_ticket' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'ok';
  message: string;
}

export interface CheckinSectionProps {
  eventId: string;
  eventStatus: 'draft' | 'published' | 'cancelled';
  onCheckinSuccess?: () => void;
}

export function CheckinSection({
  eventId,
  eventStatus,
  onCheckinSuccess,
}: CheckinSectionProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckinResult | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setRequestError(null);
    setResult(null);

    try {
      const data = await apiFetch<CheckinResult>(`/api/organizer/events/${eventId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ code: trimmed }),
      });
      setResult(data);
      if (data.allowed) {
        setCode('');
        onCheckinSuccess?.();
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'invalid_request') {
        setRequestError('Informe um código de ingresso válido.');
      } else {
        setRequestError('Não foi possível validar o check-in no momento.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card" aria-label="Check-in de ingressos">
      <h2>Check-in de ingressos</h2>

      {eventStatus === 'cancelled' && (
        <p className="error-msg" role="alert" style={{ marginBottom: '0.85rem' }}>
          Evento cancelado
        </p>
      )}

      <form onSubmit={handleSubmit} className="stack">
        <label className="field">
          <span>Código do ingresso</span>
          <input
            type="text"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Ex: AB12CD34"
            autoComplete="off"
          />
        </label>

        <div>
          <button type="submit" className="btn" disabled={submitting || !code.trim()}>
            {submitting ? 'Validando...' : 'Validar check-in'}
          </button>
        </div>

        {result && (
          <p
            className={result.allowed ? 'success-msg' : 'error-msg'}
            role="status"
            data-testid="checkin-result"
          >
            {result.message}
          </p>
        )}

        {requestError && (
          <p className="error-msg" role="alert">
            {requestError}
          </p>
        )}
      </form>
    </section>
  );
}
