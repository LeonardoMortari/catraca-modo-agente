# Spec — F06: Painel de Métricas do Evento

- **Feature ID:** `F06`
- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R04`, `R05`, `R12`, `R13`
- **Consumes:** `F02` (página de gestão `/organizer/events/:eventId`, tabela `events`, `requireEventOwner`), `F03` (tabela `tickets`, `SeatAvailabilityService`)
- **Provides:** Endpoint `GET /api/organizer/events/:eventId/dashboard` e componente `DashboardSection` na página de gestão do evento.

## 1. Cálculo das 6 Métricas (`src/modules/dashboard/dashboard.service.ts`)

Consulta agregada única sobre `tickets` (somando compras da vitrine `user_id IS NOT NULL` e compras da API `user_id IS NULL`) + dados de `events`:

```sql
SELECT
  COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
  COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
  COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)::int AS checkins,
  COALESCE(SUM(price_paid_cents) FILTER (WHERE status = 'confirmed'), 0)::int AS revenue_cents,
  COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded
FROM tickets
WHERE event_id = $1;
```

Cálculo de `availableSeats` (`R05`):
- Se `event.status === 'cancelled'` → `0`
- Caso contrário → `Math.max(0, event.capacity - (confirmed + pending))`

Resposta JSON de `GET /api/organizer/events/:eventId/dashboard` (protegido por `requireEventOwner`):
```json
{
  "confirmed": 3,
  "pending": 0,
  "checkins": 1,
  "availableSeats": 0,
  "revenueCents": 35000,
  "refunded": 0
}
```

## 2. Interface Web (`web/src/components/DashboardSection.tsx`)

Renderizada na página de gestão `/organizer/events/:eventId` (`R04`) com rótulos claros conforme `R12`:
- **Confirmados:** `confirmed`
- **Pendentes:** `pending`
- **Check-ins:** `checkins`
- **Vagas disponíveis:** `availableSeats`
- **Receita:** `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(revenueCents / 100)` (ex.: `R$ 350,00`, `R$ 0,00`)
- **Estornados:** `refunded`

Inclui botão "Atualizar painel" e recarrega automaticamente ao editar evento, fazer check-in ou cancelar evento.

## 3. Pontos de Isolamento para Desenvolvimento Paralelo

- Backend: `src/modules/dashboard/dashboard.service.ts` e `src/modules/dashboard/dashboard.routes.ts`.
- Frontend: `web/src/components/DashboardSection.tsx`.
- Testes: `tests/f06-dashboard.test.ts`.
- Pontos compartilhados mínimos: registro em `src/app.ts` e encaixe no slot de painel em `OrganizerEventManagePage.tsx`.
