import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DashboardSection } from '../components/DashboardSection';
import { apiFetch, ApiClientError } from '../lib/api';
import {
  eventStatusLabel,
  formatBRL,
  formatDateTime,
  parseReaisToCents,
  toDatetimeLocalValue,
} from '../lib/format';
import { CheckinSection } from '../components/CheckinSection';
import type { OrganizerEvent } from './OrganizerEventsPage';

export function OrganizerEventManagePage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [event, setEvent] = useState<OrganizerEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [priceReais, setPriceReais] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const syncForm = (ev: OrganizerEvent) => {
    setName(ev.name);
    setStartsAt(toDatetimeLocalValue(ev.startsAt));
    setLocation(ev.location);
    setCapacity(String(ev.capacity));
    setPriceReais((ev.priceCents / 100).toFixed(2));
  };

  const loadEvent = useCallback(async () => {
    if (!eventId) return;
    try {
      const data = await apiFetch<{ event: OrganizerEvent }>(`/api/organizer/events/${eventId}`);
      setEvent(data.event);
      syncForm(data.event);
      setAccessError(null);
    } catch {
      setEvent(null);
      setAccessError('Evento não encontrado ou acesso não autorizado.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setFormError(null);
    setFeedback(null);

    const parsedCapacity = Number(capacity);
    const priceCents = parseReaisToCents(priceReais);
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setFormError('Lotação deve ser um número inteiro maior ou igual a 1.');
      return;
    }
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      setFormError('Preço deve ser maior que zero.');
      return;
    }

    setSaving(true);
    try {
      const data = await apiFetch<{ event: OrganizerEvent }>(`/api/organizer/events/${event.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name,
          startsAt: new Date(startsAt).toISOString(),
          location,
          capacity: parsedCapacity,
          priceCents,
        }),
      });
      setEvent(data.event);
      syncForm(data.event);
      setFeedback('Alterações salvas com sucesso.');
      setDashboardRefreshKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiClientError && err.errorCode === 'starts_at_must_be_future') {
        setFormError('A data de início precisa estar no futuro.');
      } else if (err instanceof ApiClientError && err.errorCode === 'capacity_below_occupied') {
        setFormError('A lotação não pode ficar menor que as vagas já ocupadas.');
      } else if (err instanceof ApiClientError && err.errorCode === 'event_cancelled') {
        setFormError('Eventos cancelados não podem ser editados.');
      } else {
        setFormError('Não foi possível salvar as alterações.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!event) return;
    setFormError(null);
    setFeedback(null);
    try {
      const data = await apiFetch<{ event: OrganizerEvent }>(
        `/api/organizer/events/${event.id}/publish`,
        { method: 'POST' },
      );
      setEvent(data.event);
      setFeedback('Evento publicado na vitrine.');
      setDashboardRefreshKey((k) => k + 1);
    } catch {
      setFormError('Não foi possível publicar o evento.');
    }
  };

  const handleCancelEvent = async () => {
    if (!event) return;
    setFormError(null);
    setFeedback(null);
    setCancelling(true);
    try {
      const data = await apiFetch<{
        event: OrganizerEvent;
        refundedCount: number;
        cancelledCount: number;
      }>(`/api/organizer/events/${event.id}/cancel`, { method: 'POST' });
      setEvent(data.event);
      setConfirmingCancel(false);
      setFeedback('Evento cancelado permanentemente.');
      setDashboardRefreshKey((k) => k + 1);
    } catch {
      setFormError('Não foi possível cancelar o evento.');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <main className="container">
        <p>Carregando evento...</p>
      </main>
    );
  }

  if (accessError || !event) {
    return (
      <main className="container">
        <div className="card">
          <h1>Acesso indisponível</h1>
          <p className="error-msg">{accessError ?? 'Evento não encontrado.'}</p>
          <p>
            <Link to="/organizer" className="btn">
              Voltar aos meus eventos
            </Link>
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="container">
      <p>
        <Link to="/organizer">&larr; Voltar aos meus eventos</Link>
      </p>

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h1>{event.name}</h1>
            <p className="muted">
              ID: <code>{event.id}</code> | Status:{' '}
              <span className="badge">{eventStatusLabel(event.status)}</span>
            </p>
            <p>
              <strong>Início:</strong> {formatDateTime(event.startsAt)} | <strong>Local:</strong>{' '}
              {event.location} | <strong>Lotação:</strong> {event.capacity} |{' '}
              <strong>Preço atual:</strong> {formatBRL(event.priceCents)}
            </p>
          </div>
          <div className="row">
            {event.status === 'draft' && (
              <button type="button" className="btn" onClick={handlePublish}>
                Publicar evento
              </button>
            )}
            {event.status === 'published' && !confirmingCancel && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => setConfirmingCancel(true)}
              >
                Cancelar evento
              </button>
            )}
            {event.status === 'published' && confirmingCancel && (
              <div className="row">
                <button
                  type="button"
                  className="btn-danger"
                  disabled={cancelling}
                  onClick={handleCancelEvent}
                >
                  {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={cancelling}
                  onClick={() => setConfirmingCancel(false)}
                >
                  Voltar
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      <DashboardSection eventId={event.id} refreshKey={dashboardRefreshKey} />

      <CheckinSection
        eventId={event.id}
        eventStatus={event.status}
        onCheckinSuccess={() => {
          void loadEvent();
          setDashboardRefreshKey((k) => k + 1);
        }}
      />

      <section className="card">
        <h2>Editar evento</h2>
        {event.status === 'cancelled' ? (
          <p className="muted">Este evento foi cancelado e não pode mais ser editado.</p>
        ) : (
          <form onSubmit={handleSave} className="stack">
            <label className="field">
              <span>Nome</span>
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
                />
              </label>
            </div>
            {formError && <p className="error-msg">{formError}</p>}
            {feedback && <p className="success-msg">{feedback}</p>}
            <div>
              <button type="submit" className="btn" disabled={saving}>
                {saving ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
