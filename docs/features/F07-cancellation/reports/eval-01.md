# Relatório de Avaliação Independente — F07: Cancelamento Irreversível de Evento (`eval-01`)

- **Feature:** `F07` — Cancelamento Irreversível de Evento (`docs/features/F07-cancellation/contract.md`)
- **Data/Hora (ISO-8601):** `2026-12-24T15:53:55-03:00`
- **Commit avaliado:** `8e82d822a143a7bdebcbff39e76eefbaba72f049`
- **Branch avaliada:** `feat/f07-cancellation`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Ambiente exercitado:** Docker Compose local (`./scripts/up.sh`), `$WEB = $API = http://localhost:3000` (modo simulado padrão: 2–5s e 30–40s), navegador real Chrome Headless via CDP + requisições HTTP reais + PostgreSQL 16 + `./scripts/gates.sh`
- **Veredito Geral:** **APROVADO**

---

## 1. Resumo dos Itens Verificáveis (`C01`–`C07`)

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Criação/publicação de `E3` (lotação 5, R$ 50,00), compras `T5` (`...0003` lento), `T6` (`...0001`, `C6`) pela API e `T7` (`...0001`) pela vitrine; cancelamento via página de gestão antes de 30s (`200`), remoção imediata da vitrine e de `GET /api/partner/events`, e em ≤10s `T6 = refunded`, `T5 = cancelled` e `T7 = estornado` em "Meus ingressos" | **PASS** |
| **`C02`** | Após cancelamento de `E3`: compra pela API retorna `404 {"error":"event_not_available"}`, edição (`PUT`) e republicação (`POST /publish`) retornam `409`, e UI `/organizer/events/$E3` bloqueia edição e republicação | **PASS** |
| **`C03`** | Passados 46,01s (≥45s) desde a compra de `T5` (`...0003`), `T5` permanece `cancelled` (imune ao callback tardio do gateway) e `T6` (assim como `T7`) permanece `refunded` | **PASS** |
| **`C04`** | Check-in de `C6` em `E3` retorna literalmente `Evento cancelado` na API e exibe `Evento cancelado` na UI `/organizer/events/$E3`, nunca liberando entrada nem retornando `Ingresso não confirmado` | **PASS** |
| **`C05`** | Painel de `E3` na API e na UI exibe exatamente `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` (`revenueCents: 0`) e `Estornados: 2` | **PASS** |
| **`C06`** | Tentativas de cancelar evento publicado `E_PUB` de Organizador A bloqueadas para Organizador B (`404`), Participante (`403`) e Visitante (`401`), mantendo `E_PUB` publicado na vitrine | **PASS** |
| **`C07`** | `./scripts/gates.sh` retorna exit code `0` com `typecheck`, `lint` e toda a suíte (`F01`–`F07`, 8 arquivos / 24 testes) passando | **PASS** |

---

## 2. Evidências Detalhadas por Item

### `C01` — Fluxo completo de cancelamento pela página de gestão, remoção imediata e estorno/cancelamento em ≤10s

- **Status:** **PASS**
- **Ações executadas:**
  1. Subida do ambiente em modo simulado padrão via `./scripts/up.sh` (`[catraca] Ready at http://localhost:3000`).
  2. Login como Organizador A (`org-a@catraca.local`) e Participante (`participante@catraca.local`) via `POST /api/auth/login`.
  3. Criação de `E3` (`POST /api/organizer/events`: nome `Evento E3 Eval F07`, data futura `2026-12-31T18:51:42.776Z`, local `Bar Catraca Central`, `capacity: 5`, `priceCents: 5000`) → HTTP `201` (`id: evt_f39947da`).
  4. Publicação de `E3` (`POST /api/organizer/events/evt_f39947da/publish`) → HTTP `200`. Confirmada presença de `E3` em `GET /api/events` (`true`) e `GET /api/partner/events` (`true`).
  5. Compras em sequência:
     - `T5` via `POST /api/partner/events/evt_f39947da/purchases` (`X-Api-Key: catraca-partner-key-2026`, cartão `4000000000000003` — lento aprovado 30–40s) → HTTP `202` `{"ticketId":"tkt_6d7a18a61669","code":"5CUY6R7E","status":"pending"}`.
     - `T6` via `POST /api/partner/events/evt_f39947da/purchases` (cartão `4000000000000001` — rápido aprovado 2–5s) → HTTP `202` `{"ticketId":"tkt_9a7895561005","code":"RGFKY43P","status":"pending"}` (`C6 = RGFKY43P`).
     - `T7` via `POST /api/events/evt_f39947da/purchases` como Participante autenticado (cartão `4000000000000001`) → HTTP `202` `{"ticketId":"tkt_3529b53b645a","code":"WW3836LM","status":"pending"}`.
  6. Aos `3,14s` da compra de `T5`, confirmado via `GET /api/partner/tickets/*` que `T6` e `T7` estavam `confirmed` e `T5` continuava `pending`.
  7. Aos **`4,54s`** da compra de `T5` (bem antes dos 30s), na UI real `http://localhost:3000/organizer/events/evt_f39947da` (Chrome Headless logado como Organizador A), acionado o botão `Cancelar evento` e em seguida `Confirmar cancelamento`.
  8. Verificação imediata (`0,85s`–`0,88s` após o clique) na vitrine (API e UI `/`), em `GET /api/partner/events`, em `GET /api/partner/tickets/{T5,T6,T7}`, em `GET /api/my-tickets` e na UI `/my-tickets` logado como Participante.
