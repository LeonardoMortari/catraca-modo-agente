# Relatório de Avaliação Independente — F06: Painel de Métricas do Evento (`eval-01`)

- **Feature:** `F06` — Painel de Métricas do Evento (`docs/features/F06-dashboard/contract.md`)
- **Data/Hora (ISO-8601):** `2026-12-24T12:39:35-03:00`
- **Commit avaliado:** `83ff38dab3d7f47af2492afe271d363f36e4f09e`
- **Branch avaliada:** `feat/f06-dashboard`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Ambiente exercitado:** Docker Compose local (`./scripts/up.sh`), `$WEB = $API = http://localhost:3000`, navegador real Chrome Headless via CDP + requisições HTTP reais + PostgreSQL 16 + `./scripts/gates.sh`
- **Veredito Geral:** **APROVADO**

---

## 1. Resumo dos Itens Verificáveis (`C01`–`C06`)

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Evento `E1` (lotação 2, R$ 100,00) publicado exibe 6 indicadores iniciais zerados e `Vagas disponíveis: 2` na API e na UI (`/organizer/events/$E1`) | **PASS** |
| **`C02`** | Ciclo de compra confirmada (`...0001`), pendente lenta (`...0004` antes de 30s), recusa após 45s e nova compra confirmada (`...0001`) refletidos corretamente no painel | **PASS** |
| **`C03`** | Alteração de preço para R$ 150,00 e lotação para 3 + 3º ingresso (`...0001`, inclusive sem `user_id`) resulta em `Confirmados: 3` e `Receita: R$ 350,00` (`revenueCents: 35000`) | **PASS** |
| **`C04`** | Ingresso confirmado marcado como `checked_in = true` no PostgreSQL mantém `Confirmados: 3`, eleva `Check-ins: 1` e preserva `Receita: R$ 350,00` | **PASS** |
| **`C05`** | Organizador B (`404`), Participante (`403`) e Visitante (`401`) bloqueados na API e na UI (`/organizer/events/$E1`) sem expor nenhum dado do painel | **PASS** |
| **`C06`** | `./scripts/gates.sh` retorna exit code `0` com typecheck, lint e 15/15 testes passando (incluindo exclusão de `refunded` da receita e contagem em `Estornados`) | **PASS** |

---

## 2. Evidências Detalhadas por Item

### `C01` — Estado inicial dos 6 indicadores em `/organizer/events/$E1` e `GET /api/organizer/events/$E1/dashboard`

- **Status:** **PASS**
- **Ações executadas:**
  1. Subida do ambiente via `./scripts/up.sh` em `/mnt/c/Users/leo_m/Desktop/mba/desafios/catraca-wt-f06` (`[catraca] Ready at http://localhost:3000`).
  2. Login como Organizador A (`POST /api/auth/login` com `org-a@catraca.local` / `Catraca123!`).
  3. Criação de `E1` (`POST /api/organizer/events`, nome `Eval F06 Show E1`, `capacity: 2`, `priceCents: 10000`, data futura) → `201` (`id: evt_d5be1d2d`, `status: draft`).
  4. Publicação de `E1` (`POST /api/organizer/events/evt_d5be1d2d/publish`) → `200` (`status: published`).
  5. Consulta à API `GET /api/organizer/events/evt_d5be1d2d/dashboard` e carregamento da página real `http://localhost:3000/organizer/events/evt_d5be1d2d` no Chrome Headless autenticado como Organizador A.
- **Evidência literal (API):**
  - HTTP `200`
  ```json
  {"confirmed":0,"pending":0,"checkins":0,"availableSeats":2,"revenueCents":0,"refunded":0}
  ```
- **Evidência literal (UI renderizada em `/organizer/events/evt_d5be1d2d`):**
  - Título da seção: `Painel do evento`
  - Cartões renderizados:
    - `metric-confirmed`: `Confirmados 0`
    - `metric-pending`: `Pendentes 0`
    - `metric-checkins`: `Check-ins 0`
    - `metric-available-seats`: `Vagas disponíveis 2`
    - `metric-revenue`: `Receita R$ 0,00`
    - `metric-refunded`: `Estornados 0`

---

### `C02` — Transições do gateway (`...0001` aprovado, `...0004` pendente lento antes de 30s, recusa após 45s e nova aprovação)

- **Status:** **PASS**
- **Ações executadas:**
  1. Login como Participante (`participante@catraca.local` / `Catraca123!`).
  2. Compra 1 (`POST /api/events/evt_d5be1d2d/purchases` com cartão `4111111111110001`) → HTTP `202` `{"ticketId":"tkt_12e607c40305","code":"533YKBXT","status":"pending"}`; aguardada confirmação do gateway (2–5s).
  3. Compra 2 (`POST /api/events/evt_d5be1d2d/purchases` com cartão `4111111111110004`) → HTTP `202` `{"ticketId":"tkt_8dad5e33c22f","code":"VU63Q6JG","status":"pending"}`.
  4. Consulta imediata (< 30s) à API e à UI `/organizer/events/evt_d5be1d2d` como Organizador A.
  5. Espera real de ~45,5s para conclusão da recusa do cartão `0004` (janela 30–40s do gateway simulado) e nova consulta à API.
  6. Compra 3 (`POST /api/events/evt_d5be1d2d/purchases` com cartão `4111111111110001` a R$ 100,00) → HTTP `202` `{"ticketId":"tkt_b90801096321","code":"5WS9BDRK","status":"pending"}`; aguardada confirmação (2–5s) e nova consulta à API e à UI.
