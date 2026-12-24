# Relatório de Avaliação Independente — F02: Gestão de Eventos e Vitrine Pública

- **Data/Hora (ISO-8601):** `2026-12-24T14:52:25Z`
- **Commit avaliado:** `ceaca594804079ffe312a625146b7adf16c30664`
- **Branch avaliada:** `feat/f02-events-storefront`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Veredito Geral:** **`APROVADO`** (8/8 itens do contrato com status `PASS`)

---

## 1. Resumo dos Itens Verificados

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Criação do evento `E1` como Organizador A (`201`, status inicial `draft`, presente na lista de A — API + UI) | `PASS` |
| **`C02`** | Rejeição de criação (data passada, lotação `0`/decimal, preço `0`/negativo) e edição com data passada (`422`) sem persistência | `PASS` |
| **`C03`** | Evento `E1` em `draft` ausente em `GET /api/events` e na Vitrine (`/`) deslogado | `PASS` |
| **`C04`** | Publicação de `E1` pela gestão e exibição na Vitrine (`/`) e em `GET /api/events` deslogado com `R$ 100,00` (`priceCents: 10000`) | `PASS` |
| **`C05`** | Edição de `E1` (nome, data futura, local, preço `R$ 150,00`, lotação `3`) refletida em `/organizer/events/:id` e na Vitrine (`/`) | `PASS` |
| **`C06`** | Isolamento de Organizador B: lista vazia para `E1`, acesso direto (`GET`/`PUT`/`POST` API) retorna `404` e UI `/organizer/events/:id` não expõe dados (`R13`) | `PASS` |
| **`C07`** | Bloqueio de Participante (`403`) e Visitante (`401`) na API e nas telas `/organizer` e `/organizer/events/:id` sem expor dados de `E1` (`R13`) | `PASS` |
| **`C08`** | Execução completa de `./scripts/gates.sh` (`typecheck`, `lint` e suíte `F01` + `F02` com exit code `0`) | `PASS` |

---

## 2. Evidências Detalhadas por Item

### `C01` — Criação de evento `E1` como Organizador A (`PASS`)

**Critério esperado:** Autenticado como Organizador A, criar evento `E1` com nome, data futura (mês seguinte), local, lotação `2` e preço `R$ 100,00` (`priceCents: 10000`). Criação retorna `201`, status inicial é `draft` e `E1` aparece na lista de Organizador A.

**Evidência via API (`http://localhost:3000`):**

1. Login Organizador A (`POST /api/auth/login` com `org-a@catraca.local`):
```text
HTTP 200
{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}}
```

2. Criação de `E1` (`POST /api/organizer/events`):
```text
Request body:
{"name":"Show Indie Eval F02 788450","startsAt":"2027-01-24T14:49:48.449Z","location":"Bar Catraca Central","capacity":2,"priceCents":10000}

Response: HTTP 201
{"event":{"id":"evt_28ccb5a7","organizerId":"usr_org_a","name":"Show Indie Eval F02 788450","startsAt":"2027-01-24T14:49:48.449Z","location":"Bar Catraca Central","capacity":2,"priceCents":10000,"status":"draft","createdAt":"2026-12-24T14:49:50.033Z","updatedAt":"2026-12-24T14:49:50.033Z"}}
```

3. Listagem do Organizador A (`GET /api/organizer/events`):
```text
Response: HTTP 200
{"events":[{"id":"evt_28ccb5a7","organizerId":"usr_org_a","name":"Show Indie Eval F02 788450","startsAt":"2027-01-24T14:49:48.449Z","location":"Bar Catraca Central","capacity":2,"priceCents":10000,"status":"draft","createdAt":"2026-12-24T14:49:50.033Z","updatedAt":"2026-12-24T14:49:50.033Z"}]}
```

**Evidência via UI (Chrome headless em `http://localhost:3000/organizer` logado como Organizador A):**
```json
{
  "url": "http://localhost:3000/organizer",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador A (Organizador)\nSair\nMeus Eventos (Organizador)\nCriar novo evento\nNome do evento\nData e hora de início\nLocal\nLotação\nPreço (R$)\nCriar rascunho\nEventos cadastrados\nShow Indie Eval F02 788450 rascunho\n24/01/2027, 11:49 — Bar Catraca Central | Lotação: 2 | R$ 100,00\nGerenciar evento"
}
```
Adicionalmente, a criação direta pelo formulário web de `/organizer` com preço `100,00` criou o evento `Workshop UI Form Eval` em status `rascunho` (`evt_8cefb216`, `Lotação: 2 | R$ 100,00`) com link direto `Gerenciar evento`.

