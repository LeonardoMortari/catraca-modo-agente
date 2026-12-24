# Spec — F03: Motor de Compras, Concorrência, Gateway Simulado e Meus Ingressos

- **Feature ID:** `F03`
- **Wave:** 3
- **Regras do brief:** `R03`, `R05`, `R06`, `R07`, `R08`, `R09`
- **Consumes:** `F01` (`requireRole('participant')`), `F02` (`events`, edição de evento, vitrine)
- **Provides:** Tabelas `tickets` e `payment_jobs`, `PurchaseService` (com lock `SELECT ... FOR UPDATE`), `SeatAvailabilityService`, worker do gateway simulado, trava de redução de lotação (`R03`), UI de compra na vitrine e tela **"Meus ingressos"**.

## 1. Modelo de Dados (`src/db/migrations/004_tickets_and_payment_jobs.sql`)

```sql
CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
  buyer_email TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  price_paid_cents INTEGER NOT NULL CHECK (price_paid_cents > 0),
  checked_in BOOLEAN NOT NULL DEFAULT FALSE,
  checked_in_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tickets_event_status ON tickets(event_id, status);
CREATE INDEX IF NOT EXISTS idx_tickets_user_id ON tickets(user_id);

CREATE TABLE IF NOT EXISTS payment_jobs (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL UNIQUE REFERENCES tickets(id) ON DELETE CASCADE,
  expected_status TEXT NOT NULL CHECK (expected_status IN ('confirmed', 'declined')),
  process_at TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_jobs_due ON payment_jobs(process_at) WHERE processed_at IS NULL;
```

## 2. Garantia de Lotação sob Concorrência (`R05`, `R06`, `R07`)

`PurchaseService.createPurchase({ eventId, userId, buyerEmail, cardNumber })`:
1. Valida `cardNumber` (`^\d{16}$`) e `buyerEmail` **antes** de tocar no banco (erro `invalid_request`).
2. Abre transação no PostgreSQL (`BEGIN`):
   - `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE`
   - Se não existe ou `status !== 'published'` → `ROLLBACK` + erro `event_not_available`.
   - `SELECT COUNT(*)::int AS occupied FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`
   - Se `occupied >= capacity` → `ROLLBACK` + erro `sold_out`.
   - Gera `ticketId` (`tkt_<hex>`) e `code` único (8 caracteres alfanuméricos maiúsculos `[A-Z0-9]`, retry em colisão improvável).
   - Insere em `tickets` com `status = 'pending'`, `price_paid_cents = event.price_cents`, `checked_in = false`.
   - Determina resultado e atraso do gateway simulado pelo final de `cardNumber` e insere em `payment_jobs` na mesma transação.
   - `COMMIT`.
3. Responde imediatamente (`pending`) sem aguardar o gateway (`R06`).

## 3. Gateway de Pagamento Simulado Assíncrono (`src/modules/purchases/gateway.worker.ts`)

- Regras de decisão pelo final do cartão de 16 dígitos:
  - `0001`: `confirmed`, atraso aleatório entre `GATEWAY_FAST_MIN_MS` (2000ms) e `GATEWAY_FAST_MAX_MS` (5000ms)
  - `0002`: `declined`, atraso entre `GATEWAY_FAST_MIN_MS` e `GATEWAY_FAST_MAX_MS`
  - `0003`: `confirmed`, atraso entre `GATEWAY_SLOW_MIN_MS` (30000ms) e `GATEWAY_SLOW_MAX_MS` (40000ms)
  - `0004`: `declined`, atraso entre `GATEWAY_SLOW_MIN_MS` e `GATEWAY_SLOW_MAX_MS`
  - Qualquer outro final: `declined`, atraso entre `GATEWAY_FAST_MIN_MS` e `GATEWAY_FAST_MAX_MS`
- Worker interno (`setInterval` a cada `250ms` em produção; método `processDueJobs()` também invocável nos testes) executa transação com `SELECT ... FROM payment_jobs WHERE processed_at IS NULL AND process_at <= NOW() FOR UPDATE SKIP LOCKED LIMIT 50`:
  - Atualiza ticket **somente se ainda estiver `pending` e o evento não estiver cancelado**:
    ```sql
    UPDATE tickets
    SET status = $1, updated_at = NOW()
    WHERE id = $2
      AND status = 'pending'
      AND EXISTS (SELECT 1 FROM events e WHERE e.id = tickets.event_id AND e.status = 'published')
    ```
  - Marca `payment_jobs.processed_at = NOW()`.

## 4. Integração com `F02` (`R03`, `R05`)

- `SeatAvailabilityService.getAvailability(eventId, client)`:
  - `occupiedSeats = COUNT(*) WHERE status IN ('pending', 'confirmed')`
  - `availableSeats = event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - occupiedSeats)`
- Atualização de `events.service.ts` (`updateEvent`):
  - Executa sob transação com `SELECT ... FROM events WHERE id = $1 FOR UPDATE`.
  - Calcula `occupiedSeats`; se `newCapacity < occupiedSeats` → rejeita com `409 {"error":"capacity_below_occupied"}` (`R03`).
- `GET /api/events` (vitrine) passa a retornar `availableSeats` real de `SeatAvailabilityService`.

## 5. Endpoints do Participante e Interface Web

- **`POST /api/events/:eventId/purchases`** (protegido por `requireRole('participant')`):
  - Body: `{ cardNumber }`. Usa `request.user.id` e `request.user.email`.
  - Retorna `202 { ticketId, code, status: 'pending' }` ou `422 invalid_request` / `404 event_not_available` / `409 sold_out`.
- **`GET /api/my-tickets`** (protegido por `requireRole('participant')`):
  - Retorna lista de ingressos do usuário autenticado com `ticketId`, `eventId`, `eventName`, `eventStartsAt`, `status`, `code`, `pricePaidCents`, `checkedIn`.
- **Vitrine (`/`):**
  - Se `availableSeats > 0`: botão/formulário para comprar (pede cartão de 16 dígitos se participante; se visitante, redireciona/sugere login).
  - Se `availableSeats === 0`: exibe literalmente **`Ingressos esgotados`** (`R07`).
- **Meus ingressos (`/my-tickets`):**
  - Lista cada ingresso comprado pelo participante com: nome do evento, rótulo do status em português (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e o código único (`R09`).
