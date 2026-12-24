# Contrato de Avaliação — F04: API de Parceiros (Contrato Fixo)

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`).
- Chave de parceiro padrão: `KEY="catraca-partner-key-2026"`.
- Organizador A (`org-a@catraca.local` / `Catraca123!`) e Participante da seed.

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Chamar `GET /api/partner/events`, `POST /api/partner/events/evt_x/purchases` e `GET /api/partner/tickets/tkt_x` sem cabeçalho `X-Api-Key` e depois com `X-Api-Key: chave-errada`. | Todas as 6 chamadas retornam `401` com `{"error":"unauthorized"}`. |
| **`C02`** | Como Organizador A, criar evento `E1` (lotação 2, R$ 100,00) em rascunho; chamar `GET /api/partner/events` e tentar `POST /api/partner/events/$E1/purchases`; depois publicar `E1` e chamar `GET /api/partner/events`. | Em rascunho: `E1` não aparece na listagem e compra retorna `404 {"error":"event_not_available"}`. Publicado: aparece com `id`, `name`, `startsAt`, `priceCents: 10000`, `availableSeats: 2`. |
| **`C03`** | Enviar `POST /api/partner/events/evt_inexistente/purchases` com `"cardNumber":"123"` (ou e-mail inválido / campo faltando), depois com payload válido para `evt_inexistente`, e consultar `GET /api/partner/tickets/tkt_inexistente`. | Payload inválido retorna `422 {"error":"invalid_request"}` (antes de checar o evento!); evento inexistente com payload válido retorna `404 {"error":"event_not_available"}`; ticket inexistente retorna `404 {"error":"ticket_not_found"}`. |
| **`C04`** | Comprar `E1` pela vitrine com participante (`...0001`, ingresso `T1`) e consultar `GET /api/partner/tickets/$T1`. Depois comprar a segunda vaga pela API com `...0004` (`T2`), verificar `availableSeats: 0`, tentar 3ª compra pela API (`...0001`) e verificar vitrine; após 45s consultar `GET /api/partner/tickets/$T2` e `GET /api/partner/events`. | `T1` comprado na vitrine retorna `200` com `ticketId`, `code`, `eventId`, `status: "confirmed"`, `checkedIn: false`. `T2` retorna `202 pending` e zera `availableSeats`; 3ª compra retorna `409 {"error":"sold_out"}` e vitrine mostra `Ingressos esgotados`; após 45s `T2` está `declined` e `E1` volta a `availableSeats: 1`. |
| **`C05`** | Criar e publicar `E4` (lotação 5) e disparar 30 compras simultâneas via `seq 30 \| xargs -P 30 -I{} curl ... POST $API/api/partner/events/$E4/purchases`. Repetir com evento novo `E5`. | Em `E4` e `E5`, saída exata: `5` respostas `202` e `25` respostas `409`; após 5s, todos os 5 ingressos ficam `confirmed` e `availableSeats` é `0`. |
| **`C06`** | Executar `./scripts/gates.sh`. | Exit code `0` com todos os testes passando. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F04-AC01` | — | `C01`, `C06` |
| `F04-AC02` | `R02`, `R05` | `C02`, `C06` |
| `F04-AC03` | `R06` | `C02`, `C03`, `C04`, `C06` |
| `F04-AC04` | `R07` | `C05`, `C06` |
| `F04-AC05` | `R09` | `C03`, `C04`, `C06` |
| `CF-06` | `F02 → F04` (`R02`) | `C02`, `C06` |
| `CF-07` | `F03 → F04` (`R05`, `R06`, `R07`, `R08`) | `C04`, `C05`, `C06` |
| `CF-08` | `F03 → F04` (`R06`, `R09`) | `C04`, `C06` |
