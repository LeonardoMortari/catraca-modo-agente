# Contrato de Avaliação — F07: Cancelamento Irreversível de Evento

## Pré-requisitos de Ambiente

- Ambiente no ar via `./scripts/up.sh` (`$WEB = $API = http://localhost:3000`, modo simulado padrão).
- Organizador A, Organizador B, Participante da seed e `KEY="catraca-partner-key-2026"`.

## Itens Verificáveis

| ID | O que exercitar | Efeito observável esperado |
|---|---|---|
| **`C01`** | Como Organizador A, criar e publicar `E3` (lotação 5, R$ 50,00). Comprar pela API com cartão `4000000000000003` (`T5`, lento aprovado 30–40s) e logo depois com `4000000000000001` (`T6`, código `C6`) e também 1 ingresso pela vitrine com Participante (`...0001`, `T7`). Esperar `T6` e `T7` ficarem `confirmed` e, **antes de completar 30s da compra de `T5`**, cancelar `E3` pela página de gestão. | Cancelamento retorna `200`; `E3` sai imediatamente da vitrine e de `GET /api/partner/events`; em até 10s, `GET /api/partner/tickets/$T6` está `refunded`, `GET /api/partner/tickets/$T5` está `cancelled` e em "Meus ingressos" `T7` aparece `estornado`. |
| **`C02`** | Tentar comprar `E3` pela API (`POST /api/partner/events/$E3/purchases`), tentar editar `E3` (`PUT /api/organizer/events/$E3`) e tentar republicar `E3` (`POST /api/organizer/events/$E3/publish`); verificar a página de gestão `/organizer/events/$E3`. | Compra pela API retorna `404 {"error":"event_not_available"}`; edição e republicação retornam erro (`409`); página de gestão não permite editar nem republicar `E3`. |
| **`C03`** | Passados **45 segundos** da compra de `T5` (cartão `...0003`), consultar novamente `GET /api/partner/tickets/$T5` e `GET /api/partner/tickets/$T6`. | `T5` **continua `cancelled`** (callback tardio do gateway não alterou o status) e `T6` continua `refunded`. |
| **`C04`** | No check-in de `E3` (página de gestão ou `POST /api/organizer/events/$E3/checkin`), testar código `C6` (ingresso do evento cancelado). | Exibe literalmente `Evento cancelado` (ou a mensagem `Evento cancelado` aparece no lugar do campo de check-in); nunca retorna `Entrada liberada` nem `Ingresso não confirmado`. |
| **`C05`** | Consultar o painel de `E3` na página de gestão e via `GET /api/organizer/events/$E3/dashboard`. | Painel exibe exatamente: `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` (`revenueCents: 0`) e `Estornados: 2` (ou `1` se testado apenas com `T6`, igual ao total de ingressos anteriormente confirmados). |
| **`C06`** | Como Organizador B, Participante e Visitante, tentar chamar `POST /api/organizer/events/$E_PUB/cancel` em um evento publicado de Organizador A. | Bloqueado (`404` para Org B, `403` para Participante, `401` para Visitante); evento de A continua publicado. |
| **`C07`** | Executar `./scripts/gates.sh`. | Exit code `0` com toda a suíte (`F01` a `F07`) passando. |

## Mapeamento PRD → Contrato

| Critério do PRD | Regras / Dependência | Itens do Contrato |
|---|---|---|
| `F07-AC01` | `R11`, `R13` | `C01`, `C06`, `C07` |
| `F07-AC02` | `R02`, `R11` | `C01`, `C02`, `C07` |
| `F07-AC03` | `R05`, `R11` | `C01`, `C05`, `C07` |
| `F07-AC04` | `R11` | `C03`, `C07` |
| `F07-AC05` | `R10`, `R11` | `C04`, `C07` |
| `CF-13` | `F02 → F07` (`R02`, `R04`, `R11`, `R13`) | `C01`, `C02`, `C06`, `C07` |
| `CF-14` | `F03 → F07` (`R05`, `R08`, `R09`, `R11`) | `C01`, `C03`, `C05`, `C07` |
| `CF-15` | `F04 → F07` (`R02`, `R11`) | `C01`, `C02`, `C03`, `C07` |
| `CF-16` | `F05 → F07` (`R10`, `R11`) | `C04`, `C07` |
| `CF-17` | `F06 → F07` (`R05`, `R11`, `R12`) | `C05`, `C07` |
