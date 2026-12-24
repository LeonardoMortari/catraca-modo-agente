# Plano de Implementação — F04: API de Parceiros (Contrato Fixo)

1. **Guard de API Key (`src/modules/partner/partner.guards.ts`):** validar cabeçalho `X-Api-Key` com `401 {"error":"unauthorized"}`.
2. **Rotas de parceiros (`src/modules/partner/partner.routes.ts`):**
   - `GET /api/partner/events` consumindo `listPublishedEvents` + `SeatAvailabilityService`.
   - `POST /api/partner/events/:eventId/purchases` validando na ordem exata `401` → `422` → `404` → `409` → `202` via `PurchaseService.createPurchase`.
   - `GET /api/partner/tickets/:ticketId` consultando `tickets` de qualquer canal (`404 ticket_not_found` se inexistente).
3. **Registrar rotas em `src/app.ts`.**
4. **Testes automatizados (`tests/f04-partner-api.test.ts`):**
   - `401 unauthorized` sem chave e com chave inválida nas 3 rotas.
   - Ordem exata de erro (`422` mesmo para evento inexistente quando body inválido; `404` para rascunho/inexistente; `409` para esgotado).
   - `GET /api/partner/tickets/:ticketId` para ingresso comprado na **vitrine** (`CF-08`) e pela **API**, além de `404 ticket_not_found`.
   - Rajada de 30 compras simultâneas via API em 2 eventos novos de lotação 5 → `5x 202` + `25x 409` (`CF-07`).
5. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
