# Relatório de Avaliação Independente — F05: Check-in de Ingressos

- **Data/Hora (ISO-8601):** `2026-12-24T15:31:00Z`
- **Commit avaliado:** `8f76b70fd9e65506d8140fac30cdc31e3601be9f`
- **Branch avaliada:** `feat/f05-checkin`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Veredito Geral:** **`APROVADO`** (6/6 itens do contrato com status `PASS`)

---

## 1. Resumo dos Itens Verificados

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Publicação de `E1` pelo Organizador A, compra de `C1` (`...0001` → `confirmed`) e `C2` (`...0002` → `declined`); submissão de `C1` no check-in em `/organizer/events/$E1` (API + UI Chrome headless) exibe literalmente `Entrada liberada` e grava `checked_in = true` mantendo `status = 'confirmed'` | `PASS` |
| **`C02`** | Nova submissão de `C1` (inclusive com espaços/minúsculas) no check-in de `E1` exibe literalmente `Ingresso já utilizado` na API e na UI | `PASS` |
| **`C03`** | Submissão de `C2` (`declined`) e de ingresso `pending` (`...0004` antes de 30s) no check-in de `E1` exibe literalmente `Ingresso não confirmado` para ambos, mantendo `checked_in = false` | `PASS` |
| **`C04`** | Submissão de `ZZZZZZZZ` (inexistente) e de `C3` (ingresso confirmado de `E2` criado/publicado pelo Organizador B) no check-in de `E1` exibe literalmente `Ingresso inválido para este evento` para ambos | `PASS` |
| **`C05`** | Chamadas a `POST /api/organizer/events/$E1/checkin` (com `C1` e também com ingresso confirmado não utilizado `C4`) retornam `404` para Organizador B, `403` para Participante e `401` para Visitante deslogado; nenhum check-in é efetuado (`C4` permanece `checked_in = false`) | `PASS` |
| **`C06`** | Execução de `./scripts/gates.sh` (`typecheck`, `lint` e `vitest run` incluindo `tests/f05-checkin.test.ts` com cobertura de precedência de `Evento cancelado` em `R10` e concorrência) conclui com exit code `0` e 14/14 testes passando | `PASS` |

---

## 2. Evidências Detalhadas por Item

### `C01` — Check-in de ingresso confirmado (`C1`) em `/organizer/events/$E1` (`PASS`)

**Critério esperado:** Como Organizador A, publicar `E1`, comprar ingresso confirmado (`C1`, cartão `...0001`) e ingresso recusado (`C2`, cartão `...0002`). Abrir `/organizer/events/$E1` e submeter `C1` no check-in. Página exibe literalmente `Entrada liberada`; ingresso passa a ter `checked_in = true` mantendo `status = 'confirmed'`.

**Evidência via API e PostgreSQL (`http://localhost:3000`):**

1. Saúde do ambiente e criação/publicação de `E1` (`evt_8f28bff9`) como Organizador A (`org-a@catraca.local`):
```text
GET /health -> HTTP 200 {"status":"ok","service":"catraca"}
POST /api/organizer/events -> HTTP 201
{"event":{"id":"evt_8f28bff9","organizerId":"usr_org_a","name":"Eval F05 Show E1","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Catraca SP","capacity":10,"priceCents":5000,"status":"draft","createdAt":"2026-12-24T15:28:58.655Z","updatedAt":"2026-12-24T15:28:58.655Z"}}
POST /api/organizer/events/evt_8f28bff9/publish -> HTTP 200 (status: "published")
```

2. Verificação da rota da página de gestão `/organizer/events/evt_8f28bff9` e do bundle JS servido:
```text
GET /organizer/events/evt_8f28bff9 -> HTTP 200 (SPA_HTML: true, JS_ASSET: /assets/index-CvbQBxrM.js, HAS_CHECKIN_UI: true)
```

