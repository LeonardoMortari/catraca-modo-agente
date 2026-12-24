# Relatório de Avaliação Independente — F03: Motor de Compras, Concorrência, Gateway Simulado e Meus Ingressos

- **Data/Hora (ISO-8601):** `2026-12-24T15:04:04Z`
- **Commit avaliado:** `d1d447925b8e2e3401e08feb76dd6b6db20f2d01`
- **Branch avaliada:** `feat/f03-purchases-gateway`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Veredito Geral:** **`APROVADO`** (8/8 itens do contrato com status `PASS`)

---

## 1. Resumo dos Itens Verificados

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Compra em evento `E_DRAFT` (rascunho) recusada com `404 {"error":"event_not_available"}`; 0 ingressos criados no banco | `PASS` |
| **`C02`** | Cadastro de participante novo via UI (`/register`), publicação de `E1` (lotação 2, R$ 100,00) e compra na vitrine (`...0001`): `202 pending` imediato, `pendente` → `confirmado` em ≤5s em "Meus ingressos" com código único, vagas cai para `1` | `PASS` |
| **`C03`** | Compra com cartão inválido (`"123"`) rejeitada com `422 {"error":"invalid_request"}` antes de criar ingresso; vagas mantidas em `1` | `PASS` |
| **`C04`** | Compra da última vaga de `E1` com cartão lento recusado (`...0004`, 30–40s): nasce `pending`, vagas cai para `0`, vitrine exibe literalmente `Ingressos esgotados`, nova compra retorna `409 {"error":"sold_out"}` | `PASS` |
| **`C05`** | Após 45s da compra com `...0004`, ingresso muda para `recusado` (`declined`) em "Meus ingressos" e `E1` volta a ter `1` vaga disponível na vitrine (nova compra aceita e confirmada) | `PASS` |
| **`C06`** | Trava de redução de lotação (`R03`): com 2 vagas ocupadas em `E1`, redução para `1` rejeitada (`409 capacity_below_occupied`); aumento para `3` e preço `R$ 150,00` (`15000`) aceitos (`200`); snapshot `price_paid_cents` preservado (`10000` antigos vs. `15000` novo) | `PASS` |
| **`C07`** | Concorrência real (`seq 30 \| xargs -P 30`) em dois eventos novos de lotação 5 (`E_CONC` e `E_CONC2`): exatamente `5` respostas `202` e `25` respostas `409` (`sold_out`) e exatamente `5` registros no PostgreSQL em ambas as rodadas | `PASS` |
| **`C08`** | Execução completa de `./scripts/gates.sh` (`typecheck`, `lint` e suíte `F01` + `F02` + `F03`, incluindo teste de concorrência) com exit code `0` | `PASS` |

---

## 2. Evidências Detalhadas por Item

### `C01` — Recusa de compra em evento `E_DRAFT` (`PASS`)

**Critério esperado:** Como Organizador A, criar evento `E_DRAFT` (sem publicar) e, como Participante, tentar comprá-lo via `POST /api/events/:id/purchases`. Compra recusada (`404 event_not_available`); nenhum ingresso criado.

**Evidência via API (`http://localhost:3000`):**

1. Criação de `E_DRAFT` como Organizador A (`POST /api/organizer/events`):
```text
HTTP 201
{"event":{"id":"evt_4e079906","organizerId":"usr_org_a","name":"Evento Draft Eval F03 464933","startsAt":"2027-01-23T15:01:05.450Z","location":"Sala Rascunho","capacity":5,"priceCents":5000,"status":"draft","createdAt":"2026-12-24T15:01:05.478Z","updatedAt":"2026-12-24T15:01:05.478Z"}}
```

2. Tentativa de compra como Participante (`POST /api/events/evt_4e079906/purchases` com `{"cardNumber":"4000000000000001"}`):
```text
HTTP 404
{"error":"event_not_available"}
```

