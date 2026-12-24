# Plano de Implementação — F05: Check-in de Ingressos

1. **Serviço de check-in (`src/modules/checkin/checkin.service.ts`):** implementar a avaliação na ordem estrita 1→5 de `R10` com transação e `FOR UPDATE` no ticket.
2. **Rotas (`src/modules/checkin/checkin.routes.ts`):** `POST /api/organizer/events/:eventId/checkin` protegido por `requireEventOwner`.
3. **Registrar rotas em `src/app.ts`.**
4. **Frontend (`web/src/components/CheckinSection.tsx`):** formulário de código + exibição literal da mensagem de retorno; plugar no slot de check-in da `OrganizerEventManagePage.tsx`.
5. **Testes automatizados (`tests/f05-checkin.test.ts`):**
   - Todas as 5 mensagens literais de `R10` (incluindo código de outro evento, evento cancelado com ingresso estornado, ingresso `pending`/`declined`, 1º uso `Entrada liberada` e 2º uso `Ingresso já utilizado`).
   - Isolamento `R13` (`CF-09`): Organizador B, participante e visitante bloqueados no endpoint de check-in de Organizador A.
   - Verificação de que `tickets.status` permanece `confirmed` e `checked_in` vira `true` (`CF-10`).
6. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
