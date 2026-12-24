import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, ApiClientError } from '../lib/api';
import { eventStatusLabel, formatBRL, formatDateTime, parseReaisToCents } from '../lib/format';

export interface OrganizerEvent {
  id: string;
  organizerId: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: 'draft' | 'published' | 'cancelled';
}

export function OrganizerEventsPage() {
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [priceReais, setPriceReais] = useState('50.00');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadEvents = useCallback(async () => {
    try {
      const data = await apiFetch<{ events: OrganizerEvent[] }>('/api/organizer/events');
      setEvents(data.events);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const priceCents = parseReaisToCents(priceReais);
    const parsedCapacity = Number(capacity);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setFormError('Lotação deve ser um número inteiro maior ou igual a 1.');
      return;
    }
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      setFormError('Preço deve ser maior que zero.');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/api/organizer/events', {
        method: 'POST',
        body: JSON.stringify({
          name,
          startsAt: new Date(startsAt).toISOString(),
          location,
          capacity: parsedCapacity,
          priceCents,
        }),
      });
      setName('');
      setStartsAt('');
      setLocation('');
      setCapacity('10');
      setPriceReais('50.00');
      await loadEvents();
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'starts_at_must_be_future') {
        setFormError('A data de início precisa estar no futuro.');
      } else {
        setFormError('Não foi possível criar o evento. Verifique os dados informados.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="container">
      <h1>Meus Eventos (Organizador)</h1>

      <section className="card">
        <h2>Criar novo evento</h2>
        <form onSubmit={handleCreate} className="stack">
          <label className="field">
            <span>Nome do evento</span>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>Data e hora de início</span>
            <input
              type="datetime-local"
              required
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </label>
          <label className="field">
            <span>Local</span>
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>
          <div className="row">
            <label className="field" style={{ flex: 1 }}>
              <span>Lotação</span>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </label>
            <label className="field" style={{ flex: 1 }}>
              <span>Preço (R$)</span>
              <input
                type="text"
                required
                value={priceReais}
                onChange={(e) => setPriceReais(e.target.value)}
                placeholder="100.00"
              />
            </label>
          </div>
          {formError && <p className="error-msg">{formError}</p>}
          <div>
            <button type="submit" className="btn" disabled={submitting}>
              {submitting ? 'Criando...' : 'Criar rascunho'}
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <h2>Eventos cadastrados</h2>
        {loading && <p>Carregando...</p>}
        {!loading && events.length === 0 && (
          <p className="muted">Você ainda não criou nenhum evento.</p>
        )}
        <div className="stack">
          {events.map((ev) => (
            <div
              key={ev.id}
              style={{
                borderBottom: '1px solid #e5e7eb',
                paddingBottom: '0.75rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '1rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <strong>{ev.name}</strong>{' '}
                <span className="badge">{eventStatusLabel(ev.status)}</span>
                <div className="muted">
                  {formatDateTime(ev.startsAt)} — {ev.location} | Lotação: {ev.capacity} |{' '}
                  {formatBRL(ev.priceCents)}
                </div>
              </div>
              <Link to={`/organizer/events/${ev.id}`} className="btn">
                Gerenciar evento
              </Link>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
