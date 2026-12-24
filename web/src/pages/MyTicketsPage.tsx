import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { formatBRL, formatDateTime, ticketStatusLabel, type TicketStatus } from '../lib/format';

interface MyTicket {
  ticketId: string;
  eventId: string;
  eventName: string;
  eventStartsAt: string;
  eventLocation: string;
  code: string;
  status: TicketStatus;
  pricePaidCents: number;
  checkedIn: boolean;
}

export function MyTicketsPage() {
  const { user, loading: authLoading } = useAuth();
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    try {
      const data = await apiFetch<{ tickets: MyTicket[] }>('/api/my-tickets');
      setTickets(data.tickets);
      setError(null);
    } catch {
      setError('Não foi possível carregar seus ingressos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user?.role === 'participant') {
      void loadTickets();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadTickets]);

  if (authLoading || loading) {
    return (
      <main className="container">
        <p>Carregando...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="container">
        <div className="card">
          <h1>Meus ingressos</h1>
          <p>Faça login como participante para ver seus ingressos.</p>
          <Link to="/login" className="btn">
            Entrar
          </Link>
        </div>
      </main>
    );
  }

  if (user.role !== 'participant') {
    return (
      <main className="container">
        <div className="card">
          <h1>Meus ingressos</h1>
          <p>Esta página é destinada a contas de participante.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="container">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
        <h1 style={{ margin: 0 }}>Meus ingressos</h1>
        <button type="button" className="btn-secondary" onClick={() => void loadTickets()}>
          Atualizar
        </button>
      </div>

      {error && <p className="error-msg">{error}</p>}
      {tickets.length === 0 ? (
        <div className="card">
          <p className="muted">
            Você ainda não comprou nenhum ingresso. <Link to="/">Explorar vitrine</Link>
          </p>
        </div>
      ) : (
        tickets.map((ticket) => (
          <article key={ticket.ticketId} className="card" data-ticket-id={ticket.ticketId}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0 }}>{ticket.eventName}</h2>
              <span className="badge">{ticketStatusLabel(ticket.status)}</span>
            </div>
            <p>
              <strong>Código:</strong> <code>{ticket.code}</code>
            </p>
            <p className="muted">
              {formatDateTime(ticket.eventStartsAt)} — {ticket.eventLocation} | Valor pago:{' '}
              {formatBRL(ticket.pricePaidCents)}
            </p>
          </article>
        ))
      )}
    </main>
  );
}
