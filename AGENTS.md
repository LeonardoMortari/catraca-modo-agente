# AGENTS.md — Guia de Operação dos Agentes (Catraca)

Este arquivo é a porta de entrada obrigatória para qualquer agente (implementador ou avaliador) que trabalhe no repositório **Catraca**.

## 1. Comandos do Harness

Execute a partir da raiz do repositório (no Linux, macOS ou WSL):

| Ação | Comando | Comportamento |
|---|---|---|
| **Subir ambiente** | `./scripts/up.sh` | Constrói e sobe `db` (PostgreSQL 16) e `app` (Fastify + React/Vite na porta `3000`), aguarda `/health`, executa migrations e roda a seed idempotente. |
| **Derrubar ambiente** | `./scripts/down.sh` | Encerra e remove todos os containers do projeto (`docker compose down --remove-orphans`). Nenhuma porta do produto permanece aberta. |
| **Rodar gates** | `./scripts/gates.sh` | Executa `typecheck`, `lint` e toda a suíte de testes automatizados dentro do container contra o banco isolado `catraca_test`. |

*(Atalhos equivalentes via npm: `npm run up`, `npm run down`, `npm run gates`.)*

### Endereços e Credenciais Padrão (Modo Simulado)

- **`$WEB`:** `http://localhost:3000`
- **`$API`:** `http://localhost:3000`
- **Organizador A:** `org-a@catraca.local` / `Catraca123!`
- **Organizador B:** `org-b@catraca.local` / `Catraca123!`
- **Participante (seed):** `participante@catraca.local` / `Catraca123!`
- **Chave de Parceiro (`X-Api-Key`):** `catraca-partner-key-2026`

## 2. Mapa dos Artefatos

- **PRD (features, grafo, waves, R01–R13, cross-feature, fora de escopo):** [docs/PRD.md](docs/PRD.md)
- **Estado do projeto (memória entre sessões):** [docs/state.json](docs/state.json)
- **Artefatos por feature (`spec.md`, `plan.md`, `contract.md`, `reports/eval-*.md`):**
  - `F01`: `docs/features/F01-auth-access/`
  - `F02`: `docs/features/F02-events-storefront/`
  - `F03`: `docs/features/F03-purchases-gateway/`
  - `F04`: `docs/features/F04-partner-api/`
  - `F05`: `docs/features/F05-checkin/`
  - `F06`: `docs/features/F06-dashboard/`
  - `F07`: `docs/features/F07-cancellation/`

## 3. Regras Inegociáveis do Projeto

1. **Separação Implementador vs. Avaliador:** Quem implementou uma feature **NÃO** pode avaliá-la. A avaliação deve ocorrer em sessão separada ou subagente novo com contexto limpo, exercitando cada item do `contract.md` contra o ambiente em execução.
2. **Relatórios de avaliação são IMUTÁVEIS após commitados:** Jamais edite um arquivo `docs/features/*/reports/eval-*.md` já commitado e nunca faça `--amend` ou `rebase` sobre commits que contenham relatórios. Em caso de reprovação e correção, crie um novo arquivo (`eval-02.md`, `eval-03.md`...) e atualize `docs/state.json`.
3. **Concorrência (`R07`) e Integridade (`R03`, `R11`):** Operações de compra, redução de lotação e cancelamento devem usar transação PostgreSQL com `SELECT ... FOR UPDATE` na linha do evento.
4. **Gateway Assíncrono Simulado (`R08`, `R11`):** O modo padrão **não** exige chaves reais e segue os tempos do brief (`0001`/`0002`/outros: 2–5s; `0003`/`0004`: 30–40s). A atualização do gateway deve ser condicional (`WHERE status = 'pending'`) para jamais sobrescrever `cancelled` ou `refunded` após cancelamento.
5. **Textos e Contratos Fixos:**
   - Vitrine esgotada (`R07`): `Ingressos esgotados`
   - Check-in (`R10`), nesta ordem exata:
     1. `Ingresso inválido para este evento`
     2. `Evento cancelado`
     3. `Ingresso não confirmado`
     4. `Ingresso já utilizado`
     5. `Entrada liberada`
   - API de parceiros (`/api/partner/*`): erros na ordem `401 unauthorized` → `422 invalid_request` → `404 event_not_available` → `409 sold_out` → `202 pending`; consulta de ingresso inexistente → `404 ticket_not_found`.
6. **Quebras de linha LF:** Todos os arquivos de código, scripts `.sh` e docs devem usar `LF`.
7. **Sem rebase na Wave paralela:** Ao integrar branches da Wave 4 paralela com a `main`, use `git merge` (nunca `rebase`) para preservar os timestamps originais dos commits e a imutabilidade dos relatórios.
