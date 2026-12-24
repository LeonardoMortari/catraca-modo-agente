import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { formatBRL } from '../lib/format';

export interface EventDashboardMetrics {
  confirmed: number;
  pending: number;
  checkins: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface DashboardSectionProps {
  eventId: string;
  refreshKey?: number;
}

export function DashboardSection({ eventId, refreshKey = 0 }: DashboardSectionProps) {
  const [metrics, setMetrics] = useState<EventDashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<EventDashboardMetrics>(
        `/api/organizer/events/${eventId}/dashboard`,
      );
      setMetrics(data);
    } catch {
      setError('Não foi possível carregar as métricas do painel.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, refreshKey]);

  return (
    <section className="card" aria-label="Painel de métricas do evento">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
        <h2 style={{ margin: 0 }}>Painel do evento</h2>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void loadDashboard()}
          disabled={loading}
        >
          {loading ? 'Atualizando...' : 'Atualizar painel'}
        </button>
      </div>

      {error && <p className="error-msg">{error}</p>}

      {!metrics && loading && <p className="muted">Carregando indicadores...</p>}

      {metrics && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '0.75rem',
          }}
        >
          <div
            data-testid="metric-confirmed"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Confirmados</div>
            <strong style={{ fontSize: '1.35rem' }}>{metrics.confirmed}</strong>
          </div>

          <div
            data-testid="metric-pending"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Pendentes</div>
            <strong style={{ fontSize: '1.35rem' }}>{metrics.pending}</strong>
          </div>

          <div
            data-testid="metric-checkins"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Check-ins</div>
            <strong style={{ fontSize: '1.35rem' }}>{metrics.checkins}</strong>
          </div>

          <div
            data-testid="metric-available-seats"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Vagas disponíveis</div>
            <strong style={{ fontSize: '1.35rem' }}>{metrics.availableSeats}</strong>
          </div>

          <div
            data-testid="metric-revenue"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Receita</div>
            <strong style={{ fontSize: '1.35rem' }}>{formatBRL(metrics.revenueCents)}</strong>
          </div>

          <div
            data-testid="metric-refunded"
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '6px',
              padding: '0.75rem',
              background: '#f9fafb',
            }}
          >
            <div className="muted">Estornados</div>
            <strong style={{ fontSize: '1.35rem' }}>{metrics.refunded}</strong>
          </div>
        </div>
      )}
    </section>
  );
}
