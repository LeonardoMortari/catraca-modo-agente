# Relatório de Avaliação Independente — F01: Autenticação, Contas e Controle de Acesso

- **Data/Hora (ISO-8601):** `2026-12-24T14:42:00Z`
- **Commit avaliado:** `244b9e69579519fbfae52f9b33a0451f53d25736`
- **Branch avaliada:** `feat/f01-auth-access`
- **Ferramenta e Modelo:** `Antigravity (Subagente evaluator independente, contexto isolado) — Gemini`
- **Veredito Geral:** **`APROVADO`** (5/5 itens do contrato com status `PASS`)

---

## 1. Resumo dos Itens Verificados

| ID | Descrição resumida | Status |
|---|---|---|
| **`C01`** | Cadastro de participante (API + UI `/register`), `GET /api/auth/me`, logout e revalidação de sessão | `PASS` |
| **`C02`** | Reexecução idempotente da seed e login das 3 contas padrão (Org A, Org B, Participante) | `PASS` |
| **`C03`** | Bloqueio de visitante e participante em `GET /api/organizer/ping` e na página `/organizer` (`R13`) | `PASS` |
| **`C04`** | Impossibilidade de criar conta `organizer` via API (`"role":"organizer"`) ou tela `/register` (`R13`) | `PASS` |
| **`C05`** | Execução completa de `./scripts/gates.sh` (`typecheck`, `lint` e testes automatizados) | `PASS` |

---

## 2. Evidências Detalhadas por Item

### `C01` — Cadastro de participante, sessão `HttpOnly` e logout (`PASS`)

**Critério esperado:** Cadastro via `POST /api/auth/register` (e pela tela `/register`) retorna `201` com `user.role === "participant"` e cookie `HttpOnly`; `GET /api/auth/me` retorna o usuário autenticado; após `POST /api/auth/logout`, `GET /api/auth/me` retorna `{"user":null}`.

**Evidência via API (`curl` contra `http://localhost:3000`):**

1. `POST /api/auth/register` com e-mail único:
```text
HTTP/1.1 201 Created
content-type: application/json; charset=utf-8
set-cookie: catraca_session=45947fb287b80068c09eb1f575b74ca89d714f070174fb2a670c3d0a8c0772b4; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax

{"user":{"id":"usr_2324119eae25","name":"Participante Eval C01","email":"eval-c01-1798123024@catraca.local","role":"participant"}}
```

2. `GET /api/auth/me` com cookie da sessão:
```text
HTTP/1.1 200 OK
{"user":{"id":"usr_2324119eae25","name":"Participante Eval C01","email":"eval-c01-1798123024@catraca.local","role":"participant"}}
```

3. `POST /api/auth/logout`:
```text
HTTP/1.1 200 OK
set-cookie: catraca_session=; Max-Age=0; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax

{"ok":true}
```

4. `GET /api/auth/me` após logout:
```text
HTTP/1.1 200 OK
{"user":null}
```

5. Verificação adicional de e-mail duplicado (`POST /api/auth/register` com o mesmo e-mail):
```text
HTTP/1.1 409 Conflict
{"error":"email_already_exists"}
```

**Evidência via UI (Chrome headless contra `http://localhost:3000/register`):**
- Preenchimento do formulário (`/register`) com nome `Participante UI Eval`, e-mail único `eval-ui-1798123285871@catraca.local` e senha `Catraca123!`, seguido de submissão do botão `Criar conta`.
- Redirecionamento para `http://localhost:3000/`, barra de navegação atualizada para `Catraca / Vitrine / Meus ingressos / Participante UI Eval (Participante) / Sair`.
- `fetch('/api/auth/me')` retornou `{"user":{"id":"usr_3259ed4a1862","name":"Participante UI Eval","email":"eval-ui-1798123285871@catraca.local","role":"participant"}}`.
- `document.cookie` retornou `""`, confirmando proteção `HttpOnly` no navegador.
- Clique no botão `Sair` redirecionou para `http://localhost:3000/`, alterou a navegação para `Catraca / Vitrine / Entrar / Criar conta` e `fetch('/api/auth/me')` passou a retornar `{"user":null}`.

---

### `C02` — Seed idempotente e login das 3 contas padrão (`PASS`)

**Critério esperado:** `docker compose exec -T app npm run seed` finaliza com exit code `0` sem erro; logins com Organizador A, Organizador B e Participante da seed retornam `200` com papéis `organizer`, `organizer` e `participant`.

**Evidência da reexecução da seed (2 execuções consecutivas):**
```text
=== C02.1: Re-run seed (1st) ===
> catraca@1.0.0 seed
> node dist/server/db/seed.js
[seed] Idempotent seed completed (2 organizers + 1 participant).
SEED1_EXIT=0

=== C02.2: Re-run seed (2nd, idempotency) ===
> catraca@1.0.0 seed
> node dist/server/db/seed.js
[seed] Idempotent seed completed (2 organizers + 1 participant).
SEED2_EXIT=0
```

**Evidência dos logins (`POST /api/auth/login`):**
1. Organizador A (`org-a@catraca.local` / `Catraca123!`):
```text
HTTP/1.1 200 OK
set-cookie: catraca_session=...; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_org_a","name":"Organizador A","email":"org-a@catraca.local","role":"organizer"}}
```

2. Organizador B (`org-b@catraca.local` / `Catraca123!`):
```text
HTTP/1.1 200 OK
set-cookie: catraca_session=...; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_org_b","name":"Organizador B","email":"org-b@catraca.local","role":"organizer"}}
```