- **Evidência literal — Enquanto `...0004` pendente (antes de 30s):**
  - API `GET /api/organizer/events/evt_d5be1d2d/dashboard` → HTTP `200`:
    ```json
    {"confirmed":1,"pending":1,"checkins":0,"availableSeats":0,"revenueCents":10000,"refunded":0}
    ```
  - UI `/organizer/events/evt_d5be1d2d`:
    - `Confirmados 1`, `Pendentes 1`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 100,00`, `Estornados 0`
- **Evidência literal — Após 45s (recusa do `...0004` e liberação de vaga):**
  - API `GET /api/organizer/events/evt_d5be1d2d/dashboard` → HTTP `200`:
    ```json
    {"confirmed":1,"pending":0,"checkins":0,"availableSeats":1,"revenueCents":10000,"refunded":0}
    ```
- **Evidência literal — Após nova aprovação a R$ 100,00 (`tkt_b90801096321`):**
  - API `GET /api/organizer/events/evt_d5be1d2d/dashboard` → HTTP `200`:
    ```json
    {"confirmed":2,"pending":0,"checkins":0,"availableSeats":0,"revenueCents":20000,"refunded":0}
    ```
  - UI `/organizer/events/evt_d5be1d2d`:
    - `Confirmados 2`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 200,00`, `Estornados 0`

---

### `C03` — Reajuste de preço (R$ 150,00), aumento de lotação (3), receita histórica (`R$ 350,00`) e agregação com ingresso sem `user_id`

- **Status:** **PASS**
- **Ações executadas:**
  1. Como Organizador A, `PUT /api/organizer/events/evt_d5be1d2d` alterando `capacity: 3` e `priceCents: 15000` → HTTP `200` `{"capacity":3,"priceCents":15000}`.
  2. Compra do 3º ingresso (`POST /api/events/evt_d5be1d2d/purchases` com cartão `4111111111110001`) → HTTP `202` `{"ticketId":"tkt_e94d13be6b32","code":"X5ZAANKJ","status":"pending"}`; aguardada confirmação.
  3. Como F04 roda em branch paralela na Wave 4, simulado canal externo sem `user_id` no 3º ingresso já confirmado via PostgreSQL (`UPDATE tickets SET user_id = NULL WHERE id = 'tkt_e94d13be6b32' RETURNING id, user_id, status, price_paid_cents;` → `tkt_e94d13be6b32||confirmed|15000`).
  4. Consulta à API e recarregamento da UI `/organizer/events/evt_d5be1d2d`.
- **Evidência literal (API):**
  - HTTP `200`
  ```json
  {"confirmed":3,"pending":0,"checkins":0,"availableSeats":0,"revenueCents":35000,"refunded":0}
  ```
- **Evidência literal (UI renderizada em `/organizer/events/evt_d5be1d2d`):**
  - `Confirmados 3`, `Pendentes 0`, `Check-ins 0`, `Vagas disponíveis 0`, `Receita R$ 350,00`, `Estornados 0`
  - Confirma preservação dos preços históricos (`10000 + 10000 + 15000 = 35000` centavos = `R$ 350,00`) somando ingressos da vitrine (`user_id IS NOT NULL`) e de canal externo (`user_id IS NULL`).

---

### `C04` — Contabilização de check-in mantendo o ingresso em `Confirmados`

- **Status:** **PASS**
- **Ações executadas:**
  1. Como F05 roda em branch paralela na Wave 4, atualizado 1 ingresso confirmado diretamente no PostgreSQL:
     `docker compose exec -T db psql -U catraca -d catraca -t -A -c "UPDATE tickets SET checked_in = TRUE WHERE id = 'tkt_12e607c40305' RETURNING id, status, checked_in;"`
     Saída literal: `tkt_12e607c40305|confirmed|t` / `UPDATE 1`.
  2. Consulta à API `GET /api/organizer/events/evt_d5be1d2d/dashboard` e recarregamento da página `/organizer/events/evt_d5be1d2d` no Chrome Headless.
- **Evidência literal (API):**
  - HTTP `200`
  ```json
  {"confirmed":3,"pending":0,"checkins":1,"availableSeats":0,"revenueCents":35000,"refunded":0}
  ```
- **Evidência literal (UI renderizada em `/organizer/events/evt_d5be1d2d`):**
  - `Confirmados 3`, `Pendentes 0`, `Check-ins 1`, `Vagas disponíveis 0`, `Receita R$ 350,00`, `Estornados 0`
  - Confirma que o ingresso com check-in permanece contado em `Confirmados` (`3`), incrementa `Check-ins` (`1`) e mantém `Receita R$ 350,00`.

