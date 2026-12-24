# Plano de Implementação — F02: Gestão de Eventos e Vitrine Pública

1. **Migration:** criar `src/db/migrations/003_events.sql`.
2. **Módulo `src/modules/events/`:**
   - `events.service.ts`: `createEvent`, `updateEvent`, `publishEvent`, `listOrganizerEvents`, `getOrganizerEventById`, `listPublishedEvents` (exportado para `F03`/`F04`).
   - `events.guards.ts`: `requireEventOwner` (exportado para `F05`/`F06`/`F07`).
   - `events.routes.ts`: rotas `/api/events` e `/api/organizer/events/*`.
3. **Registrar rotas no `src/app.ts`.**
4. **Frontend (`web/src/`):**
   - `pages/StorefrontPage.tsx` (`/`).
   - `pages/OrganizerEventsPage.tsx` (`/organizer`).
   - `pages/OrganizerEventManagePage.tsx` (`/organizer/events/:eventId`) com slots claros para Painel, Check-in e Cancelamento.
   - Atualizar `App.tsx` com as novas rotas.
5. **Testes automatizados (`tests/f02-events.test.ts`):**
   - Validação de `R01` (data passada na criação e na edição, lotação `< 1`, preço `<= 0`).
   - Validação de `R02` (rascunho fora da vitrine; publicado visível para visitante deslogado).
   - Validação de `R13` (`CF-01` e `CF-02`: Organizador B não vê nem acessa evento de Organizador A pela lista ou URL/endpoint direto; participante e visitante bloqueados).
6. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
