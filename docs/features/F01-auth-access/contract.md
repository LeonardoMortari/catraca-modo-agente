# Contrato de Avaliação — F01: Autenticação, Contas e Controle de Acesso

## Pré-requisitos de Ambiente

- Subir o ambiente com `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`).
- Credenciais da seed:
  - Organizador A: `org-a@catraca.local` / `Catraca123!`
  - Organizador B: `org-b@catraca.local` / `Catraca123!`
  - Participante seed: `participante@catraca.local` / `Catraca123!`

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Cadastrar novo participante via `POST /api/auth/register` (e pela tela `/register`) com nome, e-mail único e senha; consultar `GET /api/auth/me`; fazer `POST /api/auth/logout` e consultar `GET /api/auth/me` novamente. | Cadastro retorna `201` com `user.role === "participant"` e cookie `HttpOnly`; `/api/auth/me` retorna o usuário autenticado; após logout, `/api/auth/me` retorna `{"user":null}`. |
| **`C02`** | Reexecutar a seed (`docker compose exec -T app npm run seed`) e efetuar login via `POST /api/auth/login` com Organizador A, Organizador B e Participante da seed. | Reexecução da seed finaliza com exit code `0` sem erro; os 3 logins retornam `200` com papéis `organizer`, `organizer` e `participant`. |
| **`C03`** | Acessar `GET /api/organizer/ping` e a página `/organizer` sem sessão (visitante) e com sessão de Participante. | Visitante recebe `401` na API e é bloqueado/redirecionado na UI; Participante recebe `403` na API e não visualiza a área de organizador na UI. |
| **`C04`** | Tentar enviar `"role":"organizer"` no body de `POST /api/auth/register` e verificar que a tela `/register` não oferece criação de organizador. | Conta criada nasce estritamente como `role: "participant"` (ou campo ignorado) e recebe `403` ao acessar `/api/organizer/ping`. |
| **`C05`** | Executar `./scripts/gates.sh`. | Exit code `0` com typecheck, lint e testes de `F01` passando. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras | Itens do Contrato |
|---|---|---|
| `F01-AC01` | — | `C01`, `C05` |
| `F01-AC02` | — | `C02`, `C05` |
| `F01-AC03` | `R13` | `C03`, `C05` |
| `F01-AC04` | `R13` | `C04`, `C05` |
