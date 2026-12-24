# Plano de Implementação — F01: Autenticação, Contas e Controle de Acesso

1. **Migration de sessões:** criar `src/db/migrations/002_sessions.sql` com tabela `sessions` e índice em `user_id`.
2. **Serviço e guards de autenticação (`src/modules/auth/`):**
   - `auth.service.ts`: `registerParticipant`, `login`, `logout`, `getUserBySessionToken`.
   - `auth.guards.ts`: `attachSessionUser`, `requireAuth`, `requireRole`.
   - `auth.routes.ts`: `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` e `/api/organizer/ping`.
3. **Integração no `src/app.ts`:** registrar rotas de autenticação e hook de sessão.
4. **Frontend (`web/src/`):**
   - `context/AuthContext.tsx` e cliente `lib/api.ts` com `credentials: 'include'`.
   - Componentes `Navbar.tsx` e `OrganizerGuard.tsx`.
   - Páginas `LoginPage.tsx`, `RegisterPage.tsx`, `OrganizerHomePage.tsx` (placeholder protegido).
5. **Testes automatizados (`tests/f01-auth.test.ts`):**
   - Cadastro de participante (incluindo tentativa de forçar `role: 'organizer'` no payload).
   - Login/logout com contas da seed (Org A, Org B, Participante).
   - Bloqueio de visitante (401) e participante (403) em `/api/organizer/*`.
6. **Validação:** rodar `./scripts/gates.sh` e `./scripts/up.sh` antes de entregar ao Avaliador Independente.
