# Spec — F07: Cancelamento Irreversível de Evento

- **Feature ID:** `F07`
- **Wave:** 5 *(Integração Cross-Cutting Final)*
- **Regras do brief:** `R02`, `R04`, `R05`, `R10`, `R11`, `R12`, `R13`
- **Consumes:** `F02` (`events`, vitrine, edição, publicação, `requireEventOwner`), `F03` (`tickets`, `payment_jobs`, `PurchaseService`, `SeatAvailabilityService`, gateway worker, "Meus ingressos"), `F04` (`/api/partner/*`), `F05` (check-in), `F06` (painel)
- **Provides:** Endpoint `POST /api/organizer/events/:eventId/cancel` e ação de cancelamento irreversível na página de gestão `/organizer/events/:eventId`, integrando e validando todas as fronteiras do sistema.

## 1. Transação Atômica de Cancelamento (`src/modules/cancellation/cancellation.service.ts`)

`cancelEvent(eventId, organizerId)`:
1. Abre transação PostgreSQL (`BEGIN`):
   - `SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE`
   - Se não existe ou `organizer_id !== organizerId` → `ROLLBACK` + `404 event_not_found` (`R13`).
   - Se `status !== 'published'` → `ROLLBACK` + `409 {"error":"event_cannot_be_cancelled"}` (só cancela evento publicado; cancelamento é irreversível, `R11`).
   - Atualiza o evento:
     ```sql
     UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1;
     ```
   - Estorna todos os ingressos confirmados e cancela todos os pendentes na **mesma transação** (latência < 50ms, muito abaixo do limite de 10s de `R11`):
     ```sql
     UPDATE tickets
     SET status = CASE
       WHEN status = 'confirmed' THEN 'refunded'
       WHEN status = 'pending' THEN 'cancelled'
       ELSE status
     END,
     updated_at = NOW()
     WHERE event_id = $1 AND status IN ('confirmed', 'pending');
     ```
   - `COMMIT`.
2. Retorna `200 { event: { id, status: 'cancelled' }, refundedCount, cancelledCount }`.

## 2. Garantias Cross-Feature (Integração de Ponta a Ponta)

- **Imunidade a callback tardio do gateway (`CF-14` / `R11`):**
  - Quando um `payment_job` pendente (ex.: cartão `0003` ou `0004`, 30–40s) vencer depois do cancelamento, o worker de `F03` executa:
    `UPDATE tickets SET status = $1 WHERE id = $2 AND status = 'pending' AND EXISTS (SELECT 1 FROM events e WHERE e.id = tickets.event_id AND e.status = 'published')`
  - Como o evento já está `cancelled` e o ticket já está `cancelled`, 0 linhas são alteradas: o ingresso permanece `cancelled` indefinidamente!
- **Bloqueio em `F02` (`CF-13`):**
  - Vitrine (`GET /api/events`) filtra `status = 'published'` → evento some imediatamente.
  - `PUT /api/organizer/events/:eventId` e `POST /api/organizer/events/:eventId/publish` rejeitam com `409 {"error":"event_cancelled"}` se `event.status === 'cancelled'`.
  - Na página de gestão `/organizer/events/:eventId`, quando `status === 'cancelled'`, o formulário de edição e o botão de publicar/cancelar não ficam disponíveis (substituídos por aviso de evento cancelado).
- **Bloqueio em `F04` (`CF-15`):**
  - `GET /api/partner/events` exclui evento cancelado.
  - `POST /api/partner/events/:eventId/purchases` retorna `404 {"error":"event_not_available"}`.
  - `GET /api/partner/tickets/:ticketId` retorna `status: "refunded"` ou `status: "cancelled"`.
- **Bloqueio em `F05` (`CF-16` / `R10`):**
  - Na página de gestão de evento cancelado, o check-in exibe `Evento cancelado` (tanto na mensagem de retorno da API seguindo a ordem 1→5 de `R10`, quanto no aviso da seção de check-in — preservando `Ingresso inválido para este evento` para códigos de outro evento caso o campo esteja disponível, ou substituindo o campo pela mensagem `Evento cancelado` conforme `R10`).
- **Atualização em `F06` (`CF-17` / `R12`):**
  - Painel calcula sobre os status atualizados: `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` e `Estornados: <total de confirmados estornados>`.

## 3. Interface Web

- Na página `/organizer/events/:eventId`, exibir botão **"Cancelar evento"** (visível apenas quando `status === 'published'`), com confirmação explícita.
- Após cancelar, recarregar evento e painel imediatamente; ocultar/desabilitar edição e republicação; exibir estado `cancelado`.
