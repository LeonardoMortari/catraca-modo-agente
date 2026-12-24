# Plano de Implementação — F07: Cancelamento Irreversível de Evento

1. **Módulo `src/modules/cancellation/`:**
   - `cancellation.service.ts`: `cancelEvent` com transação `SELECT ... FOR UPDATE`, atualização atômica de `events` e `tickets` (`confirmed → refunded`, `pending → cancelled`).
   - `cancellation.routes.ts`: `POST /api/organizer/events/:eventId/cancel` protegido por `requireEventOwner`.
2. **Registrar rotas em `src/app.ts` e auditar pontos de integração:**
   - Confirmar que `events.service.ts` bloqueia edição e republicação de eventos `cancelled`.
   - Confirmar que `gateway.worker.ts` nunca altera tickets cujo status não seja `pending` ou cujo evento não seja `published`.
   - Confirmar que `partner.routes.ts`, `checkin.service.ts` e `dashboard.service.ts` refletem 100% do estado cancelado.
3. **Frontend (`OrganizerEventManagePage.tsx`):**
   - Adicionar botão **"Cancelar evento"** (quando `published`).
   - Quando `cancelled`: bloquear/ocultar edição e republicação, atualizar painel e exibir `Evento cancelado` no check-in conforme `R10`.
4. **Testes automatizados cross-feature (`tests/f07-cancellation.test.ts`):**
   - `CF-13`: cancelamento remove da vitrine e bloqueia edição/republicação (e bloqueia Org B/participante/visitante).
   - `CF-14`: `confirmed → refunded`, `pending → cancelled`, e após job tardio do gateway (`0003`/`0004`) processar, `cancelled` **continua `cancelled`** e "Meus ingressos" mostra `estornado`/`cancelado`.
   - `CF-15`: API de parceiros remove evento da listagem, recusa compra com `404 event_not_available` e consulta ticket como `refunded`/`cancelled`.
   - `CF-16`: check-in em evento cancelado retorna `Evento cancelado` para ingresso do evento (mesmo estornado) e nunca libera entrada.
   - `CF-17`: painel mostra `Confirmados 0`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 0,00` e `Estornados 1`.
5. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
