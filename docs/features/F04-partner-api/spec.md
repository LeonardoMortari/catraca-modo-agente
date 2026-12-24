# Spec — F04: API de Parceiros (Contrato Fixo)

- **Feature ID:** `F04`
- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R02`, `R05`, `R06`, `R07`, `R08`, `R09` + Contrato Fixo da API de Parceiros
- **Consumes:** `F02` (`listPublishedEvents`), `F03` (`PurchaseService.createPurchase`, `SeatAvailabilityService`, tabela `tickets`)
- **Provides:** Middleware `requirePartnerApiKey` e rotas fixas `GET /api/partner/events`, `POST /api/partner/events/:eventId/purchases`, `GET /api/partner/tickets/:ticketId`.

## 1. Autenticação por Chave (`src/modules/partner/partner.guards.ts`)

- Cabeçalho obrigatório em todas as rotas `/api/partner/*`: `X-Api-Key`.
- Comparação em tempo constante (`crypto.timingSafeEqual`) com `env.partnerApiKey`.
- Ausente ou divergente → **`401 {"error":"unauthorized"}`** (verificado **antes** de qualquer validação de body ou rota).

## 2. Rotas (Contrato Fixo Exato)

### 2.1. `GET /api/partner/events`
- Retorna `200` com array JSON contendo somente eventos `status = 'published'` (nunca `draft` nem `cancelled`, `R02`).
- Formato exato de cada item:
  ```json
  {
    "id": "evt_8f2k",
    "name": "Jazz no Porão",
    "startsAt": "2026-12-05T21:00:00.000Z",
    "priceCents": 10000,
    "availableSeats": 2
  }
  ```

### 2.2. `POST /api/partner/events/:eventId/purchases`
- Body esperado: `{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }`.
- **Ordem estrita de verificação após `X-Api-Key` (`401`):**
  1. **Corpo inválido** (campo faltando, e-mail mal formado via Zod `.email()`, `cardNumber` diferente de 16 dígitos `^\d{16}$`) → **`422 {"error":"invalid_request"}`**.
  2. **Evento inexistente, `draft` ou `cancelled`** → **`404 {"error":"event_not_available"}`**.
  3. **Sem vaga disponível (`R07`)** → **`409 {"error":"sold_out"}`**.
- **Sucesso:** delega para `PurchaseService.createPurchase({ eventId, userId: null, buyerEmail, cardNumber })` e retorna **`202`**:
  ```json
  { "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }
  ```
- Compras pela API gravam `user_id = NULL`, mas entram na mesma tabela `tickets`, ocupam vaga, acionam o gateway simulado e participam de painel, check-in e cancelamento igualmente às da vitrine.

### 2.3. `GET /api/partner/tickets/:ticketId`
- Busca em `tickets` por `id = ticketId`, independentemente do canal de venda (`user_id` preenchido ou `NULL`).
- Não encontrado → **`404 {"error":"ticket_not_found"}`**.
- Encontrado → **`200`**:
  ```json
  {
    "ticketId": "tkt_51xq",
    "code": "K7Q2M9XA",
    "eventId": "evt_8f2k",
    "status": "confirmed",
    "checkedIn": false
  }
  ```

## 3. Pontos de Isolamento para Desenvolvimento Paralelo

- Todo código novo de `F04` fica isolado em `src/modules/partner/` e `tests/f04-partner-api.test.ts`.
- Único ponto compartilhado: registro de `registerPartnerRoutes(app, db)` em `src/app.ts`.
