# Catraca — Do Brief ao Produto em Modo Agente

MVP da plataforma **Catraca** para venda e gestão de ingressos de eventos pequenos (shows em bar, workshops e meetups), construído do zero com **Spec-Driven Development (SDD)**, **Harness Engineering**, **Wave Paralela via Git Worktrees + PRs** e **Avaliação Independente** por agentes com contexto isolado.

---

## 1. Como rodar

### Pré-requisitos
- **Linux**, **macOS** ou **Windows com WSL**
- **Docker** (com Docker Compose v2)
- **Git**
- **Node.js LTS** (opcional no host — todos os comandos de build, migrations, seed e testes executam dentro dos containers)

### Comandos do Harness (a partir de um clone limpo)

Execute a partir da raiz do repositório:

```bash
# 1. Subir todo o produto (PostgreSQL 16 + App Fastify/React, migrations e seed idempotente)
./scripts/up.sh

# 2. Rodar os gates do projeto (typecheck, lint e suíte completa de testes contra banco isolado catraca_test)
./scripts/gates.sh

# 3. Derrubar tudo o que a subida iniciou (zero containers do projeto rodando, porta fechada)
./scripts/down.sh
```

*(Atalhos equivalentes via npm: `npm run up`, `npm run gates` e `npm run down`.)*

> **Modo simulado padrão:** O produto sobe e vende no modo de gateway de pagamento simulado **sem exigir nenhuma chave externa ou arquivo `.env` manual**, respeitando fielmente os tempos e resultados por final do cartão (`0001`/`0002`/outros: 2–5s; `0003`/`0004`: 30–40s).

---

## 2. Endereços

| Variável | Endereço | Descrição |
|---|---|---|
| **`$WEB`** | `http://localhost:3000` | Interface web (Vitrine pública, cadastro/login de participante, Meus ingressos e Área do Organizador) |
| **`$API`** | `http://localhost:3000` | Base da API de parceiros (`/api/partner/events`, `/api/partner/events/{eventId}/purchases`, `/api/partner/tickets/{ticketId}`) |

---

## 3. Credenciais (Seed Idempotente e Parceiro)

As contas abaixo são criadas automaticamente pela seed idempotente em `./scripts/up.sh` (pode ser reexecutada múltiplas vezes sem erro):

| Perfil | E-mail | Senha |
|---|---|---|
| **Organizador A** | `org-a@catraca.local` | `Catraca123!` |
| **Organizador B** | `org-b@catraca.local` | `Catraca123!` |
| **Participante (seed)** | `participante@catraca.local` | `Catraca123!` |

- **Chave de Parceiro (`X-Api-Key`):** `catraca-partner-key-2026`

Exemplo rápido de teste da API de parceiros:

```bash
curl -s -H "X-Api-Key: catraca-partner-key-2026" "http://localhost:3000/api/partner/events"
```

---

## 4. Mapa dos Artefatos

### Documentação Central e Harness
- **PRD (features, Provides/Consumes, grafo de dependências, waves, critérios `R01`–`R13`, cross-feature e fora de escopo):** [docs/PRD.md](docs/PRD.md)
- **Estado do projeto (memória entre sessões):** [docs/state.json](docs/state.json)
- **Porta de entrada dos agentes (comandos, regras e mapa):** [AGENTS.md](AGENTS.md) *(com [CLAUDE.md](CLAUDE.md) e [GEMINI.md](GEMINI.md) apontando diretamente para ele)*

### Artefatos por Feature (`spec.md`, `plan.md`, `contract.md` e Relatórios de Avaliação)