---

### `C05` — Controle de acesso e isolamento estrito (`R13`)

- **Status:** **PASS**
- **Ações executadas:**
  1. Chamadas a `GET /api/organizer/events/evt_d5be1d2d/dashboard` com sessão de Organizador B (`org-b@catraca.local`), sessão de Participante (`participante@catraca.local`) e sem autenticação (Visitante).
  2. Navegação real no Chrome Headless para `http://localhost:3000/organizer/events/evt_d5be1d2d` com cada um dos 3 perfis.
- **Evidências literais (API):**
  - **Organizador B:** HTTP `404` `{"error":"event_not_found"}`
  - **Participante:** HTTP `403` `{"error":"forbidden"}`
  - **Visitante deslogado:** HTTP `401` `{"error":"unauthorized"}`
- **Evidências literais (UI `/organizer/events/evt_d5be1d2d`):**
  - **Organizador B:** `heading: "Acesso indisponível"`, `dashboardHeading: null`, todos os 6 `data-testid="metric-*"` ausentes (`null`). Texto exibido: `Acesso indisponível Evento não encontrado ou acesso não autorizado. Voltar aos meus eventos` (nenhum nome, métrica ou valor do evento `evt_d5be1d2d` exposto).
  - **Participante:** `heading: "Acesso negado"`, `dashboardHeading: null`, todos os 6 `metric-*` `null`. Texto exibido: `Acesso negado Esta área é exclusiva para organizadores. Voltar para a vitrine`.
  - **Visitante deslogado:** `heading: "Acesso restrito"`, `dashboardHeading: null`, todos os 6 `metric-*` `null`. Texto exibido: `Acesso restrito Faça login como organizador para acessar esta área. Entrar`.

---

### `C06` — Execução integral dos gates automatizados (`./scripts/gates.sh`)

- **Status:** **PASS**
- **Comando executado:**
  `wsl -e bash -lc "cd /mnt/c/Users/leo_m/Desktop/mba/desafios/catraca-wt-f06 && ./scripts/gates.sh"`
- **Evidência literal de saída (exit code `0`):**
  ```text
  > catraca@1.0.0 gates:internal
  > npm run typecheck && npm run lint && npm test

  > catraca@1.0.0 typecheck
  > tsc -p tsconfig.json --noEmit && tsc -p web/tsconfig.json --noEmit

  > catraca@1.0.0 lint
  > eslint src web/src tests

  > catraca@1.0.0 test
  > vitest run

   RUN  v3.2.7 /app
   ✓ tests/f06-dashboard.test.ts (4 tests) 2276ms
   ✓ tests/f03-purchases.test.ts (3 tests) 2214ms
   ✓ tests/f02-events.test.ts (2 tests) 1037ms
   ✓ tests/f01-auth.test.ts (4 tests) 1237ms
   ✓ tests/health.test.ts (2 tests) 792ms

   Test Files  5 passed (5)
        Tests  15 passed (15)
     Start at  15:39:14
     Duration  12.76s

  [catraca] All gates passed!
  ```
- **Verificação de cobertura de `refunded` e cancelamento:** `tests/f06-dashboard.test.ts` executa e valida explicitamente o caso `"excludes pending, declined, cancelled, and refunded from revenueCents, counts refunded, and returns availableSeats 0 when event is cancelled (R05, R12)"`, comprovando exclusão de `refunded`/`pending`/`declined`/`cancelled` da receita, contabilização correta de `Estornados` (`refunded`) e `availableSeats: 0` em evento cancelado.

---

## 3. Mapeamento PRD → Contrato → Status

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F06-AC01` | `R04`, `R12` | `C01`, `C06` | **PASS** |
| `F06-AC02` | `R05`, `R12` | `C01`, `C02`, `C04`, `C06` | **PASS** |
| `F06-AC03` | `R12` | `C03`, `C06` | **PASS** |
| `F06-AC04` | `R13` | `C05`, `C06` | **PASS** |
| `CF-11` | `F02 → F06` (`R04`, `R12`, `R13`) | `C01`, `C03`, `C05`, `C06` | **PASS** |
| `CF-12` | `F03 → F06` (`R03`, `R05`, `R12`) | `C02`, `C03`, `C04`, `C06` | **PASS** |

---

## 4. Conclusão

Todos os 6 itens verificáveis (`C01`–`C06`) do contrato da feature **F06 (Painel de Métricas do Evento)** foram exercitados contra o ambiente real em execução (API, PostgreSQL 16 e interface web no Chrome Headless) e pela suíte automatizada (`./scripts/gates.sh`), obtendo **100% de aprovação (6/6 PASS)** e cobertura integral dos critérios `F06-AC01` a `F06-AC04`, `CF-11` e `CF-12`.

**Veredito Final:** **APROVADO**.
