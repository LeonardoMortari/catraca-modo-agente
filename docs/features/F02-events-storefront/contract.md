# Contrato de Avaliação — F02: Gestão de Eventos e Vitrine Pública

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`).
- Contas da seed de `F01`: Organizador A (`org-a@catraca.local`), Organizador B (`org-b@catraca.local`) e Participante (`participante@catraca.local`).

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Autenticado como Organizador A, criar evento `E1` com nome, data futura (mês seguinte), local, lotação `2` e preço `R$ 100,00` (`priceCents: 10000`). | Criação retorna `201`, status inicial é `draft` e `E1` aparece na lista de Organizador A. |
| **`C02`** | Como Organizador A, tentar criar evento com data de ontem, com lotação `0` e com preço `0`; depois tentar editar `E1` colocando data de ontem. | Todas as tentativas são rejeitadas (`400`/`422`) sem persistir dados inválidos. |
| **`C03`** | Com `E1` ainda em `draft`, consultar `GET /api/events` e acessar a Vitrine (`/`) deslogado. | `E1` **não** aparece na vitrine nem em `GET /api/events`. |
| **`C04`** | Como Organizador A, publicar `E1` (`POST /api/organizer/events/:id/publish` ou botão na página de gestão) e consultar a Vitrine (`/`) e `GET /api/events` deslogado. | `E1` passa a `published` e aparece na vitrine pública com preço `R$ 100,00` (`priceCents: 10000`). |
| **`C05`** | Como Organizador A, editar `E1` alterando nome/preço (`R$ 150,00`) e aumentando lotação (`3`) com data futura; acessar a URL própria `/organizer/events/:id`. | Edição é aceita (`200`) e refletida na página de gestão `/organizer/events/:id` e na vitrine. |
| **`C06`** | Autenticado como Organizador B, listar `/api/organizer/events` e abrir diretamente `/organizer/events/:id` e `GET /api/organizer/events/:id` de `E1` (do Organizador A). | `E1` não aparece na lista de B; acesso direto retorna `404` e nenhum dado de `E1` (nome, preço, lotação) é exibido. |
| **`C07`** | Autenticado como Participante da seed e depois deslogado (visitante), tentar acessar `/organizer`, `/organizer/events/:id` e `GET /api/organizer/events/:id` de `E1`. | Bloqueado (`401`/`403` na API; redirecionamento/acesso negado na UI) sem expor nenhum dado de `E1`. |
| **`C08`** | Executar `./scripts/gates.sh`. | Exit code `0` com todos os testes (`F01` + `F02`) verdes. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F02-AC01` | `R01` | `C01`, `C08` |
| `F02-AC02` | `R01` | `C02`, `C08` |
| `F02-AC03` | `R02` | `C03`, `C08` |
| `F02-AC04` | `R02` | `C04`, `C08` |
| `F02-AC05` | `R03` | `C05`, `C08` |
| `F02-AC06` | `R04` | `C05`, `C08` |
| `F02-AC07` | `R13` | `C06`, `C08` |
| `CF-01` | `F01 → F02` (`R13`) | `C01`, `C07`, `C08` |
| `CF-02` | `F01 → F02` (`R04`, `R13`) | `C06`, `C08` |