---

### `C02` — Rejeição de criação e edição com dados inválidos (`PASS`)

**Critério esperado:** Como Organizador A, tentar criar evento com data de ontem, com lotação `0` e com preço `0`; depois tentar editar `E1` colocando data de ontem. Todas as tentativas são rejeitadas (`400`/`422`) sem persistir dados inválidos.

**Evidência via API:**
```text
POST /api/organizer/events (startsAt ontem: 2026-12-23...) -> HTTP 422 {"error":"starts_at_must_be_future"}
POST /api/organizer/events (capacity: 0)                    -> HTTP 422 {"error":"invalid_request"}
POST /api/organizer/events (capacity: 1.5)                  -> HTTP 422 {"error":"invalid_request"}
POST /api/organizer/events (priceCents: 0)                  -> HTTP 422 {"error":"invalid_request"}
POST /api/organizer/events (priceCents: -100)               -> HTTP 422 {"error":"invalid_request"}
PUT  /api/organizer/events/evt_28ccb5a7 (startsAt ontem)    -> HTTP 422 {"error":"starts_at_must_be_future"}
```

**Confirmação de ausência de persistência inválida:**
```text
GET /api/organizer/events/evt_28ccb5a7 -> HTTP 200
{"event":{"id":"evt_28ccb5a7","organizerId":"usr_org_a","name":"Show Indie Eval F02 788450","startsAt":"2027-01-24T14:49:48.449Z","location":"Bar Catraca Central","capacity":2,"priceCents":10000,"status":"draft","createdAt":"2026-12-24T14:49:50.033Z","updatedAt":"2026-12-24T14:49:50.033Z"}}
Invalid events persisted count: 0
```

**Evidência via UI (tentativa de edição com data passada `2026-12-23T10:00` em `/organizer/events/evt_8cefb216`):**
- Formulário rejeitou o salvamento e exibiu a mensagem `A data de início precisa estar no futuro.`, mantendo `Início: 15/02/2027, 20:00` inalterado.

---

### `C03` — Evento `E1` em `draft` oculto na vitrine pública (`PASS`)

**Critério esperado:** Com `E1` ainda em `draft`, consultar `GET /api/events` e acessar a Vitrine (`/`) deslogado. `E1` não aparece na vitrine nem em `GET /api/events`.

**Evidência via API (sem cookie):**
```text
GET /api/events -> HTTP 200
{"events":[]}
E1 present in GET /api/events while draft: false
```

**Evidência via UI (Chrome headless deslogado em `http://localhost:3000/`):**
```json
{
  "url": "http://localhost:3000/",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nEntrar\nCriar conta\nVitrine de Eventos\n\nNenhum evento publicado no momento."
}
```
`E1 name visible on / while draft: false`.

---

### `C04` — Publicação de `E1` e exibição na vitrine pública (`PASS`)

**Critério esperado:** Como Organizador A, publicar `E1` (`POST /api/organizer/events/:id/publish` ou botão na página de gestão) e consultar a Vitrine (`/`) e `GET /api/events` deslogado. `E1` passa a `published` e aparece na vitrine pública com preço `R$ 100,00` (`priceCents: 10000`).

**Evidência via UI (clique no botão `Publicar evento` em `/organizer/events/evt_28ccb5a7` como Organizador A):**
- Antes da publicação: `ID: evt_28ccb5a7 | Status: rascunho` + botão `Publicar evento`.
- Clique em `Publicar evento` acionou `POST /api/organizer/events/evt_28ccb5a7/publish` e atualizou a página:
```json
{
  "url": "http://localhost:3000/organizer/events/evt_28ccb5a7",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador A (Organizador)\nSair\n\n← Voltar aos meus eventos\n\nShow Indie Eval F02 788450\n\nID: evt_28ccb5a7 | Status: publicado\n\nInício: 24/01/2027, 11:49 | Local: Bar Catraca Central | Lotação: 2 | Preço atual: R$ 100,00\n\nEditar evento\nNome\nData e hora de início\nLocal\nLotação\nPreço (R$)\n\nEvento publicado na vitrine.\n\nSalvar alterações"
}
```

**Evidência via API deslogado (`GET /api/events`):**
```text
HTTP 200
{"events":[{"id":"evt_28ccb5a7","name":"Show Indie Eval F02 788450","startsAt":"2027-01-24T14:49:48.449Z","location":"Bar Catraca Central","capacity":2,"priceCents":10000,"availableSeats":2}]}
```

