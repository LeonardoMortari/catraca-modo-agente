# Contrato de Avaliação — F06: Painel de Métricas do Evento

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`).
- Organizador A, Organizador B e Participante da seed.

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Como Organizador A, criar e publicar `E1` (lotação 2, R$ 100,00), abrir `/organizer/events/$E1` e consultar `GET /api/organizer/events/$E1/dashboard`. | Painel exibe os 6 indicadores: `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 2`, `Receita: R$ 0,00`, `Estornados: 0`. |
| **`C02`** | Comprar 1 ingresso na vitrine (`...0001`, R$ 100,00) e 1 ingresso com `...0004` (pendente lento). Conferir painel antes de 30s; esperar 45s (recusa do `0004`) e comprar outro ingresso a R$ 100,00 (`...0001`). | Enquanto pendente: `Confirmados: 1`, `Pendentes: 1`, `Vagas disponíveis: 0`, `Receita: R$ 100,00`. Após recusa + nova aprovação: `Confirmados: 2`, `Pendentes: 0`, `Vagas disponíveis: 0`, `Receita: R$ 200,00`. |
| **`C03`** | Como Organizador A, alterar preço de `E1` para `R$ 150,00` e lotação para `3`; comprar o 3º ingresso (`...0001`, inclusive via canal sem `user_id` / API) e aguardar confirmação. | Painel exibe: `Confirmados: 3`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 350,00` (`revenueCents: 35000`), `Estornados: 0`. |
| **`C04`** | Marcar 1 ingresso confirmado como `checked_in = true` (via check-in ou atualização de teste) e recarregar o painel. | Painel exibe `Confirmados: 3` (mantém o ingresso com check-in!), `Check-ins: 1`, `Receita: R$ 350,00`. |
| **`C05`** | Como Organizador B, Participante da seed e Visitante deslogado, tentar consultar `GET /api/organizer/events/$E1/dashboard` e abrir `/organizer/events/$E1`. | Bloqueado (`404` para Org B, `403` para Participante, `401` para Visitante); nenhum dado do painel é exposto. |
| **`C06`** | Executar `./scripts/gates.sh`. | Exit code `0` com todos os testes passando (incluindo exclusão de `refunded` da receita e contagem em `Estornados`). |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F06-AC01` | `R04`, `R12` | `C01`, `C06` |
| `F06-AC02` | `R05`, `R12` | `C01`, `C02`, `C04`, `C06` |
| `F06-AC03` | `R12` | `C03`, `C06` |
| `F06-AC04` | `R13` | `C05`, `C06` |
| `CF-11` | `F02 → F06` (`R04`, `R12`, `R13`) | `C01`, `C03`, `C05`, `C06` |
| `CF-12` | `F03 → F06` (`R03`, `R05`, `R12`) | `C02`, `C03`, `C04`, `C06` |