3. Compras como Participante (`participante@catraca.local`) de `C1` (`4111111111110001`) e `C2` (`4111111111110002`) e transição pelo gateway simulado:
```text
POST /api/events/evt_8f28bff9/purchases (card ...0001) -> HTTP 202 {"ticketId":"tkt_01788d1b7281","code":"9JQ72A85","status":"pending"}
POST /api/events/evt_8f28bff9/purchases (card ...0002) -> HTTP 202 {"ticketId":"tkt_404cb87b3725","code":"BMD9EXFL","status":"pending"}
Gateway simulado concluído: C1=9JQ72A85 status=confirmed (4575ms), C2=BMD9EXFL status=declined
```

4. Submissão de `C1` (`9JQ72A85`) no check-in de `E1`:
```text
POST /api/organizer/events/evt_8f28bff9/checkin {"code":"9JQ72A85"} -> HTTP 200
{"allowed":true,"reason":"ok","message":"Entrada liberada"}
```

5. Consulta em `GET /api/my-tickets` e verificação direta no PostgreSQL (`docker compose exec -T db psql -U catraca -d catraca`):
```text
GET /api/my-tickets (item 9JQ72A85):
{"ticketId":"tkt_01788d1b7281","eventId":"evt_8f28bff9","eventName":"Eval F05 Show E1","eventStartsAt":"2027-06-15T20:00:00.000Z","eventLocation":"Bar Catraca SP","code":"9JQ72A85","status":"confirmed","pricePaidCents":5000,"checkedIn":true,"createdAt":"2026-12-24T15:28:58.715Z"}

PostgreSQL (SELECT code, event_id, status, checked_in, checked_in_at IS NOT NULL AS has_checked_in_at FROM tickets):
 9JQ72A85 | evt_8f28bff9 | confirmed | t          | t
```

**Evidência na UI real (Chrome headless via CDP em `/organizer/events/evt_928ec509`):**

```text
[UI SETUP] E_UI=evt_928ec509 C1_UI=FTGY5LM8 (confirmed) C2_UI=862FCLYD (declined)
[UI LOGIN STATUS] 200
[UI PAGE LOADED] {"url":"/organizer/events/evt_928ec509","h1":"Eval F05 UI Event","checkinHeading":"Check-in de ingressos","btn":"Validar check-in"}
[UI SUBMIT C1 (confirmed)] "Entrada liberada"
```

---

### `C02` — Tentativa duplicada de check-in com `C1` (`PASS`)

**Critério esperado:** Submeter `C1` novamente no check-in de `E1`. Página/API exibe literalmente `Ingresso já utilizado`.

**Evidência via API (`http://localhost:3000`):**

```text
POST /api/organizer/events/evt_8f28bff9/checkin {"code":"9JQ72A85"} -> HTTP 200
{"allowed":false,"reason":"already_used","message":"Ingresso já utilizado"}

POST /api/organizer/events/evt_8f28bff9/checkin {"code":"  9jq72a85  "} -> HTTP 200
{"allowed":false,"reason":"already_used","message":"Ingresso já utilizado"}
```

**Evidência na UI real (Chrome headless em `/organizer/events/evt_928ec509`, resubmissão de `FTGY5LM8`):**

```text
[UI SUBMIT C1 AGAIN] "Ingresso já utilizado"
```

---

### `C03` — Check-in de ingresso `declined` (`C2`) e ingresso `pending` (`...0004` antes de 30s) (`PASS`)

**Critério esperado:** Submeter `C2` (status `declined`) e um ingresso `pending` (cartão `...0004` antes de 30s) no check-in de `E1`. Ambos exibem literalmente `Ingresso não confirmado`.

**Evidência via API e PostgreSQL (`http://localhost:3000`):**

1. Submissão de `C2` (`BMD9EXFL`, status `declined`):
```text
POST /api/organizer/events/evt_8f28bff9/checkin {"code":"BMD9EXFL"} -> HTTP 200
{"allowed":false,"reason":"not_confirmed","message":"Ingresso não confirmado"}
```