| Wave | ID | Feature | Pasta | Artefatos | Relatório mais recente |
|---|---|---|---|---|---|
| 1 | `F01` | Autenticação, Contas e Controle de Acesso | [F01-auth-access](docs/features/F01-auth-access/) | [spec](docs/features/F01-auth-access/spec.md) · [plan](docs/features/F01-auth-access/plan.md) · [contract](docs/features/F01-auth-access/contract.md) | [eval-01.md](docs/features/F01-auth-access/reports/eval-01.md) |
| 2 | `F02` | Gestão de Eventos e Vitrine Pública | [F02-events-storefront](docs/features/F02-events-storefront/) | [spec](docs/features/F02-events-storefront/spec.md) · [plan](docs/features/F02-events-storefront/plan.md) · [contract](docs/features/F02-events-storefront/contract.md) | [eval-01.md](docs/features/F02-events-storefront/reports/eval-01.md) |
| 3 | `F03` | Motor de Compras, Concorrência, Gateway e Meus Ingressos | [F03-purchases-gateway](docs/features/F03-purchases-gateway/) | [spec](docs/features/F03-purchases-gateway/spec.md) · [plan](docs/features/F03-purchases-gateway/plan.md) · [contract](docs/features/F03-purchases-gateway/contract.md) | [eval-01.md](docs/features/F03-purchases-gateway/reports/eval-01.md) |
| **4 (Paralela)** | `F04` | API de Parceiros (Contrato Fixo) | [F04-partner-api](docs/features/F04-partner-api/) | [spec](docs/features/F04-partner-api/spec.md) · [plan](docs/features/F04-partner-api/plan.md) · [contract](docs/features/F04-partner-api/contract.md) | [eval-01.md](docs/features/F04-partner-api/reports/eval-01.md) |
| **4 (Paralela)** | `F05` | Check-in de Ingressos | [F05-checkin](docs/features/F05-checkin/) | [spec](docs/features/F05-checkin/spec.md) · [plan](docs/features/F05-checkin/plan.md) · [contract](docs/features/F05-checkin/contract.md) | [eval-01.md](docs/features/F05-checkin/reports/eval-01.md) |
| **4 (Paralela)** | `F06` | Painel de Métricas do Evento | [F06-dashboard](docs/features/F06-dashboard/) | [spec](docs/features/F06-dashboard/spec.md) · [plan](docs/features/F06-dashboard/plan.md) · [contract](docs/features/F06-dashboard/contract.md) | [eval-01.md](docs/features/F06-dashboard/reports/eval-01.md) |
| 5 | `F07` | Cancelamento Irreversível de Evento | [F07-cancellation](docs/features/F07-cancellation/) | [spec](docs/features/F07-cancellation/spec.md) · [plan](docs/features/F07-cancellation/plan.md) · [contract](docs/features/F07-cancellation/contract.md) | [eval-01.md](docs/features/F07-cancellation/reports/eval-01.md) |

### PRs da Wave Paralela (Wave 4 — 3 worktrees e 3 subagentes simultâneos)

A **Wave 4** (`F04`, `F05` e `F06`) foi implementada simultaneamente em 3 `git worktree` separados a partir da `main` pós-`F03`, com sobreposição real nos timestamps dos commits (o primeiro commit de cada PR é anterior ao último commit dos outros dois) e integração via `git merge` (sem rebase):

- **PR #4 (`F04` — API de Parceiros):** https://github.com/LeonardoMortari/catraca-modo-agente/pull/4
- **PR #5 (`F05` — Check-in de Ingressos):** https://github.com/LeonardoMortari/catraca-modo-agente/pull/5
- **PR #6 (`F06` — Painel de Métricas):** https://github.com/LeonardoMortari/catraca-modo-agente/pull/6

