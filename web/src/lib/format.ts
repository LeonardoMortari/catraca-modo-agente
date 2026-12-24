export function formatBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export function toDatetimeLocalValue(iso: string): string {
  const date = new Date(iso);
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function parseReaisToCents(raw: string): number {
  const normalized = raw.replace(',', '.').trim();
  const value = Number(normalized);
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * 100);
}

export function eventStatusLabel(status: 'draft' | 'published' | 'cancelled'): string {
  switch (status) {
    case 'draft':
      return 'rascunho';
    case 'published':
      return 'publicado';
    case 'cancelled':
      return 'cancelado';
  }
}

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export function ticketStatusLabel(status: TicketStatus): string {
  switch (status) {
    case 'pending':
      return 'pendente';
    case 'confirmed':
      return 'confirmado';
    case 'declined':
      return 'recusado';
    case 'cancelled':
      return 'cancelado';
    case 'refunded':
      return 'estornado';
  }
}