**Evidência via UI deslogado (Chrome headless em `http://localhost:3000/`):**
```json
{
  "url": "http://localhost:3000/",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nEntrar\nCriar conta\nVitrine de Eventos\nShow Indie Eval F02 788450\n\nQuando: 24/01/2027, 11:49\n\nLocal: Bar Catraca Central\n\nPreço: R$ 100,00 | Vagas disponíveis: 2"
}
```

---

### `C05` — Edição de `E1` e reflexo na página de gestão e na vitrine (`PASS`)

**Critério esperado:** Como Organizador A, editar `E1` alterando nome/preço (`R$ 150,00`) e aumentando lotação (`3`) com data futura; acessar a URL própria `/organizer/events/:id`. Edição é aceita (`200`) e refletida na página de gestão `/organizer/events/:id` e na vitrine.

**Evidência via API (`PUT /api/organizer/events/evt_28ccb5a7`):**
```text
Request body:
{"name":"Show Indie Eval F02 Editado 788450","startsAt":"2027-01-26T14:49:48.449Z","location":"Bar Catraca Palco Principal","capacity":3,"priceCents":15000}

Response: HTTP 200
{"event":{"id":"evt_28ccb5a7","organizerId":"usr_org_a","name":"Show Indie Eval F02 Editado 788450","startsAt":"2027-01-26T14:49:48.449Z","location":"Bar Catraca Palco Principal","capacity":3,"priceCents":15000,"status":"published","createdAt":"2026-12-24T14:49:50.033Z","updatedAt":"2026-12-24T14:50:01.423Z"}}
```

**Evidência via UI na página própria de gestão (`/organizer/events/evt_28ccb5a7` como Organizador A):**
```json
{
  "url": "http://localhost:3000/organizer/events/evt_28ccb5a7",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador A (Organizador)\nSair\n\n← Voltar aos meus eventos\n\nShow Indie Eval F02 Editado 788450\n\nID: evt_28ccb5a7 | Status: publicado\n\nInício: 26/01/2027, 11:49 | Local: Bar Catraca Palco Principal | Lotação: 3 | Preço atual: R$ 150,00\n\nEditar evento\nNome\nData e hora de início\nLocal\nLotação\nPreço (R$)\nSalvar alterações"
}
```
Inputs do formulário preenchidos com: nome `"Show Indie Eval F02 Editado 788450"`, data `"2027-01-26T11:49"`, local `"Bar Catraca Palco Principal"`, lotação `"3"`, preço `"150.00"`. (Também validada edição direta via formulário web com `150,00` e lotação `3` em `evt_8cefb216`, exibindo `Alterações salvas com sucesso.` e `Lotação: 3 | Preço atual: R$ 150,00`.)

**Evidência na Vitrine pública (`GET /api/events` e UI `/` deslogado):**
```text
GET /api/events -> HTTP 200
{"events":[{"id":"evt_28ccb5a7","name":"Show Indie Eval F02 Editado 788450","startsAt":"2027-01-26T14:49:48.449Z","location":"Bar Catraca Palco Principal","capacity":3,"priceCents":15000,"availableSeats":3}]}
```
```json
{
  "url": "http://localhost:3000/",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nEntrar\nCriar conta\nVitrine de Eventos\nShow Indie Eval F02 Editado 788450\n\nQuando: 26/01/2027, 11:49\n\nLocal: Bar Catraca Palco Principal\n\nPreço: R$ 150,00 | Vagas disponíveis: 3"
}
```

---

### `C06` — Isolamento de Organizador B (`PASS`)

**Critério esperado:** Autenticado como Organizador B, listar `/api/organizer/events` e abrir diretamente `/organizer/events/:id` e `GET /api/organizer/events/:id` de `E1` (do Organizador A). `E1` não aparece na lista de B; acesso direto retorna `404` e nenhum dado de `E1` (nome, preço, lotação) é exibido.

**Evidência via API (sessão `org-b@catraca.local`):**
```text
GET  /api/organizer/events                       -> HTTP 200 {"events":[]}
GET  /api/organizer/events/evt_28ccb5a7          -> HTTP 404 {"error":"event_not_found"}
PUT  /api/organizer/events/evt_28ccb5a7          -> HTTP 404 {"error":"event_not_found"}
POST /api/organizer/events/evt_28ccb5a7/publish  -> HTTP 404 {"error":"event_not_found"}
```

