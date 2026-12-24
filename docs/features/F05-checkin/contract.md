# Contrato de Avaliação — F05: Check-in de Ingressos

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`).
- Organizador A, Organizador B e Participante da seed.

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Como Organizador A, publicar `E1`, comprar ingresso confirmado (`C1`, cartão `...0001`) e ingresso recusado (`C2`, cartão `...0002`). Abrir `/organizer/events/$E1` e submeter `C1` no check-in. | Página exibe literalmente `Entrada liberada`; ingresso passa a ter `checked_in = true` mantendo `status = 'confirmed'`. |
| **`C02`** | Submeter `C1` novamente no check-in de `E1`. | Página/API exibe literalmente `Ingresso já utilizado`. |
| **`C03`** | Submeter `C2` (status `declined`) e um ingresso `pending` (cartão `...0004` antes de 30s) no check-in de `E1`. | Ambos exibem literalmente `Ingresso não confirmado`. |
| **`C04`** | Submeter código inexistente `ZZZZZZZZ` no check-in de `E1`; depois, como Organizador B, criar/publicar `E2`, gerar ingresso confirmado `C3` em `E2` e, como Organizador A, submeter `C3` no check-in de `E1`. | Ambos exibem literalmente `Ingresso inválido para este evento`. |
| **`C05`** | Como Organizador B, como Participante e como Visitante deslogado, tentar chamar `POST /api/organizer/events/$E1/checkin` com código `C1`. | Organizador B recebe `404`, Participante recebe `403`, Visitante recebe `401`; nenhum check-in é efetuado. |
| **`C06`** | Executar `./scripts/gates.sh` (que também cobre a precedência de evento cancelado `Evento cancelado` no teste unitário/integração de `R10`). | Exit code `0` com todos os testes passando. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F05-AC01` | `R04` | `C01`, `C06` |
| `F05-AC02` | `R09`, `R10` | `C01`, `C02`, `C03`, `C04`, `C06` |
| `F05-AC03` | `R10` | `C01`, `C02`, `C06` |
| `F05-AC04` | `R13` | `C05`, `C06` |
| `CF-09` | `F02 → F05` (`R04`, `R13`) | `C01`, `C05`, `C06` |
| `CF-10` | `F03 → F05` (`R08`, `R09`, `R10`) | `C01`, `C02`, `C03`, `C04`, `C06` |
