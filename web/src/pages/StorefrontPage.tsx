import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch, ApiClientError } from '../lib/api';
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

interface PurchaseResponse {
  ticketId: string;
  code: string;
  status: 'pending';
}

export function StorefrontPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cardByEvent, setCardByEvent] = useState<Record<string, string>>({});
  const [messageByEvent, setMessageByEvent] = useState<
    Record<string, { type: 'success' | 'error'; text: string }>
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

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

  const handleBuy = async (e: React.FormEvent, eventId: string) => {
    e.preventDefault();
    const cardNumber = (cardByEvent[eventId] ?? '').trim();
    setSubmittingId(eventId);
    setMessageByEvent((prev) => {
      const copy = { ...prev };
      delete copy[eventId];
      return copy;
    });

    try {
      const res = await apiFetch<PurchaseResponse>(`/api/events/${eventId}/purchases`, {
        method: 'POST',
        body: JSON.stringify({ cardNumber }),
      });
      setMessageByEvent((prev) => ({
        ...prev,
        [eventId]: {
          type: 'success',
          text: `Compra criada (pendente). Código do ingresso: ${res.code}`,
        },
      }));
      setCardByEvent((prev) => ({ ...prev, [eventId]: '' }));
      await loadEvents();
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'sold_out') {
        setMessageByEvent((prev) => ({
          ...prev,
          [eventId]: { type: 'error', text: 'Ingressos esgotados' },
        }));
        await loadEvents();
      } else if (err instanceof ApiClientError && err.errorCode === 'invalid_request') {
        setMessageByEvent((prev) => ({
          ...prev,
          [eventId]: {
            type: 'error',
            text: 'Número do cartão inválido. Informe exatamente 16 dígitos numéricos.',
          },
        }));
      } else if (err instanceof ApiClientError && err.errorCode === 'event_not_available') {
        setMessageByEvent((prev) => ({
          ...prev,
          [eventId]: { type: 'error', text: 'Este evento não está mais disponível para compra.' },
        }));
        await loadEvents();
      } else {
        setMessageByEvent((prev) => ({
          ...prev,
          [eventId]: { type: 'error', text: 'Erro ao realizar a compra.' },
        }));
      }
    } finally {
      setSubmittingId(null);
    }
  };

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
      {events.map((event) => {
        const feedback = messageByEvent[event.id];
        return (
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

            {event.availableSeats <= 0 ? (
              <p className="error-msg">
                <strong>Ingressos esgotados</strong>
              </p>
            ) : user?.role === 'participant' ? (
              <form onSubmit={(e) => handleBuy(e, event.id)} className="row">
                <input
                  type="text"
                  aria-label={`Número do cartão para ${event.name}`}
                  placeholder="Cartão (16 dígitos, ex: 4000000000000001)"
                  value={cardByEvent[event.id] ?? ''}
                  onChange={(e) =>
                    setCardByEvent((prev) => ({ ...prev, [event.id]: e.target.value }))
                  }
                  style={{
                    flex: 1,
                    minWidth: '240px',
                    padding: '0.5rem 0.65rem',
                    border: '1px solid #d1d5db',
                    borderRadius: '6px',
                  }}
                />
                <button type="submit" className="btn" disabled={submittingId === event.id}>
                  {submittingId === event.id ? 'Comprando...' : 'Comprar ingresso'}
                </button>
              </form>
            ) : !user ? (
              <p className="muted">
                <Link to="/login">Entre</Link> ou <Link to="/register">crie uma conta</Link> de
                participante para comprar.
              </p>
            ) : (
              <p className="muted">Compra na vitrine disponível para contas de participante.</p>
            )}

            {feedback && (
              <p
                className={feedback.type === 'success' ? 'success-msg' : 'error-msg'}
                style={{ marginTop: '0.75rem' }}
              >
                {feedback.text}{' '}
                {feedback.type === 'success' && (
                  <Link to="/my-tickets">Ver em Meus ingressos</Link>
                )}
              </p>
            )}
          </article>
        );
      })}
    </main>
  );
}
