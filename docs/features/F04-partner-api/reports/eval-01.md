# Relatório de Avaliação Independente — F04: API de Parceiros (Contrato Fixo)

- **Data/Hora (ISO-8601):** `2026-12-24T12:21:04-03:00`
- **Commit Avaliado:** `2de9776817031e759810b9b3a345534e2e13312e`
- **Branch Avaliada:** `feat/f04-partner-api`
- **Worktree:** `c:\Users\leo_m\Desktop\mba\desafios\catraca-wt-f04`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Ambiente Exercitado:** Docker Compose via `./scripts/up.sh` em modo simulado padrão (`$WEB = $API = http://localhost:3000`; gateway `0001`/`0002`/outros: 2–5s, `0003`/`0004`: 30–40s)
- **Veredito Geral:** **`APROVADO`**

---

## Resumo dos Itens Verificáveis

| Item | Descrição Resumida | Status |
|---|---|---|
| **`C01`** | Autenticação `X-Api-Key` nas 3 rotas (sem chave e com chave inválida → 6 chamadas `401 unauthorized`) | **PASS** |
| **`C02`** | Ciclo rascunho → publicado em `GET /api/partner/events` e `POST /api/partner/events/{eventId}/purchases` | **PASS** |
| **`C03`** | Ordem estrita de validação (`422 invalid_request` antes de `404 event_not_available`) e `404 ticket_not_found` | **PASS** |
| **`C04`** | Integração vitrine + API (`CF-08`), esgotamento (`409 sold_out` + vitrine `Ingressos esgotados`) e liberação após recusa `0004` (45s) | **PASS** |
| **`C05`** | Concorrência em 2 rodadas independentes (`E4` e `E5`, lotação 5, 30 compras simultâneas via `seq 30 \| xargs -P 30`) | **PASS** |
| **`C06`** | Execução de `./scripts/gates.sh` (`typecheck`, `lint` e suíte automatizada no banco isolado `catraca_test`) | **PASS** |

---

## Evidências Detalhadas por Item

### `C01` — Autenticação `X-Api-Key` (`PASS`)

**O que foi exercitado:** 6 chamadas reais contra `http://localhost:3000` cobrindo as 3 rotas de `/api/partner/*` sem cabeçalho `X-Api-Key` e com `X-Api-Key: chave-errada`.

**Comandos e saídas literais:**

```bash
# 1. GET /api/partner/events (sem X-Api-Key)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/partner/events
# {"error":"unauthorized"}
# HTTP_STATUS:401

# 2. POST /api/partner/events/evt_x/purchases (sem X-Api-Key)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/partner/events/evt_x/purchases \
  -H "Content-Type: application/json" \
  -d '{"buyerEmail":"a@b.com","cardNumber":"4111111111110001"}'
# {"error":"unauthorized"}
# HTTP_STATUS:401

# 3. GET /api/partner/tickets/tkt_x (sem X-Api-Key)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" http://localhost:3000/api/partner/tickets/tkt_x
# {"error":"unauthorized"}
# HTTP_STATUS:401

# 4. GET /api/partner/events (X-Api-Key: chave-errada)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" -H "X-Api-Key: chave-errada" http://localhost:3000/api/partner/events
# {"error":"unauthorized"}
# HTTP_STATUS:401

# 5. POST /api/partner/events/evt_x/purchases (X-Api-Key: chave-errada)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" -X POST http://localhost:3000/api/partner/events/evt_x/purchases \
  -H "X-Api-Key: chave-errada" \
  -H "Content-Type: application/json" \
  -d '{"buyerEmail":"a@b.com","cardNumber":"4111111111110001"}'
# {"error":"unauthorized"}
# HTTP_STATUS:401

# 6. GET /api/partner/tickets/tkt_x (X-Api-Key: chave-errada)
curl -s -w "\nHTTP_STATUS:%{http_code}\n" -H "X-Api-Key: chave-errada" http://localhost:3000/api/partner/tickets/tkt_x
# {"error":"unauthorized"}
# HTTP_STATUS:401
```

**Conclusão:** Todas as 6 chamadas retornaram exatamente `401` com `{"error":"unauthorized"}`.

---

### `C02` — Evento em Rascunho vs. Publicado (`PASS`)

**O que foi exercitado:** Login como Organizador A (`org-a@catraca.local`), criação do evento `E1` (lotação `2`, `priceCents: 10000`, status `draft`), verificação da ausência na listagem e bloqueio de compra em rascunho, publicação de `E1` e verificação da listagem com os 5 campos exatos.

**Comandos e saídas literais:**