*(Demais PRs do projeto: [PR #1 — F01](https://github.com/LeonardoMortari/catraca-modo-agente/pull/1), [PR #2 — F02](https://github.com/LeonardoMortari/catraca-modo-agente/pull/2), [PR #3 — F03](https://github.com/LeonardoMortari/catraca-modo-agente/pull/3), [PR #7 — F07](https://github.com/LeonardoMortari/catraca-modo-agente/pull/7).)*

---

## 5. Decisões Técnicas

### 5.1. Stack e Arquitetura
- **Node.js 22 LTS + TypeScript + Fastify + React/Vite + PostgreSQL 16** empacotados em **Docker Compose** (`db` + `app`).
- **Por quê:**
  - Ecossistema único em TypeScript ponta a ponta com tipagem estrita (`tsc --noEmit` + ESLint + Vitest).
  - O Fastify serve a API (`/api/*`, `/health`) e os estáticos compilados do React/Vite na **mesma porta `3000`** (`$WEB = $API`), eliminando problemas de CORS/cookie entre origens e garantindo que `./scripts/down.sh` encerre completamente tudo o que foi aberto.
  - Hashing de senhas com `crypto.scrypt` nativo do Node.js (zero compilação nativa C++ em Alpine Linux, 100% portável entre Linux/macOS/ARM64/x64).
  - Preços armazenados em **centavos inteiros (`price_cents` / `price_paid_cents`)** para eliminar erros de ponto flutuante na receita (`R03`, `R12`).
  - Execução de `./scripts/gates.sh` dentro do container contra o banco isolado `catraca_test`, evitando interferir nos dados do banco principal (`catraca`) e dispensando `npm install` no host do avaliador.

### 5.2. Garantia de Lotação sob Concorrência (`R07`)
- Todas as compras (vitrine e API de parceiros) convergem no mesmo método transacional `createPurchase` ([src/modules/purchases/purchase.service.ts](src/modules/purchases/purchase.service.ts)).
- Dentro da transação PostgreSQL (`BEGIN`), a linha do evento é travada com **lock pessimista a nível de linha**:
  ```sql
  SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE;
  ```
- Enquanto detém o lock exclusivo do evento (sem bloquear compras em *outros* eventos), a transação verifica `status = 'published'`, conta `occupied = COUNT(*) WHERE status IN ('pending', 'confirmed')` (`R05`), rejeita com `409 sold_out` se `occupied >= capacity`, e insere o novo ingresso `pending` gravando o snapshot `price_paid_cents = event.price_cents` (`R03`) antes do `COMMIT`.
- O pool PostgreSQL ([src/db/pool.ts](src/db/pool.ts)) foi dimensionado com `max: 50` conexões e timeout de aquisição de `15s` para enfileirar rajadas simultâneas (ex.: `xargs -P 30`) sem erros 500.
- O mesmo `SELECT ... FOR UPDATE` é usado ao **reduzir lotação** (`R03` em `events.service.ts`) e ao **cancelar evento** (`R11` em `cancellation.service.ts`), eliminando janelas de corrida entre compra, edição e cancelamento.

### 5.3. Resposta Assíncrona do Gateway Simulado e Proteção contra Race Condition (`R08`, `R11`)
- Na mesma transação de criação da compra (`status = 'pending'`), o sistema persiste um job na tabela `payment_jobs` com o resultado esperado (`confirmed` para finais `0001`/`0003`; `declined` para `0002`/`0004` e demais cartões de 16 dígitos) e o timestamp `process_at = NOW() + delay` (2–5s ou 30–40s no modo padrão; configurável via variáveis de ambiente exclusivamente nos testes automatizados).
- A requisição HTTP responde imediatamente (`202 pending`) sem esperar o gateway (`R06`).
- Um worker periódico ([src/modules/purchases/gateway.worker.ts](src/modules/purchases/gateway.worker.ts)) consulta jobs vencidos a cada `250ms` usando `FOR UPDATE SKIP LOCKED` e aplica um **UPDATE condicional**:
  ```sql
  UPDATE tickets
  SET status = $1, updated_at = NOW()
  WHERE id = $2
    AND status = 'pending'
    AND EXISTS (SELECT 1 FROM events e WHERE e.id = tickets.event_id AND e.status = 'published');
  ```
- Quando um evento publicado é cancelado (`R11`), a transação de cancelamento converte atomicamente `confirmed → refunded` e `pending → cancelled` em menos de `50ms`. Caso o callback tardio de um cartão lento (`0003` ou `0004`, 30–40s) execute depois, a cláusula condicional afeta **0 linhas**, preservando o status `cancelled` definitivamente.

### 5.4. Isolamento entre Implementador e Avaliador
- Para eliminar *self-evaluation bias*, cada feature (`F01` a `F07`) foi avaliada por um **subagente `evaluator` dedicado com contexto limpo/isolado**, distinto do agente que escreveu o código.
- O avaliador tem permissão estrita de apenas criar o novo arquivo de relatório (`docs/features/<feature>/reports/eval-NN.md`), sendo proibido de modificar código de produto, testes ou contratos.
- Cada relatório registra data/hora ISO-8601, hash completo do commit avaliado, ferramenta e modelo, veredito por item do `contract.md` com evidências reais executadas contra `http://localhost:3000` (API, banco PostgreSQL, navegador headless e `./scripts/gates.sh`) e tabela de cobertura dos critérios do PRD.
- Todos os relatórios foram commitados uma única vez e nunca modificados posteriormente (verificável via `git log --format="%h %ad" --date=iso -- docs/features/*/reports/eval-*.md`).
