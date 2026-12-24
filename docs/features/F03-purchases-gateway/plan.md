# Plano de Implementação — F03: Motor de Compras, Concorrência, Gateway Simulado e Meus Ingressos

1. **Migration:** criar `src/db/migrations/004_tickets_and_payment_jobs.sql`.
2. **Serviços de domínio (`src/modules/purchases/`):**
   - `availability.service.ts`: `getAvailability` e `getAvailabilityForEvents` (implementando `R05`).
   - `gateway.logic.ts`: validação de 16 dígitos e cálculo de resultado/atraso (`0001`..`0004` + outros).
   - `purchase.service.ts`: `createPurchase` com transação `SELECT ... FOR UPDATE`, geração de código único e gravação de `price_paid_cents` + `payment_jobs`.
   - `gateway.worker.ts`: loop assíncrono `startGatewayWorker` / `stopGatewayWorker` + `processDuePaymentJobs` com `UPDATE` condicional seguro.
   - `purchases.routes.ts`: `POST /api/events/:eventId/purchases` e `GET /api/my-tickets`.
3. **Integração em `F02` e `src/app.ts`:**
   - Atualizar `events.service.ts` para usar `SeatAvailabilityService` em `GET /api/events` e aplicar trava `newCapacity >= occupiedSeats` sob `FOR UPDATE` em `updateEvent` (`R03`).
   - Iniciar worker no `server.ts` (com shutdown limpo) e registrar rotas em `app.ts`.
4. **Frontend (`web/src/`):**
   - Atualizar `StorefrontPage.tsx` com fluxo de compra (input de cartão 16 dígitos) e texto literal `Ingressos esgotados` quando `availableSeats === 0` ou resposta `409`.
   - Criar `MyTicketsPage.tsx` (`/my-tickets`) com rótulos PT-BR (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e código único.
5. **Testes automatizados (`tests/f03-purchases.test.ts`):**
   - Compra nasce `pending`, ocupa vaga, aprova `0001`, recusa `0002`/`0004` liberando vaga.
   - Concorrência: 30 compras simultâneas em evento lotação 5 → exatamente 5 `202` e 25 `409` (2 rodadas).
   - `R03`: redução de lotação abaixo das ocupadas rejeitada; aumento aceito; snapshot de preço preservado.
   - `CF-03`, `CF-04`, `CF-05`: participante novo compra e vê só seus ingressos; rascunho recusado.
6. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