3. Confirmação direta no PostgreSQL (`docker compose exec -T db psql -U catraca -d catraca`):
```text
SELECT COUNT(*) AS draft_tickets FROM tickets WHERE event_id = 'evt_4e079906';
 draft_tickets 
---------------
             0
(1 row)
```

---

### `C02` — Cadastro pela UI, compra na vitrine (`0001`), transição `pendente` → `confirmado` e redução de vagas (`PASS`)

**Critério esperado:** Criar conta nova de participante pela UI (`/register`), publicar evento `E1` (lotação 2, R$ 100,00) e comprar `E1` na vitrine com cartão `4000000000000001`. Resposta imediata `202` (`pending`); em "Meus ingressos" aparece `pendente` com evento e código único; em até 5s (recarregando) muda para `confirmado`; vagas disponíveis cai para `1`.

**Evidência via UI (Chrome headless em `http://localhost:3000`) + API:**

1. Cadastro via formulário `/register` (`Participante Eval 464933`, `eval-f03-464933@catraca.local`) redirecionando autenticado para `/`:
```json
{
  "url": "http://localhost:3000/",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Eval 464933 (Participante)\nSair\nVitrine de Eventos\nShow Indie Eval F02 Editado 788450\n\nQuando: 26/01/2027, 11:49\n\nLocal: Bar Catraca Palco Principal\n\nPreço: R$ 150,00 | Vagas disponíveis: 3\n\nComprar ingresso"
}
```

2. Criação e publicação de `E1` (`evt_7eb1c8a7`, lotação `2`, `priceCents: 10000`, `POST /api/organizer/events/evt_7eb1c8a7/publish` → `HTTP 200`), exibido na vitrine com `Preço: R$ 100,00 | Vagas disponíveis: 2`.

3. Compra de `E1` diretamente pelo formulário da vitrine (`/`) com `4000000000000001` (requisição capturada na página):
```text
POST /api/events/evt_7eb1c8a7/purchases -> HTTP 202
{"ticketId":"tkt_2c058793f380","code":"CWB64CNZ","status":"pending"}
```
Texto do card na vitrine logo após a compra:
```text
Show E1 Eval F03 464933

Quando: 23/01/2027, 12:01

Local: Bar Catraca F03

Preço: R$ 100,00 | Vagas disponíveis: 1

Comprar ingresso

Compra criada (pendente). Código do ingresso: CWB64CNZ Ver em Meus ingressos
```

4. Tela `/my-tickets` imediatamente após a compra (`pendente`):
```json
{
  "url": "http://localhost:3000/my-tickets",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Eval 464933 (Participante)\nSair\nMeus ingressos\nAtualizar\nShow E1 Eval F03 464933\npendente\n\nCódigo: CWB64CNZ\n\n23/01/2027, 12:01 — Bar Catraca F03 | Valor pago: R$ 100,00"
}
```

5. Recarregamento de `/my-tickets` após janela do gateway rápido (6s) → status `confirmado`:
```json
{
  "url": "http://localhost:3000/my-tickets",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Eval 464933 (Participante)\nSair\nMeus ingressos\nAtualizar\nShow E1 Eval F03 464933\nconfirmado\n\nCódigo: CWB64CNZ\n\n23/01/2027, 12:01 — Bar Catraca F03 | Valor pago: R$ 100,00"
}
```
```text
GET /api/my-tickets -> HTTP 200
{"tickets":[{"ticketId":"tkt_2c058793f380","eventId":"evt_7eb1c8a7","eventName":"Show E1 Eval F03 464933","eventStartsAt":"2027-01-23T15:01:05.450Z","eventLocation":"Bar Catraca F03","code":"CWB64CNZ","status":"confirmed","pricePaidCents":10000,"checkedIn":false,"createdAt":"2026-12-24T15:01:09.697Z"}]}

GET /api/events (item evt_7eb1c8a7) -> availableSeats: 1
```
Isolamento de ingressos por participante (`CF-03`): consulta de `GET /api/my-tickets` logado como `participante@catraca.local` confirmou `seedSeesNewTicket: false`.