```text
[C02-login] POST /api/auth/login (org-a@catraca.local)
{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}}
HTTP_STATUS:200

[C02-create] POST /api/organizer/events
{"event":{"id":"evt_068b8cd2","organizerId":"usr_org_a","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Catraca","capacity":2,"priceCents":10000,"status":"draft","createdAt":"2026-12-24T15:19:06.790Z","updatedAt":"2026-12-24T15:19:06.790Z"}}

[C02-draft-list] GET /api/partner/events (X-Api-Key: catraca-partner-key-2026)
[]
HTTP_STATUS:200
IS_ARRAY: true E1_IN_DRAFT_LIST: false

[C02-draft-purchase] POST /api/partner/events/evt_068b8cd2/purchases
{"error":"event_not_available"}
HTTP_STATUS:404

[C02-publish] POST /api/organizer/events/evt_068b8cd2/publish
{"event":{"id":"evt_068b8cd2","organizerId":"usr_org_a","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Catraca","capacity":2,"priceCents":10000,"status":"published","createdAt":"2026-12-24T15:19:06.790Z","updatedAt":"2026-12-24T15:19:07.062Z"}}
HTTP_STATUS:200

[C02-published-list] GET /api/partner/events (X-Api-Key: catraca-partner-key-2026)
[{"id":"evt_068b8cd2","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","priceCents":10000,"availableSeats":2}]
HTTP_STATUS:200
E1_KEYS: ["id","name","startsAt","priceCents","availableSeats"]
```

**Conclusão:** Em rascunho, `E1` ficou fora de `GET /api/partner/events` e retornou `404 {"error":"event_not_available"}` na compra. Após publicação, apareceu em `GET /api/partner/events` como array JSON com os 5 campos exatos `id`, `name`, `startsAt`, `priceCents: 10000` e `availableSeats: 2`.

---

### `C03` — Ordem Estrita de Validação e Ticket Inexistente (`PASS`)

**O que foi exercitado:** Envio de payloads inválidos (`cardNumber: "123"`, e-mail mal formado e campo `buyerEmail` ausente) para um evento inexistente (`evt_inexistente`), seguido de payload válido para `evt_inexistente`, e consulta de ticket inexistente (`tkt_inexistente`).

**Comandos e saídas literais:**

```text
[C03-1] POST /api/partner/events/evt_inexistente/purchases  body={"buyerEmail":"parceiro@example.com","cardNumber":"123"}
{"error":"invalid_request"}
HTTP_STATUS:422

[C03-2] POST /api/partner/events/evt_inexistente/purchases  body={"buyerEmail":"nao-e-email","cardNumber":"4111111111110001"}
{"error":"invalid_request"}
HTTP_STATUS:422

[C03-3] POST /api/partner/events/evt_inexistente/purchases  body={"cardNumber":"4111111111110001"}
{"error":"invalid_request"}
HTTP_STATUS:422

[C03-4] POST /api/partner/events/evt_inexistente/purchases  body={"buyerEmail":"parceiro@example.com","cardNumber":"4111111111110001"}
{"error":"event_not_available"}
HTTP_STATUS:404

[C03-5] GET /api/partner/tickets/tkt_inexistente
{"error":"ticket_not_found"}
HTTP_STATUS:404
```

**Conclusão:** A ordem estrita `422 {"error":"invalid_request"}` antes de `404 {"error":"event_not_available"}` foi rigorosamente cumprida, e `GET /api/partner/tickets/tkt_inexistente` retornou `404 {"error":"ticket_not_found"}`.

---

### `C04` — Integração Vitrine + API (`CF-08`), Esgotamento e Gateway `0004` em 45s (`PASS`)

**O que foi exercitado:**
1. Compra de `E1` (`evt_068b8cd2`) pela vitrine como participante (`participante@catraca.local`) com cartão `4111111111110001` (`T1`), espera de 6s e consulta em `GET /api/partner/tickets/$T1`.
2. Compra da 2ª vaga pela API de parceiros com cartão `4111111111110004` (`T2`), conferência de `availableSeats: 0`, 3ª tentativa de compra pela API (`409 sold_out`) e verificação da vitrine (`GET /api/events`, tentativa de compra na vitrine e HTML/JS servido em `/`).
3. Espera real de 45s para o gateway recusar `T2` (`0004`: 30–40s), seguida de nova consulta em `GET /api/partner/tickets/$T2` e `GET /api/partner/events`.

**Comandos e saídas literais:**