2. Compra com cartão lento `4111111111110004` (`30–40s`) e submissão imediata no check-in (antes de 30s, ainda `pending`):
```text
POST /api/events/evt_8f28bff9/purchases (card ...0004) -> HTTP 202
{"ticketId":"tkt_27cca5677f63","code":"STNG6NLU","status":"pending"}

POST /api/organizer/events/evt_8f28bff9/checkin {"code":"STNG6NLU"} -> HTTP 200
{"allowed":false,"reason":"not_confirmed","message":"Ingresso não confirmado"}
```

3. Estado no PostgreSQL comprovando que nenhum deles foi marcado como utilizado:
```text
 STNG6NLU | evt_8f28bff9 | pending   | f          | f
 BMD9EXFL | evt_8f28bff9 | declined  | f          | f
```

**Evidência na UI real (Chrome headless em `/organizer/events/evt_928ec509`, submissão de `C2_UI=862FCLYD`):**

```text
[UI SUBMIT C2 (declined)] "Ingresso não confirmado"
```

---

### `C04` — Código inexistente (`ZZZZZZZZ`) e código `C3` de outro evento (`E2` do Organizador B) (`PASS`)

**Critério esperado:** Submeter código inexistente `ZZZZZZZZ` no check-in de `E1`; depois, como Organizador B, criar/publicar `E2`, gerar ingresso confirmado `C3` em `E2` e, como Organizador A, submeter `C3` no check-in de `E1`. Ambos exibem literalmente `Ingresso inválido para este evento`.

**Evidência via API e PostgreSQL (`http://localhost:3000`):**

1. Código inexistente `ZZZZZZZZ` no check-in de `E1`:
```text
POST /api/organizer/events/evt_8f28bff9/checkin {"code":"ZZZZZZZZ"} -> HTTP 200
{"allowed":false,"reason":"invalid_ticket","message":"Ingresso inválido para este evento"}
```

2. Criação e publicação de `E2` (`evt_f17794f0`) pelo Organizador B (`org-b@catraca.local`), compra de `C3` (`UT3GZ3P9`, cartão `...0001` → `confirmed` em `5093ms`) e tentativa de check-in de `C3` em `E1` pelo Organizador A:
```text
POST /api/organizer/events (Org B) -> HTTP 201 evt_f17794f0 (published)
Compra C3 em evt_f17794f0: C3=UT3GZ3P9 status=confirmed (5093ms)

POST /api/organizer/events/evt_8f28bff9/checkin (Org A) {"code":"UT3GZ3P9"} -> HTTP 200
{"allowed":false,"reason":"invalid_ticket","message":"Ingresso inválido para este evento"}
```

3. Estado no PostgreSQL comprovando que `C3` permaneceu sem check-in em `E2`:
```text
 UT3GZ3P9 | evt_f17794f0 | confirmed | f          | f
```

**Evidência na UI real (Chrome headless em `/organizer/events/evt_928ec509`, submissão de `ZZZZZZZZ`):**

```text
[UI SUBMIT ZZZZZZZZ] "Ingresso inválido para este evento"
```

---

### `C05` — Bloqueio de acesso para Organizador B, Participante e Visitante deslogado (`PASS`)

**Critério esperado:** Como Organizador B, como Participante e como Visitante deslogado, tentar chamar `POST /api/organizer/events/$E1/checkin` com código `C1`. Organizador B recebe `404`, Participante recebe `403`, Visitante recebe `401`; nenhum check-in é efetuado.

**Evidência via API e PostgreSQL (`http://localhost:3000`):**

1. Chamadas com `C1` (`9JQ72A85`) conforme o contrato:
```text
Organizador B -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"9JQ72A85"} -> HTTP 404 {"error":"event_not_found"}
Participante  -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"9JQ72A85"} -> HTTP 403 {"error":"forbidden"}
Visitante     -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"9JQ72A85"} -> HTTP 401 {"error":"unauthorized"}
```