**Evidência via UI (Chrome headless logado como Organizador B):**
1. Listagem `/organizer`:
```json
{
  "url": "http://localhost:3000/organizer",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador B (Organizador)\nSair\nMeus Eventos (Organizador)\nCriar novo evento\nNome do evento\nData e hora de início\nLocal\nLotação\nPreço (R$)\nCriar rascunho\nEventos cadastrados\n\nVocê ainda não criou nenhum evento."
}
```
2. Acesso direto a `/organizer/events/evt_28ccb5a7`:
```json
{
  "url": "http://localhost:3000/organizer/events/evt_28ccb5a7",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador B (Organizador)\nSair\nAcesso indisponível\n\nEvento não encontrado ou acesso não autorizado.\n\nVoltar aos meus eventos"
}
```
Verificação explícita de vazamento: `Org B UI leaks E1 name/location/price: false`.

---

### `C07` — Bloqueio de Participante e Visitante na área de organizador (`PASS`)

**Critério esperado:** Autenticado como Participante da seed e depois deslogado (visitante), tentar acessar `/organizer`, `/organizer/events/:id` e `GET /api/organizer/events/:id` de `E1`. Bloqueado (`401`/`403` na API; redirecionamento/acesso negado na UI) sem expor nenhum dado de `E1`.

**Evidência — Participante (`participante@catraca.local`):**
- API:
```text
GET  /api/organizer/events               -> HTTP 403 {"error":"forbidden"}
GET  /api/organizer/events/evt_28ccb5a7  -> HTTP 403 {"error":"forbidden"}
POST /api/organizer/events               -> HTTP 403 {"error":"forbidden"}
PUT  /api/organizer/events/evt_28ccb5a7  -> HTTP 403 {"error":"forbidden"}
```
- UI `/organizer` e `/organizer/events/evt_28ccb5a7`:
```json
{
  "url": "http://localhost:3000/organizer/events/evt_28ccb5a7",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante Seed (Participante)\nSair\nAcesso negado\n\nEsta área é exclusiva para organizadores.\n\nVoltar para a vitrine"
}
```
`Participant UI leaks E1 data: false`.

**Evidência — Visitante (deslogado, sem cookies):**
- API:
```text
GET  /api/organizer/events               -> HTTP 401 {"error":"unauthorized"}
GET  /api/organizer/events/evt_28ccb5a7  -> HTTP 401 {"error":"unauthorized"}
POST /api/organizer/events               -> HTTP 401 {"error":"unauthorized"}
```
- UI `/organizer` e `/organizer/events/evt_28ccb5a7`:
```json
{
  "url": "http://localhost:3000/organizer/events/evt_28ccb5a7",
  "title": "Catraca — Ingressos",
  "bodyText": "Catraca\nVitrine\nEntrar\nCriar conta\nAcesso restrito\n\nFaça login como organizador para acessar esta área.\n\nEntrar"
}
```
`Visitor UI leaks E1 data: false`.

---

### `C08` — Execução dos gates automatizados (`PASS`)

**Critério esperado:** `./scripts/gates.sh` finaliza com exit code `0` com todos os testes (`F01` + `F02`) verdes.

**Evidência da execução (`./scripts/gates.sh` via WSL):**
```text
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

 ✓ tests/f02-events.test.ts (2 tests) 1072ms
 ✓ tests/f01-auth.test.ts (4 tests) 1122ms
 ✓ tests/health.test.ts (2 tests) 642ms

 Test Files  3 passed (3)
      Tests  8 passed (8)
   Start at  14:51:14
   Duration  5.47s (transform 323ms, setup 0ms, collect 1.38s, tests 2.84s, environment 2ms, prepare 469ms)

[catraca] All gates passed!
Command exited with code 0.
```

---

## 3. Cobertura PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato | Status |
|---|---|---|---|
| `F02-AC01` | `R01` | `C01`, `C08` | `PASS` |
| `F02-AC02` | `R01` | `C02`, `C08` | `PASS` |
| `F02-AC03` | `R02` | `C03`, `C08` | `PASS` |
| `F02-AC04` | `R02` | `C04`, `C08` | `PASS` |
| `F02-AC05` | `R03` | `C05`, `C08` | `PASS` |
| `F02-AC06` | `R04` | `C05`, `C08` | `PASS` |
| `F02-AC07` | `R13` | `C06`, `C08` | `PASS` |
| `CF-01` | `F01 → F02` (`R13`) | `C01`, `C07`, `C08` | `PASS` |
| `CF-02` | `F01 → F02` (`R04`, `R13`) | `C06`, `C08` | `PASS` |