```text
[C04-login-part] POST /api/auth/login (participante@catraca.local)
{"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}}
HTTP_STATUS:200

[C04-buy-vitrine] POST /api/events/evt_068b8cd2/purchases  body={"cardNumber":"4111111111110001"}
{"ticketId":"tkt_0f2ac0df6de3","code":"7DXZ8DW4","status":"pending"}
HTTP_STATUS:202

# Apos 6s:
[C04-partner-get-T1] GET /api/partner/tickets/tkt_0f2ac0df6de3
{"ticketId":"tkt_0f2ac0df6de3","code":"7DXZ8DW4","eventId":"evt_068b8cd2","status":"confirmed","checkedIn":false}
HTTP_STATUS:200
T1_KEYS: ["ticketId","code","eventId","status","checkedIn"]
T1_CODE_MATCHES_STOREFRONT: true

[C04-buy-partner-T2] POST /api/partner/events/evt_068b8cd2/purchases  body={"buyerEmail":"parceiro2@example.com","cardNumber":"4111111111110004"}
{"ticketId":"tkt_d0d748e47226","code":"P7USTTHH","status":"pending"}
HTTP_STATUS:202
Timestamp compra T2: 2026-12-24T12:19:13-03:00

[C04-check-zero-partner] GET /api/partner/events (item E1)
{"id":"evt_068b8cd2","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","priceCents":10000,"availableSeats":0}

[C04-3rd-purchase-partner] POST /api/partner/events/evt_068b8cd2/purchases  body={"buyerEmail":"parceiro3@example.com","cardNumber":"4111111111110001"}
{"error":"sold_out"}
HTTP_STATUS:409

[C04-check-storefront]
GET /api/events (item E1):
{"id":"evt_068b8cd2","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","location":"Bar Catraca","capacity":2,"priceCents":10000,"availableSeats":0}

POST /api/events/evt_068b8cd2/purchases (participante):
{"error":"sold_out"}
HTTP_STATUS:409

GET / e bundle /assets/index-BJYcYjh8.js:
<!doctype html> <html lang="pt-BR"> ... <title>Catraca — Ingressos</title> ...
...{type:"error",text:"Ingressos esgotados"}...
...msg",children:y.jsx("strong",{children:"Ingressos esgotados"})}...

# Apos 45s (2026-12-24T12:19:59-03:00):
[C04-partner-get-T2-after45s] GET /api/partner/tickets/tkt_d0d748e47226
{"ticketId":"tkt_d0d748e47226","code":"P7USTTHH","eventId":"evt_068b8cd2","status":"declined","checkedIn":false}
HTTP_STATUS:200

[C04-partner-events-after45s] GET /api/partner/events (item E1)
{"id":"evt_068b8cd2","name":"Evento Eval F04 E1","startsAt":"2027-06-15T20:00:00.000Z","priceCents":10000,"availableSeats":1}
```

**Conclusão:** Ingresso da vitrine (`T1`) consultável na API de parceiros com exatamente os 5 campos esperados e mesmo código (`CF-08`); `T2` (`...0004`) ocupou imediatamente a última vaga (`202 pending`, `availableSeats: 0`), provocou `409 {"error":"sold_out"}` na 3ª tentativa e `Ingressos esgotados` na vitrine; após 45s, `T2` passou a `declined` e `E1` retornou para `availableSeats: 1`.

---

### `C05` — Concorrência Real em 2 Rodadas (`E4` e `E5`, 30 Compras Simultâneas) (`PASS`)

**O que foi exercitado:** Criação e publicação de dois eventos novos independentes com lotação `5` (`E4` e `E5`), disparando em cada rodada `seq 30 | xargs -P 30` contra `POST /api/partner/events/$EV/purchases` com cartão `4111111111110001`, aguardando 6s e conferindo todos os 5 ingressos e `availableSeats` final.

**Evidências literais — Rodada 1 (`E4 = evt_6ab63874`):**

```text
[E4] Contagem de status HTTP:
      5 202
     25 409
[E4] Contagem de status + erro (409):
     25 {"error":"sold_out"}
[E4] Respostas 202:
{"ticketId":"tkt_039b08cb4be6","code":"74PR4J9F","status":"pending"}
{"ticketId":"tkt_c7d93f91e269","code":"DLSKNT6P","status":"pending"}
{"ticketId":"tkt_7fdd33961c82","code":"9CS8F4AB","status":"pending"}
{"ticketId":"tkt_de2566a01144","code":"AQ9X5JXR","status":"pending"}
{"ticketId":"tkt_43854ba93a8f","code":"JE38ZHMH","status":"pending"}

[E4] Status dos 5 ingressos apos 6s:
{"ticketId":"tkt_039b08cb4be6","code":"74PR4J9F","eventId":"evt_6ab63874","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_c7d93f91e269","code":"DLSKNT6P","eventId":"evt_6ab63874","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_7fdd33961c82","code":"9CS8F4AB","eventId":"evt_6ab63874","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_de2566a01144","code":"AQ9X5JXR","eventId":"evt_6ab63874","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_43854ba93a8f","code":"JE38ZHMH","eventId":"evt_6ab63874","status":"confirmed","checkedIn":false}

[E4] Evento em GET /api/partner/events apos 6s:
{"id":"evt_6ab63874","name":"Evento Concorrencia E4","startsAt":"2027-07-01T20:00:00.000Z","priceCents":5000,"availableSeats":0}
```

