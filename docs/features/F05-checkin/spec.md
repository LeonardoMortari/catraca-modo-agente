# Spec — F05: Check-in de Ingressos

- **Feature ID:** `F05`
- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R04`, `R09`, `R10`, `R13`
- **Consumes:** `F02` (página de gestão `/organizer/events/:eventId` e `requireEventOwner`), `F03` (tabela `tickets`: `code`, `event_id`, `status`, `checked_in`)
- **Provides:** Endpoint `POST /api/organizer/events/:eventId/checkin` e componente `CheckinSection` na página de gestão do evento.

## 1. Regra de Precedência Exata (`R10`)

Ao receber `{ code }` em `POST /api/organizer/events/:eventId/checkin` (protegido por `requireEventOwner`):
Normalizar `code = code.trim().toUpperCase()`. Dentro de transação PostgreSQL (`BEGIN`):
1. Buscar o evento (`SELECT id, status FROM events WHERE id = $1 FOR SHARE`) e buscar o ticket (`SELECT id, event_id, status, checked_in FROM tickets WHERE code = $1 AND event_id = $2 FOR UPDATE`).
2. **Situação 1:** Se não existe ticket com esse código **para este `eventId`** (inexistente ou pertence a outro evento) → retorna `200 { allowed: false, reason: 'invalid_ticket', message: 'Ingresso inválido para este evento' }`.
3. **Situação 2:** Se `event.status === 'cancelled'` → retorna `200 { allowed: false, reason: 'event_cancelled', message: 'Evento cancelado' }`.
4. **Situação 3:** Se `ticket.status !== 'confirmed'` (`pending`, `declined`, `cancelled`, `refunded`) → retorna `200 { allowed: false, reason: 'not_confirmed', message: 'Ingresso não confirmado' }`.
5. **Situação 4:** Se `ticket.checked_in === true` → retorna `200 { allowed: false, reason: 'already_used', message: 'Ingresso já utilizado' }`.
6. **Situação 5:** Executa `UPDATE tickets SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW() WHERE id = $1 AND checked_in = FALSE`, faz `COMMIT` e retorna `200 { allowed: true, reason: 'ok', message: 'Entrada liberada' }`.

> **Atenção:** `checked_in` nunca altera `tickets.status` (permanece `confirmed`). O `FOR UPDATE` no ticket também evita check-in duplicado em cliques simultâneos.

## 2. Interface Web (`web/src/components/CheckinSection.tsx`)

- Renderizada na página de gestão `/organizer/events/:eventId` (`R04`).
- Se `event.status === 'cancelled'`, pode exibir a mensagem literal **`Evento cancelado`** (ou manter o formulário que segue a lista `R10`, retornando `Evento cancelado` para ingressos do evento e `Ingresso inválido para este evento` para códigos inválidos — manter o formulário com aviso ou tratar ambos conforme `R10`). Optamos por manter o campo de check-in funcional exibindo o retorno exato da API seguindo estritamente a ordem 1→5 de `R10` (e em `F07`, ao cancelar, a mensagem `Evento cancelado` também aparece claramente na seção).
- Exibe a `message` retornada pela API literalmente em destaque na tela, e chama callback `onCheckinSuccess()` para que o painel (quando integrado) recarregue os números.

## 3. Pontos de Isolamento para Desenvolvimento Paralelo

- Backend: `src/modules/checkin/checkin.service.ts` e `src/modules/checkin/checkin.routes.ts`.
- Frontend: `web/src/components/CheckinSection.tsx`.
- Testes: `tests/f05-checkin.test.ts`.
- Pontos compartilhados mínimos: registro em `src/app.ts` e encaixe no slot de check-in em `OrganizerEventManagePage.tsx`.
