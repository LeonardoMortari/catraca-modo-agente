# Spec — F02: Gestão de Eventos e Vitrine Pública

- **Feature ID:** `F02`
- **Wave:** 2
- **Regras do brief:** `R01`, `R02`, `R03`, `R04`, `R13`
- **Consumes:** `F01` (`users`, `requireRole('organizer')`, `getSessionUser`, `OrganizerGuard`)
- **Provides:** Tabela `events`, CRUD e publicação do organizador, página de gestão `/organizer/events/:eventId`, guard `requireEventOwner`, consulta `listPublishedEvents()` e Vitrine Pública (`/`).

## 1. Modelo de Dados (`src/db/migrations/003_events.sql`)

```sql
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  location TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity >= 1),
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_events_organizer_id ON events(organizer_id);
CREATE INDEX IF NOT EXISTS idx_events_status ON events(status);
```

- IDs de eventos gerados como `evt_<8 chars hex/alnum>` (string URL-safe).

## 2. Regras de Validação (`R01`, `R02`, `R03`)

- `name`: string não vazia (trim).
- `startsAt`: data/hora ISO válida e **estritamente no futuro** (`new Date(startsAt).getTime() > Date.now()`) tanto ao **criar** quanto ao **editar** (`R01`).
- `location`: string não vazia (trim).
- `capacity`: número inteiro `>= 1` (`R01`). Na edição, também aceita gancho/serviço de verificação de vagas ocupadas (acoplado em `F03` para `R03`).
- `priceCents`: inteiro `> 0` (na UI o organizador digita em reais, ex.: `100,00` ou `100.00`, convertido com precisão para centavos `Math.round(valor * 100)`).
- Todo evento nasce com `status = 'draft'` (`R02`).
- Publicação: apenas transição `draft → published` (evento já `cancelled` não pode ser editado nem republicado).

## 3. Guard de Isolamento (`src/modules/events/events.guards.ts`)

- `requireEventOwner(request, reply, db)`:
  - Exige sessão `organizer` (`401` se não autenticado, `403` se participante).
  - Busca evento por `id` e verifica `event.organizer_id === request.user.id`.
  - Se não existir ou pertencer a outro organizador → retorna **`404 {"error":"event_not_found"}`** (nunca vaza existência nem qualquer campo do evento de outro organizador — `R13`).

## 4. Endpoints

### Públicos (Vitrine)
- `GET /api/events`: retorna apenas eventos com `status = 'published'` ordenados por `starts_at ASC`, incluindo `id`, `name`, `startsAt`, `location`, `capacity`, `priceCents`, `availableSeats` (em `F02`, `availableSeats = capacity`; em `F03`, passa a usar `SeatAvailabilityService`).

### Organizador (protegidos por `requireRole('organizer')` + `requireEventOwner`)
- `GET /api/organizer/events`: lista apenas eventos onde `organizer_id = request.user.id`.
- `POST /api/organizer/events`: cria evento em `draft` validando `R01`; retorna `201`.
- `GET /api/organizer/events/:eventId`: retorna dados do evento (protegido por `requireEventOwner`).
- `PUT /api/organizer/events/:eventId`: edita `name`, `startsAt` (futura), `location`, `capacity`, `priceCents` (bloqueia se `cancelled`, valida `R01`/`R03`).
- `POST /api/organizer/events/:eventId/publish`: altera `draft → published` (rejeita se `cancelled`).

## 5. Interface Web

- **`/` (Vitrine Pública):** lista eventos publicados (nome, data/hora, local, preço em R$, vagas disponíveis). Visitante deslogado acessa normalmente; rascunhos nunca aparecem.
- **`/organizer`:** lista apenas os eventos do organizador logado (com status `rascunho`/`publicado`/`cancelado` e link para a página de gestão) + formulário/modal para criar novo evento.
- **`/organizer/events/:eventId` (Página de Gestão — `R04`):**
  - Exibe nome, status, dados atuais, formulário de edição, botão **Publicar** (quando rascunho) e slots bem definidos para acoplar `Painel (F06)`, `Check-in (F05)` e `Cancelamento (F07)`.
  - Se a API retornar `401`/`403`/`404` (outro organizador, participante ou visitante), **não renderiza nenhum dado do evento** (`R13`).