- **Evidências literais:**
  - Requisição de rede disparada pela UI de gestão:
    - `POST http://localhost:3000/api/organizer/events/evt_f39947da/cancel` → HTTP `200 OK`
  - Remoção imediata da vitrine e da API de parceiros:
    - `GET /api/events` contém `evt_f39947da`: `false`
    - UI `/` (visitante deslogado) contém `Evento E3 Eval F07`: `false`
    - `GET /api/partner/events` contém `evt_f39947da`: `false`
  - Estados dos ingressos em `0,88s` após o cancelamento (≤10s):
    - `GET /api/partner/tickets/tkt_9a7895561005` (`T6`) → HTTP `200`:
      ```json
      {"ticketId":"tkt_9a7895561005","code":"RGFKY43P","eventId":"evt_f39947da","status":"refunded","checkedIn":false}
      ```
    - `GET /api/partner/tickets/tkt_6d7a18a61669` (`T5`) → HTTP `200`:
      ```json
      {"ticketId":"tkt_6d7a18a61669","code":"5CUY6R7E","eventId":"evt_f39947da","status":"cancelled","checkedIn":false}
      ```
    - `GET /api/partner/tickets/tkt_3529b53b645a` (`T7`) → HTTP `200`:
      ```json
      {"ticketId":"tkt_3529b53b645a","code":"WW3836LM","eventId":"evt_f39947da","status":"refunded","checkedIn":false}
      ```
    - `GET /api/my-tickets` (Participante) — item `T7`:
      ```json
      {"ticketId":"tkt_3529b53b645a","eventId":"evt_f39947da","eventName":"Evento E3 Eval F07","eventStartsAt":"2026-12-31T18:51:42.776Z","eventLocation":"Bar Catraca Central","code":"WW3836LM","status":"refunded","pricePaidCents":5000,"checkedIn":false,"createdAt":"2026-12-24T18:51:42.845Z"}
      ```
    - UI `/my-tickets` (Chrome Headless, Participante) — texto literal do card `[data-ticket-id="tkt_3529b53b645a"]`:
      ```text
      Evento E3 Eval F07
      estornado

      Código: WW3836LM

      31/12/2026, 15:51 — Bar Catraca Central | Valor pago: R$ 50,00
      ```

---

### `C02` — Bloqueio de novas compras, edição e republicação em evento cancelado (API e UI)

- **Status:** **PASS**
- **Ações executadas:**
  1. `POST /api/partner/events/evt_f39947da/purchases` com `X-Api-Key` válida e cartão `4000000000000001`.
  2. `POST /api/events/evt_f39947da/purchases` (vitrine, Participante) com cartão `4000000000000001`.
  3. `PUT /api/organizer/events/evt_f39947da` (Organizador A tentando alterar nome/local/lotação/preço).
  4. `POST /api/organizer/events/evt_f39947da/publish` (Organizador A tentando republicar).
  5. `POST /api/organizer/events/evt_f39947da/cancel` (Organizador A tentando cancelar novamente).
  6. Inspeção do DOM renderizado em `/organizer/events/evt_f39947da` no Chrome Headless como Organizador A.
- **Evidências literais (API):**
  - Compra pela API de parceiros → HTTP `404`:
    ```json
    {"error":"event_not_available"}
    ```
  - Compra pela vitrine → HTTP `404`:
    ```json
    {"error":"event_not_available"}
    ```
  - Edição (`PUT /api/organizer/events/evt_f39947da`) → HTTP `409`:
    ```json
    {"error":"event_cancelled"}
    ```
  - Republicação (`POST /api/organizer/events/evt_f39947da/publish`) → HTTP `409`:
    ```json
    {"error":"event_cancelled"}
    ```
  - Novo cancelamento (`POST /api/organizer/events/evt_f39947da/cancel`) → HTTP `409`:
    ```json
    {"error":"event_cannot_be_cancelled"}
    ```