---

### `C03` — Rejeição de cartão inválido (`"123"`) (`PASS`)

**Critério esperado:** Tentar comprar com cartão inválido (`"123"`). Rejeitado (`422 invalid_request`) antes de criar ingresso; vagas não mudam.

**Evidência via API:**
```text
POST /api/events/evt_7eb1c8a7/purchases {"cardNumber":"123"} -> HTTP 422
{"error":"invalid_request"}

GET /api/events (item evt_7eb1c8a7) -> {"id":"evt_7eb1c8a7","capacity":2,"priceCents":10000,"availableSeats":1}
GET /api/my-tickets (participante novo) -> ticketCount: 1 (nenhum ingresso novo criado)
```

---

### `C04` — Compra da última vaga com `0004` (30–40s), vitrine `Ingressos esgotados` e recusa `409 sold_out` (`PASS`)

**Critério esperado:** Comprar a última vaga de `E1` com cartão `4000000000000004` (lento recusado, 30–40s). Antes de 30s, consultar vitrine e tentar nova compra com `...0001`. Compra nasce `pending` e vagas disponíveis cai para `0`; vitrine exibe literalmente `Ingressos esgotados` e nova compra é recusada (`409 sold_out`).

**Evidência via UI (vitrine `/`) + API (medido a `872ms` da compra, bem antes de 30s):**

1. Compra na vitrine com `4000000000000004` às `2026-12-24T15:01:19.255Z`:
```text
POST /api/events/evt_7eb1c8a7/purchases -> HTTP 202
{"ticketId":"tkt_c917a14d4a53","code":"AVQ6J76K","status":"pending"}
```

2. Vitrine (`/`) recarregada na UI enquanto `0004` está `pending`:
```json
{
  "url": "http://localhost:3000/",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Eval 464933 (Participante)\nSair\nVitrine de Eventos\nShow E1 Eval F03 464933\n\nQuando: 23/01/2027, 12:01\n\nLocal: Bar Catraca F03\n\nPreço: R$ 100,00 | Vagas disponíveis: 0\n\nIngressos esgotados\n\nShow Indie Eval F02 Editado 788450\n\nQuando: 26/01/2027, 11:49\n\nLocal: Bar Catraca Palco Principal\n\nPreço: R$ 150,00 | Vagas disponíveis: 3\n\nComprar ingresso"
}
```
Verificação literal: `storefrontContainsIngressosEsgotados: true`; `GET /api/events` retornou `availableSeats: 0`.

3. Nova tentativa de compra com `4000000000000001` antes de 30s:
```text
POST /api/events/evt_7eb1c8a7/purchases -> HTTP 409
{"error":"sold_out"}
```

4. Tela `/my-tickets` enquanto `0004` aguarda o gateway:
```text
Show E1 Eval F03 464933
pendente
Código: AVQ6J76K
```

---

### `C05` — Recusa após 45s (`0004`) e liberação da vaga (`PASS`)

**Critério esperado:** Passados 45 segundos do item `C04`, consultar "Meus ingressos" e a vitrine. Ingresso do cartão `0004` muda para `recusado` (`declined`) e `E1` volta a ter `1` vaga disponível (permitindo nova compra).

**Evidência após `45510ms` (`45.51s`) da compra `C04`:**

1. UI `/my-tickets` recarregada:
```json
{
  "url": "http://localhost:3000/my-tickets",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Eval 464933 (Participante)\nSair\nMeus ingressos\nAtualizar\nShow E1 Eval F03 464933\nrecusado\n\nCódigo: AVQ6J76K\n\n23/01/2027, 12:01 — Bar Catraca F03 | Valor pago: R$ 100,00\n\nShow E1 Eval F03 464933\nconfirmado\n\nCódigo: CWB64CNZ\n\n23/01/2027, 12:01 — Bar Catraca F03 | Valor pago: R$ 100,00"
}
```
API `GET /api/my-tickets`: ingresso `tkt_c917a14d4a53` (`AVQ6J76K`) com `"status":"declined"`.