3. Participante seed (`participante@catraca.local` / `Catraca123!`):
```text
HTTP/1.1 200 OK
set-cookie: catraca_session=...; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax
{"user":{"id":"usr_part_seed","name":"Participante Seed","email":"participante@catraca.local","role":"participant"}}
```

---

### `C03` — Proteção da área de organizador para visitante e participante (`PASS`)

**Critério esperado:** Visitante recebe `401` em `GET /api/organizer/ping` e é bloqueado/redirecionado em `/organizer`; Participante recebe `403` em `GET /api/organizer/ping` e não visualiza a área de organizador em `/organizer`.

**Evidência via API:**
1. Visitante (sem cookie):
```text
GET http://localhost:3000/api/organizer/ping
HTTP/1.1 401 Unauthorized
{"error":"unauthorized"}
```

2. Participante (cookie de `participante@catraca.local`):
```text
GET http://localhost:3000/api/organizer/ping
HTTP/1.1 403 Forbidden
{"error":"forbidden"}
```

3. Controle positivo (Organizador A e Organizador B):
```text
GET http://localhost:3000/api/organizer/ping (Org A) -> HTTP/1.1 200 OK {"ok":true,"organizerId":"usr_org_a"}
GET http://localhost:3000/api/organizer/ping (Org B) -> HTTP/1.1 200 OK {"ok":true,"organizerId":"usr_org_b"}
```

**Evidência via UI (Chrome headless em `http://localhost:3000/organizer`):**
1. Visitante (sem sessão):
```json
{
  "url": "http://localhost:3000/organizer",
  "bodyText": "Catraca\nVitrine\nEntrar\nCriar conta\nAcesso restrito\n\nFaça login como organizador para acessar esta área.\n\nEntrar"
}
```

2. Participante autenticado:
```json
{
  "url": "http://localhost:3000/organizer",
  "bodyText": "Catraca\nVitrine\nMeus ingressos\nParticipante UI Eval (Participante)\nSair\nAcesso negado\n\nEsta área é exclusiva para organizadores.\n\nVoltar para a vitrine"
}
```

3. Controle positivo (após login como Organizador A em `/login`):
```json
{
  "url": "http://localhost:3000/organizer",
  "bodyText": "Catraca\nVitrine\nÁrea do organizador\nOrganizador A (Organizador)\nSair\nÁrea do Organizador\n\nBem-vindo, Organizador A. Gestão de eventos será habilitada na Wave 2 (F02)."
}
```

---

### `C04` — Bloqueio de criação pública de conta `organizer` (`PASS`)

**Critério esperado:** Enviar `"role":"organizer"` em `POST /api/auth/register` cria conta estritamente como `role: "participant"`, que recebe `403` em `/api/organizer/ping`; tela `/register` não oferece seleção de papel `organizer`.

**Evidência via API:**
1. `POST /api/auth/register` com payload `{"name":"Tentativa Org","email":"eval-c04-1798123049@catraca.local","password":"Catraca123!","role":"organizer"}`:
```text
HTTP/1.1 201 Created
{"user":{"id":"usr_48d66cc80c31","name":"Tentativa Org","email":"eval-c04-1798123049@catraca.local","role":"participant"}}
```

2. `GET /api/auth/me` com o cookie retornado:
```text
HTTP/1.1 200 OK
{"user":{"id":"usr_48d66cc80c31","name":"Tentativa Org","email":"eval-c04-1798123049@catraca.local","role":"participant"}}
```

3. `GET /api/organizer/ping` com o cookie retornado:
```text
HTTP/1.1 403 Forbidden
{"error":"forbidden"}
```

**Evidência via UI (inspeção do DOM renderizado em `http://localhost:3000/register`):**
```json
{
  "url": "http://localhost:3000/register",
  "text": "Catraca\nVitrine\nEntrar\nCriar conta\nCriar conta de participante\nNome\nE-mail\nSenha\nCriar conta\n\nJá possui conta? Entrar",
  "inputs": [
    { "tag": "input", "type": "text", "placeholder": "Seu nome" },
    { "tag": "input", "type": "email", "placeholder": "voce@exemplo.com" },
    { "tag": "input", "type": "password", "placeholder": null }
  ],
  "buttons": ["Criar conta"],
  "hasOrganizerKeywordInForm": false
}
```
Nenhum campo de seleção de papel (`role`/`organizer`) existe no formulário `/register`.

---

### `C05` — Gates automatizados (`PASS`)

**Critério esperado:** `./scripts/gates.sh` finaliza com exit code `0`, passando `typecheck`, `lint` e toda a suíte de testes automatizados de `F01`.

**Evidência da execução (`./scripts/gates.sh`):**
```text
> catraca@1.0.0 typecheck
> tsc -p tsconfig.json --noEmit && tsc -p web/tsconfig.json --noEmit

> catraca@1.0.0 lint
> eslint src web/src tests

> catraca@1.0.0 test
> vitest run

 RUN  v3.2.7 /app

 ✓ tests/f01-auth.test.ts (4 tests) 1217ms
 ✓ tests/health.test.ts (2 tests) 630ms

 Test Files  2 passed (2)
      Tests  6 passed (6)

[catraca] All gates passed!
Exit code: 0
```

---

## 3. Cobertura PRD → Contrato

| Critério do PRD | Regras | Itens do Contrato | Status |
|---|---|---|---|
| `F01-AC01` | — | `C01`, `C05` | `PASS` |
| `F01-AC02` | — | `C02`, `C05` | `PASS` |
| `F01-AC03` | `R13` | `C03`, `C05` | `PASS` |
| `F01-AC04` | `R13` | `C04`, `C05` | `PASS` |