- **Evidências literais (UI `/organizer/events/evt_f39947da`):**
  - Botões presentes na página: `["Sair", "Atualizar painel", "Validar check-in"]` — ausentes `Publicar evento`, `Salvar alterações` e `Cancelar evento`.
  - Inputs de formulário de edição ausentes (único `<input>` presente pertence à seção de check-in: `placeholder: "Ex: AB12CD34"`).
  - Seção `Editar evento` renderiza literalmente:
    ```text
    Editar evento

    Este evento foi cancelado e não pode mais ser editado.
    ```

---

### `C03` — Imunidade ao callback tardio do gateway após ≥45 segundos (`T5` com cartão `...0003`)

- **Status:** **PASS**
- **Ações executadas:**
  1. Aguardados **`46,01` segundos reais** desde o instante da compra de `T5` (`4000000000000003`, janela simulada de 30–40s já concluída).
  2. Nova consulta a `GET /api/partner/tickets/tkt_6d7a18a61669` (`T5`), `GET /api/partner/tickets/tkt_9a7895561005` (`T6`), `GET /api/partner/tickets/tkt_3529b53b645a` (`T7`) e `GET /api/organizer/events/evt_f39947da/dashboard`.
- **Evidências literais (aos `46,01s` desde a compra de `T5`):**
  - `GET /api/partner/tickets/tkt_6d7a18a61669` (`T5`) → HTTP `200`:
    ```json
    {"ticketId":"tkt_6d7a18a61669","code":"5CUY6R7E","eventId":"evt_f39947da","status":"cancelled","checkedIn":false}
    ```
  - `GET /api/partner/tickets/tkt_9a7895561005` (`T6`) → HTTP `200`:
    ```json
    {"ticketId":"tkt_9a7895561005","code":"RGFKY43P","eventId":"evt_f39947da","status":"refunded","checkedIn":false}
    ```
  - `GET /api/partner/tickets/tkt_3529b53b645a` (`T7`) → HTTP `200`:
    ```json
    {"ticketId":"tkt_3529b53b645a","code":"WW3836LM","eventId":"evt_f39947da","status":"refunded","checkedIn":false}
    ```
  - `GET /api/organizer/events/evt_f39947da/dashboard` após 46,01s → HTTP `200`:
    ```json
    {"confirmed":0,"pending":0,"checkins":0,"availableSeats":0,"revenueCents":0,"refunded":2}
    ```
  - Comprova que a atualização condicional do worker do gateway não sobrescreveu `cancelled` nem `refunded`.

---

### `C04` — Check-in em evento cancelado (`R10` + `R11`, API e UI)

- **Status:** **PASS**
- **Ações executadas:**
  1. Chamada à API `POST /api/organizer/events/evt_f39947da/checkin` como Organizador A com `{"code":"RGFKY43P"}` (`C6`, ingresso estornado de `E3`).
  2. Inspeção da seção de check-in renderizada em `/organizer/events/evt_f39947da` no Chrome Headless.
- **Evidência literal (API):**
  - HTTP `200`:
    ```json
    {"allowed":false,"reason":"event_cancelled","message":"Evento cancelado"}
    ```
  - Precedência `R10` respeitada: retornou literalmente `Evento cancelado`, e não `Entrada liberada` nem `Ingresso não confirmado`.
- **Evidência literal (UI `/organizer/events/evt_f39947da`):**
  ```text
  Check-in de ingressos

  Evento cancelado

  Código do ingresso
  Validar check-in
  ```

---

### `C05` — Painel de métricas de evento cancelado (API e UI)

- **Status:** **PASS**
- **Ações executadas:**
  1. Consulta a `GET /api/organizer/events/evt_f39947da/dashboard` como Organizador A.
  2. Recarregamento e leitura do DOM renderizado da seção `Painel do evento` em `/organizer/events/evt_f39947da` no Chrome Headless.
- **Evidência literal (API):**
  - HTTP `200`:
    ```json
    {"confirmed":0,"pending":0,"checkins":0,"availableSeats":0,"revenueCents":0,"refunded":2}
    ```