2. Vitrine (`/`) recarregada na UI e `GET /api/events`:
```text
Show E1 Eval F03 464933
Quando: 23/01/2027, 12:01
Local: Bar Catraca F03
Preço: R$ 100,00 | Vagas disponíveis: 1
Comprar ingresso
```
`GET /api/events` (item `evt_7eb1c8a7`): `"availableSeats": 1`.

3. Nova compra na vaga liberada (`POST /api/events/evt_7eb1c8a7/purchases` com `4000000000000001`):
```text
HTTP 202
{"ticketId":"tkt_0ac37304897b","code":"3LJ53XKC","status":"pending"}
```
Após 6s: status mudou para `confirmed` e `availableSeats` caiu para `0` (2 vagas ocupadas em `E1`).

---

### `C06` — Trava de redução de lotação (`R03`) e snapshot de preço (`10000` vs. `15000`) (`PASS`)

**Critério esperado:** Como Organizador A, com 2 vagas ocupadas em `E1`, tentar reduzir lotação para `1`; depois alterar preço para `R$ 150,00` e lotação para `3` e efetuar nova compra. Redução para `1` é rejeitada (`409`); aumento para `3` e preço `R$ 150,00` são aceitos; ingressos antigos mantêm `price_paid_cents = 10000` e o novo grava `15000`.

**Evidência via API:**

1. Tentativa de redução de lotação para `1` com 2 vagas ocupadas (`PUT /api/organizer/events/evt_7eb1c8a7`):
```text
HTTP 409
{"error":"capacity_below_occupied"}
```

2. Alteração para lotação `3` e preço `R$ 150,00` (`priceCents: 15000`):
```text
HTTP 200
{"event":{"id":"evt_7eb1c8a7","organizerId":"usr_org_a","name":"Show E1 Eval F03 464933","startsAt":"2027-01-23T15:01:05.450Z","location":"Bar Catraca F03","capacity":3,"priceCents":15000,"status":"published","createdAt":"2026-12-24T15:01:08.633Z","updatedAt":"2026-12-24T15:02:12.487Z"}}
```

3. Nova compra após reajuste (`POST /api/events/evt_7eb1c8a7/purchases` com `4000000000000001`):
```text
HTTP 202
{"ticketId":"tkt_3f522a0b2ad9","code":"PJR5GEFS","status":"pending"}
```

4. Confirmação direta no PostgreSQL (`SELECT id, code, status, price_paid_cents FROM tickets WHERE event_id = 'evt_7eb1c8a7' ORDER BY created_at ASC`):
```text
        id        |   code   |  status   | price_paid_cents 
------------------+----------+-----------+------------------
 tkt_2c058793f380 | CWB64CNZ | confirmed |            10000
 tkt_c917a14d4a53 | AVQ6J76K | declined  |            10000
 tkt_0ac37304897b | 3LJ53XKC | confirmed |            10000
 tkt_3f522a0b2ad9 | PJR5GEFS | confirmed |            15000
(4 rows)
```
Todos os ingressos anteriores preservaram `price_paid_cents = 10000` e o ingresso comprado após o reajuste gravou `price_paid_cents = 15000`.

---

### `C07` — Concorrência real (`seq 30 | xargs -P 30`) em 2 rodadas independentes (`PASS`)

**Critério esperado:** Criar e publicar evento `E_CONC` (lotação 5) e disparar 30 compras simultâneas (`seq 30 | xargs -P 30 ...`) contra `POST /api/events/:id/purchases`. Repetir em segundo evento novo `E_CONC2`. Em ambas as rodadas: exatamente `5` respostas `202` e `25` respostas `409`; contagem de ingressos no banco é exatamente `5`.

