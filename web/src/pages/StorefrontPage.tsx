import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { formatBRL, formatDateTime } from '../lib/format';

export interface PublicEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}

export function StorefrontPage() {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const data = await apiFetch<{ events: PublicEvent[] }>('/api/events');
      setEvents(data.events);
      setError(null);
    } catch {
      setError('Não foi possível carregar os eventos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  return (
    <main className="container">
      <h1>Vitrine de Eventos</h1>
      {loading && <p>Carregando eventos...</p>}
      {error && <p className="error-msg">{error}</p>}
      {!loading && events.length === 0 && (
        <div className="card">
          <p className="muted">Nenhum evento publicado no momento.</p>
        </div>
      )}
      {events.map((event) => (
        <article key={event.id} className="card" data-event-id={event.id}>
          <h2>{event.name}</h2>
          <p>
            <strong>Quando:</strong> {formatDateTime(event.startsAt)}
          </p>
          <p>
            <strong>Local:</strong> {event.location}
          </p>
          <p>
            <strong>Preço:</strong> {formatBRL(event.priceCents)} |{' '}
            <strong>Vagas disponíveis:</strong> {event.availableSeats}
          </p>
        </article>
      ))}
    </main>
  );
}