- **Evidência literal (UI `/organizer/events/evt_f39947da`):**
  ```text
  Painel do evento
  Atualizar painel
  Confirmados
  0
  Pendentes
  0
  Check-ins
  0
  Vagas disponíveis
  0
  Receita
  R$ 0,00
  Estornados
  2
  ```
  - Todos os 6 indicadores batem exatamente com o contrato (`Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` / `revenueCents: 0`, `Estornados: 2`, correspondendo a `T6` + `T7`).

---

### `C06` — Controle de acesso e isolamento ao cancelar evento de outro organizador (`R13`)

- **Status:** **PASS**
- **Ações executadas:**
  1. Como Organizador A, criado e publicado o evento `E_PUB` (`evt_3e34bf5f`, `Evento E_PUB Eval F07`).
  2. Tentativa de `POST /api/organizer/events/evt_3e34bf5f/cancel` com:
     - Sessão de Organizador B (`org-b@catraca.local`)
     - Sessão de Participante (`participante@catraca.local`)
     - Visitante deslogado (sem cookie)
  3. Verificação posterior do estado de `E_PUB` via `GET /api/organizer/events/evt_3e34bf5f` (Organizador A) e `GET /api/events`.
- **Evidências literais:**
  - **Organizador B:** HTTP `404` `{"error":"event_not_found"}`
  - **Participante:** HTTP `403` `{"error":"forbidden"}`
  - **Visitante:** HTTP `401` `{"error":"unauthorized"}`
  - **Estado de `E_PUB` após tentativas:** `status: "published"` e presente em `GET /api/events` (`storefrontHasEPub: true`).

---

### `C07` — Execução integral dos gates automatizados (`./scripts/gates.sh`)

- **Status:** **PASS**
- **Comando executado:**
  `wsl bash -lc "cd '/mnt/c/Users/leo_m/Desktop/mba/desafios/Catraca do brief ao produto em modo agente' && ./scripts/gates.sh"`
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

   ✓ tests/f04-partner-api.test.ts (4 tests) 2502ms
   ✓ tests/f06-dashboard.test.ts (4 tests) 1985ms
   ✓ tests/f05-checkin.test.ts (3 tests) 1664ms
   ✓ tests/f07-cancellation.test.ts (2 tests) 1494ms
   ✓ tests/f03-purchases.test.ts (3 tests) 1876ms
   ✓ tests/f02-events.test.ts (2 tests) 988ms
   ✓ tests/f01-auth.test.ts (4 tests) 1405ms
   ✓ tests/health.test.ts (2 tests) 801ms

   Test Files  8 passed (8)
        Tests  24 passed (24)
     Start at  18:53:28
     Duration  20.07s (transform 576ms, setup 0ms, collect 3.60s, tests 12.72s, environment 5ms, prepare 1.35s)

  [catraca] All gates passed!
  ```

---

## 3. Mapeamento PRD → Contrato → Status

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F07-AC01` | `R11`, `R13` | `C01`, `C06`, `C07` | **PASS** |
| `F07-AC02` | `R02`, `R11` | `C01`, `C02`, `C07` | **PASS** |
| `F07-AC03` | `R05`, `R11` | `C01`, `C05`, `C07` | **PASS** |
| `F07-AC04` | `R11` | `C03`, `C07` | **PASS** |
| `F07-AC05` | `R10`, `R11` | `C04`, `C07` | **PASS** |
| `CF-13` | `F02 → F07` (`R02`, `R04`, `R11`, `R13`) | `C01`, `C02`, `C06`, `C07` | **PASS** |
| `CF-14` | `F03 → F07` (`R05`, `R08`, `R09`, `R11`) | `C01`, `C03`, `C05`, `C07` | **PASS** |
| `CF-15` | `F04 → F07` (`R02`, `R11`) | `C01`, `C02`, `C03`, `C07` | **PASS** |
| `CF-16` | `F05 → F07` (`R10`, `R11`) | `C04`, `C07` | **PASS** |
| `CF-17` | `F06 → F07` (`R05`, `R11`, `R12`) | `C05`, `C07` | **PASS** |

---

## 4. Conclusão

Todos os 7 itens verificáveis (`C01`–`C07`) do contrato da feature **F07 (Cancelamento Irreversível de Evento)** foram exercitados de ponta a ponta contra o ambiente real em execução (API, PostgreSQL 16, gateway simulado nos tempos padrão de 2–5s e 30–40s e interface web renderizada no Chrome Headless) e validados pela suíte completa (`./scripts/gates.sh`), obtendo **100% de aprovação (7/7 PASS)** e cobertura integral de `F07-AC01` a `F07-AC05` e `CF-13` a `CF-17`.

**Veredito Final:** **APROVADO**.