**Evidência da execução real via WSL (`seq 30 | xargs -P 30` contra `http://localhost:3000` + contagem no PostgreSQL):**

```text
--- Round: E_CONC ---
Created E_CONC -> evt_3d9d5a82
Published evt_3d9d5a82
HTTP status distribution:
      5 202
     25 409
Sample 202 response:
202 {"ticketId":"tkt_929c29e67d7d","code":"5KYGJKS4","status":"pending"}
202 {"ticketId":"tkt_5765712328ae","code":"TZTS72QQ","status":"pending"}
Sample 409 response:
409 {"error":"sold_out"}
409 {"error":"sold_out"}
DB tickets count for evt_3d9d5a82: 5

--- Round: E_CONC2 ---
Created E_CONC2 -> evt_7c4d9187
Published evt_7c4d9187
HTTP status distribution:
      5 202
     25 409
Sample 202 response:
202 {"ticketId":"tkt_68161a0972ed","code":"U7Y2BH5V","status":"pending"}
202 {"ticketId":"tkt_1e285174cb3f","code":"QNWXRACG","status":"pending"}
Sample 409 response:
409 {"error":"sold_out"}
409 {"error":"sold_out"}
DB tickets count for evt_7c4d9187: 5
```

---

### `C08` — Execução dos gates automatizados (`PASS`)

**Critério esperado:** Executar `./scripts/gates.sh`. Exit code `0` com todos os testes (`F01` + `F02` + `F03`, incluindo teste de concorrência) passando.

**Evidência literal da execução (`./scripts/gates.sh` via WSL):**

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

 ✓ tests/f03-purchases.test.ts (3 tests) 2251ms
   ✓ F03: Purchases, concurrency lock, simulated gateway and My Tickets (R03, R05-R09) > handles full purchase lifecycle, seat hold/release on 0004, capacity lock and price snapshot (R03, R05, R06, R08, R09, CF-03, CF-05)  866ms
   ✓ F03: Purchases, concurrency lock, simulated gateway and My Tickets (R03, R05-R09) > guarantees exact capacity under 30 simultaneous purchases in 2 independent rounds (R07)  381ms
 ✓ tests/f02-events.test.ts (2 tests) 860ms
 ✓ tests/f01-auth.test.ts (4 tests) 1851ms
 ✓ tests/health.test.ts (2 tests) 1063ms

 Test Files  4 passed (4)
      Tests  11 passed (11)
   Start at  15:03:42
   Duration  11.77s (transform 563ms, setup 0ms, collect 2.84s, tests 6.02s, environment 4ms, prepare 1.09s)

[catraca] All gates passed!
Command exited with code 0.
```

---

## 3. Cobertura PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F03-AC01` | `R05` | `C02`, `C04`, `C05`, `C08` | `PASS` |
| `F03-AC02` | `R06` | `C02`, `C03`, `C08` | `PASS` |
| `F03-AC03` | `R07` | `C04`, `C08` | `PASS` |
| `F03-AC04` | `R07` | `C07`, `C08` | `PASS` |
| `F03-AC05` | `R05`, `R08` | `C02`, `C04`, `C05`, `C08` | `PASS` |
| `F03-AC06` | `R08` | `C04`, `C05`, `C08` | `PASS` |
| `F03-AC07` | `R03` | `C06`, `C08` | `PASS` |
| `F03-AC08` | `R03` | `C06`, `C08` | `PASS` |
| `F03-AC09` | `R09` | `C02`, `C05`, `C08` | `PASS` |
| `CF-03` | `F01 → F03` (`R06`, `R09`) | `C02`, `C08` | `PASS` |
| `CF-04` | `F02 → F03` (`R02`, `R06`) | `C01`, `C08` | `PASS` |
| `CF-05` | `F02 → F03` (`R03`, `R05`) | `C06`, `C08` | `PASS` |
