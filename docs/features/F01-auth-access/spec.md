# Spec — F01: Autenticação, Contas e Controle de Acesso

- **Feature ID:** `F01`
- **Wave:** 1
- **Regras do brief:** `R13`
- **Consumes:** Nenhuma (fundação do sistema)
- **Provides:** Tabela `users` + seed idempotente, fluxo de cadastro/login/logout com cookie `HttpOnly`, middlewares `getSessionUser`, `requireAuth`, `requireRole`, e proteção da área `/organizer/*`.

## 1. Modelo de Dados

Tabela `users` (já criada em `001_initial_users.sql`):
- `id TEXT PRIMARY KEY` (ex.: `usr_<random>`)
- `name TEXT NOT NULL`
- `email TEXT NOT NULL UNIQUE` (sempre normalizado em lowercase + trim)
- `password_hash TEXT NOT NULL` (`crypto.scrypt` com salt aleatório de 16 bytes)
- `role TEXT NOT NULL CHECK (role IN ('organizer', 'participant'))`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

Tabela `sessions` (migration `002_sessions.sql`):
- `token TEXT PRIMARY KEY` (32 bytes hex aleatórios via `crypto.randomBytes(32)`)
- `user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `expires_at TIMESTAMPTZ NOT NULL` (validade de 7 dias)
- `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

## 2. Contrato de API Interna (`/api/auth/*`)

- **`POST /api/auth/register`**
  - Body: `{ name: string (min 2), email: string (valid email), password: string (min 6) }`.
  - Sempre cria usuário com `role = 'participant'` (`R13`: nunca aceita `role` do body!).
  - E-mail duplicado → `409 {"error":"email_already_exists"}`.
  - Sucesso → cria sessão, grava cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`), retorna `201 { user: { id, name, email, role } }`.
- **`POST /api/auth/login`**
  - Body: `{ email: string, password: string }`.
  - Valida senha via `verifyPassword` (`timingSafeEqual`).
  - Credenciais inválidas → `401 {"error":"invalid_credentials"}`.
  - Sucesso → cria sessão, grava cookie `catraca_session`, retorna `200 { user: { id, name, email, role } }`.
- **`POST /api/auth/logout`**
  - Remove sessão do banco (se existir), limpa cookie `catraca_session`, retorna `200 { ok: true }`.
- **`GET /api/auth/me`**
  - Retorna `200 { user: { id, name, email, role } | null }`.
- **`GET /api/organizer/ping`** *(endpoint de guarda base para F01, estendido nas próximas features)*
  - Protegido por `requireRole('organizer')`. Retorna `200 { ok: true, organizerId }`.

## 3. Middlewares / Guards Exportados (`src/modules/auth/auth.guards.ts`)

- `attachSessionUser(request, db)`: lê cookie `catraca_session`, consulta `sessions JOIN users` com `expires_at > NOW()`, anexa `request.user` (ou `null`).
- `requireAuth`: se `!request.user`, retorna `401 {"error":"unauthorized"}`.
- `requireRole(role)`: exige `requireAuth`; se `request.user.role !== role`, retorna `403 {"error":"forbidden"}`.

## 4. Interface Web (`web/src/`)

- `AuthContext` consumindo `GET /api/auth/me`, expondo `user`, `login`, `register`, `logout`, `refresh`.
- Barra de navegação global:
  - Links para **Vitrine (`/`)**, **Meus ingressos (`/my-tickets`, se participante)**, **Área do organizador (`/organizer`, se organizador)**, **Entrar (`/login`)**, **Criar conta (`/register`)** e botão **Sair** quando autenticado.
- Páginas:
  - `/login` — formulário de e-mail e senha (redireciona organizador para `/organizer` e participante para `/`).
  - `/register` — formulário de cadastro de participante (nome, e-mail, senha) — sem seletor de papel.
  - `/organizer` e `/organizer/*` — componente `OrganizerRouteGuard`: bloqueia visitantes (redireciona `/login` ou exibe `Acesso restrito a organizadores` sem renderizar conteúdo) e bloqueia participantes (`403 / Acesso negado`).
