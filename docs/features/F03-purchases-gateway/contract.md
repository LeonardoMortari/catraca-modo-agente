# Contrato de Avaliação — F03: Motor de Compras, Concorrência, Gateway Simulado e Meus Ingressos

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`, modo simulado padrão com tempos reais de 2–5s e 30–40s).
- Organizador A e criação de participante novo pela interface/API.

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Como Organizador A, criar evento `E_DRAFT` (sem publicar) e, como Participante, tentar comprá-lo via `POST /api/events/:id/purchases`. | Compra recusada (`404 event_not_available`); nenhum ingresso criado. |
| **`C02`** | Criar conta nova de participante pela UI (`/register`), publicar evento `E1` (lotação 2, R$ 100,00) e comprar `E1` na vitrine com cartão `4000000000000001`. | Resposta imediata `202` (`pending`); em "Meus ingressos" aparece `pendente` com evento e código único; em até 5s (recarregando) muda para `confirmado`; vagas disponíveis cai para `1`. |
| **`C03`** | Tentar comprar com cartão inválido (`"123"`). | Rejeitado (`422 invalid_request`) antes de criar ingresso; vagas não mudam. |
| **`C04`** | Comprar a última vaga de `E1` com cartão `4000000000000004` (lento recusado, 30–40s). Antes de 30s, consultar vitrine e tentar nova compra com `...0001`. | Compra nasce `pending` e vagas disponíveis cai para `0`; vitrine exibe literalmente `Ingressos esgotados` e nova compra é recusada (`409 sold_out`). |
| **`C05`** | Passados 45 segundos do item `C04`, consultar "Meus ingressos" e a vitrine. | Ingresso do cartão `0004` muda para `recusado` (`declined`) e `E1` volta a ter `1` vaga disponível (permitindo nova compra). |
| **`C06`** | Como Organizador A, com 2 vagas ocupadas em `E1`, tentar reduzir lotação para `1`; depois alterar preço para `R$ 150,00` e lotação para `3` e efetuar nova compra. | Redução para `1` é rejeitada (`409`); aumento para `3` e preço `R$ 150,00` são aceitos; ingressos antigos mantêm `price_paid_cents = 10000` e o novo grava `15000`. |
| **`C07`** | Criar e publicar evento `E_CONC` (lotação 5) e disparar 30 compras simultâneas (ex.: `seq 30 \| xargs -P 30 ...`) contra `POST /api/events/:id/purchases`. Repetir em segundo evento novo `E_CONC2`. | Em ambas as rodadas: exatamente `5` respostas `202` e `25` respostas `409`; contagem de ingressos no banco é exatamente `5`. |
| **`C08`** | Executar `./scripts/gates.sh`. | Exit code `0` com todos os testes (`F01` + `F02` + `F03`, incluindo teste de concorrência) passando. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F03-AC01` | `R05` | `C02`, `C04`, `C05`, `C08` |
| `F03-AC02` | `R06` | `C02`, `C03`, `C08` |
| `F03-AC03` | `R07` | `C04`, `C08` |
| `F03-AC04` | `R07` | `C07`, `C08` |
| `F03-AC05` | `R05`, `R08` | `C02`, `C04`, `C05`, `C08` |
| `F03-AC06` | `R08` | `C04`, `C05`, `C08` |
| `F03-AC07` | `R03` | `C06`, `C08` |
| `F03-AC08` | `R03` | `C06`, `C08` |
| `F03-AC09` | `R09` | `C02`, `C05`, `C08` |
| `CF-03` | `F01 → F03` (`R06`, `R09`) | `C02`, `C08` |
| `CF-04` | `F02 → F03` (`R02`, `R06`) | `C01`, `C08` |
| `CF-05` | `F02 → F03` (`R03`, `R05`) | `C06`, `C08` |