**Evidências literais — Rodada 2 (`E5 = evt_281f6507`):**

```text
[E5] Contagem de status HTTP:
      5 202
     25 409
[E5] Contagem de status + erro (409):
     25 {"error":"sold_out"}
[E5] Respostas 202:
{"ticketId":"tkt_6035fc28c4b7","code":"Z42L6N8R","status":"pending"}
{"ticketId":"tkt_bdff7d9ad8d1","code":"BD5XGVHV","status":"pending"}
{"ticketId":"tkt_0d2c857f4a77","code":"TFLC8ZFT","status":"pending"}
{"ticketId":"tkt_4756db172b84","code":"Q7FWK8JR","status":"pending"}
{"ticketId":"tkt_c036fc5ceb71","code":"68KGR9AB","status":"pending"}

[E5] Status dos 5 ingressos apos 6s:
{"ticketId":"tkt_6035fc28c4b7","code":"Z42L6N8R","eventId":"evt_281f6507","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_bdff7d9ad8d1","code":"BD5XGVHV","eventId":"evt_281f6507","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_0d2c857f4a77","code":"TFLC8ZFT","eventId":"evt_281f6507","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_4756db172b84","code":"Q7FWK8JR","eventId":"evt_281f6507","status":"confirmed","checkedIn":false}
{"ticketId":"tkt_c036fc5ceb71","code":"68KGR9AB","eventId":"evt_281f6507","status":"confirmed","checkedIn":false}

[E5] Evento em GET /api/partner/events apos 6s:
{"id":"evt_281f6507","name":"Evento Concorrencia E5","startsAt":"2027-07-01T20:00:00.000Z","priceCents":5000,"availableSeats":0}
```

**Conclusão:** Em ambas as rodadas independentes (`E4` e `E5`), o lock transacional garantiu exatamente `5` respostas `202` e `25` respostas `409 {"error":"sold_out"}`; após 6s, todos os 5 ingressos foram confirmados (`confirmed`) e `availableSeats` permaneceu `0`.

---

### `C06` — Gates Automatizados (`./scripts/gates.sh`) (`PASS`)

**Comando executado:** `./scripts/gates.sh` em `/mnt/c/Users/leo_m/Desktop/mba/desafios/catraca-wt-f04`.

**Saída literal:**

```text
[catraca] Ensuring isolated test database (catraca_test)...
[catraca] Building app image for gates...
...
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

 ✓ tests/f04-partner-api.test.ts (4 tests) 2298ms
 ✓ tests/f03-purchases.test.ts (3 tests) 1798ms
 ✓ tests/f02-events.test.ts (2 tests) 792ms
 ✓ tests/f01-auth.test.ts (4 tests) 1169ms
 ✓ tests/health.test.ts (2 tests) 725ms

 Test Files  5 passed (5)
      Tests  15 passed (15)
   Duration  11.15s

[catraca] All gates passed!
GATES_EXIT_CODE=0
```

**Conclusão:** Exit code `0`, `typecheck` e `lint` limpos, e `15/15` testes passando em `5/5` arquivos de teste.

---

## Mapeamento PRD → Contrato → Status

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F04-AC01` | — | `C01`, `C06` | **PASS** |
| `F04-AC02` | `R02`, `R05` | `C02`, `C06` | **PASS** |
| `F04-AC03` | `R06` | `C02`, `C03`, `C04`, `C06` | **PASS** |
| `F04-AC04` | `R07` | `C05`, `C06` | **PASS** |
| `F04-AC05` | `R09` | `C03`, `C04`, `C06` | **PASS** |
| `CF-06` | `F02 → F04` (`R02`) | `C02`, `C06` | **PASS** |
| `CF-07` | `F03 → F04` (`R05`, `R06`, `R07`, `R08`) | `C04`, `C05`, `C06` | **PASS** |
| `CF-08` | `F03 → F04` (`R06`, `R09`) | `C04`, `C06` | **PASS** |