2. Validação adicional com ingresso confirmado e ainda não utilizado `C4` (`DXV7WFCG`) de `E1` para comprovar que nenhum check-in é efetuado:
```text
Organizador B -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"DXV7WFCG"} -> HTTP 404 {"error":"event_not_found"}
Participante  -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"DXV7WFCG"} -> HTTP 403 {"error":"forbidden"}
Visitante     -> POST /api/organizer/events/evt_8f28bff9/checkin {"code":"DXV7WFCG"} -> HTTP 401 {"error":"unauthorized"}

PostgreSQL (SELECT code, event_id, status, checked_in, checked_in_at IS NOT NULL AS has_checked_in_at FROM tickets):
 DXV7WFCG | evt_8f28bff9 | confirmed | f          | f
```

---

### `C06` — Execução dos gates automatizados (`PASS`)

**Critério esperado:** Executar `./scripts/gates.sh` (que também cobre a precedência de evento cancelado `Evento cancelado` no teste unitário/integração de `R10`). Exit code `0` com todos os testes passando.

**Evidência literal da execução (`./scripts/gates.sh` em `/mnt/c/Users/leo_m/Desktop/mba/desafios/catraca-wt-f05` via WSL):**

```text
[catraca] Ensuring isolated test database (catraca_test)...
[catraca] Building app image for gates...
[catraca] Running typecheck, lint, and automated tests...

> catraca@1.0.0 gates:internal
> npm run typecheck && npm run lint && npm test

> catraca@1.0.0 typecheck
> tsc -p tsconfig.json --noEmit && tsc -p web/tsconfig.json --noEmit

> catraca@1.0.0 lint
> eslint src web/src tests

> catraca@1.0.0 test
> vitest run

 RUN  v3.2.7 /app

 ✓ tests/f05-checkin.test.ts (3 tests) 1749ms
   ✓ F05: Ticket check-in precedence, concurrency and tenant isolation (R04, R09, R10, R13) > enforces all 5 literal R10 check-in messages in exact precedence order (CF-10)  500ms
 ✓ tests/f03-purchases.test.ts (3 tests) 1860ms
   ✓ F03: Purchases, concurrency lock, simulated gateway and My Tickets (R03, R05-R09) > handles full purchase lifecycle, seat hold/release on 0004, capacity lock and price snapshot (R03, R05, R06, R08, R09, CF-03, CF-05)  735ms
   ✓ F03: Purchases, concurrency lock, simulated gateway and My Tickets (R03, R05-R09) > guarantees exact capacity under 30 simultaneous purchases in 2 independent rounds (R07)  447ms
 ✓ tests/f02-events.test.ts (2 tests) 795ms
 ✓ tests/f01-auth.test.ts (4 tests) 1199ms
   ✓ F01: Auth, accounts and access control (R13) > logs in all seed accounts after re-running idempotent seed (F01-AC02)  374ms
 ✓ tests/health.test.ts (2 tests) 693ms

 Test Files  5 passed (5)
      Tests  14 passed (14)
   Start at  15:29:28
   Duration  10.53s (transform 391ms, setup 0ms, collect 2.01s, tests 6.30s, environment 2ms, prepare 814ms)

[catraca] All gates passed!
Command exited with code 0.
```

Confirmado ainda que `tests/f05-checkin.test.ts` valida explicitamente a precedência de `Evento cancelado` sobre `Ingresso não confirmado` (ingresso `refunded` em evento cancelado) e sobre `Ingresso já utilizado` (ingresso já utilizado em evento cancelado), mantendo `Ingresso inválido para este evento` na posição 1 de `R10`, além de check-in concorrente (10 requisições simultâneas → 1 `Entrada liberada` e 9 `Ingresso já utilizado`).

---

## 3. Cobertura PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F05-AC01` | `R04` | `C01`, `C06` | `PASS` |
| `F05-AC02` | `R09`, `R10` | `C01`, `C02`, `C03`, `C04`, `C06` | `PASS` |
| `F05-AC03` | `R10` | `C01`, `C02`, `C06` | `PASS` |
| `F05-AC04` | `R13` | `C05`, `C06` | `PASS` |
| `CF-09` | `F02 → F05` (`R04`, `R13`) | `C01`, `C05`, `C06` | `PASS` |
| `CF-10` | `F03 → F05` (`R08`, `R09`, `R10`) | `C01`, `C02`, `C03`, `C04`, `C06` | `PASS` |
