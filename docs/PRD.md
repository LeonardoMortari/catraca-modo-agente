# PRD — Catraca (MVP de Venda e Gestão de Ingressos)

> **Versão:** 1.0  
> **Data:** 2026-12-24  
> **Stack alvo:** Node.js LTS + TypeScript + Fastify + React/Vite + PostgreSQL 16 (Docker Compose, porta única para `$WEB` e `$API`)  
> **Fonte de verdade de comportamento:** Brief da fundadora (regras `R01` a `R13`, Gateway de pagamento simulado e Contrato fixo da API de parceiros)

---

## 1. Visão Geral do Produto

A **Catraca** é uma plataforma para venda e operação de ingressos de eventos pequenos (shows em bar, workshops e meetups). O produto atende quatro perfis:

- **Visitante:** sem login, navega na vitrine pública de eventos publicados.
- **Participante:** cria conta própria (`nome`, `e-mail`, `senha`), entra, sai, compra ingressos na vitrine e acompanha seus ingressos em **"Meus ingressos"**.
- **Organizador:** contas provisionadas exclusivamente pela seed (Organizador A e Organizador B); cria, edita, publica, cancela, faz check-in e acompanha o painel dos próprios eventos.
- **Parceiro:** sistema externo autenticado por chave (`X-Api-Key`) que lista eventos disponíveis, cria compras e consulta ingressos via API de parceiros (contrato fixo).

### 1.1. Domínio de Status do Ingresso

| Rótulo na Interface (PT-BR) | Valor na API | Quando se aplica |
|---|---|---|
| `pendente` | `pending` | Compra criada, aguardando resposta assíncrona do gateway |
| `confirmado` | `confirmed` | Gateway aprovou o pagamento |
| `recusado` | `declined` | Gateway recusou o pagamento (vaga liberada) |
| `cancelado` | `cancelled` | Estava `pending` quando o evento foi cancelado |
| `estornado` | `refunded` | Estava `confirmed` quando o evento foi cancelado |

> **Nota de domínio:** Ter passado pelo check-in **não** é um status; é um atributo booleano independente (`checkedIn` na API / `checked_in` no banco).

### 1.2. Gateway de Pagamento Simulado (Modo Padrão)

No modo padrão de execução (sem chaves reais), o número do cartão deve conter exatamente **16 dígitos** (`^\d{16}$`); fora disso, a compra é rejeitada antes da criação do ingresso.

| Final do Cartão | Resultado | Tempo de Resposta (padrão) |
|---|---|---|
| `0001` | Aprovado (`confirmed`) | 2 a 5 segundos |
| `0002` | Recusado (`declined`) | 2 a 5 segundos |
| `0003` | Aprovado (`confirmed`) | 30 a 40 segundos |
| `0004` | Recusado (`declined`) | 30 a 40 segundos |
| Qualquer outro final (16 dígitos) | Recusado (`declined`) | 2 a 5 segundos |

*(Atrasos podem ser sobrescritos via variáveis de ambiente exclusivamente na suíte de testes automatizados; o comando de subida padrão opera sempre nos intervalos acima.)*

### 1.3. Contrato Fixo da API de Parceiros

Todas as rotas abaixo exigem o cabeçalho `X-Api-Key` válido; ausente ou inválido retorna `401` com `{"error":"unauthorized"}`.

1. **`GET /api/partner/events`** → `200`: lista eventos publicados e não cancelados com `{ id, name, startsAt, priceCents, availableSeats }`.
2. **`POST /api/partner/events/{eventId}/purchases`** → body `{ buyerEmail, cardNumber }`:
   - Ordem estrita de validação após `X-Api-Key` (`401`):
     1. Corpo inválido (campo faltando, e-mail mal formado ou cartão sem 16 dígitos) → `422` `{"error":"invalid_request"}`
     2. Evento inexistente, em rascunho ou cancelado → `404` `{"error":"event_not_available"}`
     3. Sem vaga disponível → `409` `{"error":"sold_out"}`
   - Sucesso → `202` `{ ticketId, code, status: "pending" }`.
3. **`GET /api/partner/tickets/{ticketId}`** → consulta ingresso de **qualquer canal** (vitrine ou API):
   - Inexistente → `404` `{"error":"ticket_not_found"}`
   - Sucesso → `200` `{ ticketId, code, eventId, status, checkedIn }`.

---

## 2. Arquitetura de Features, Grafo de Dependências e Waves

O MVP é dividido em **7 features** organizadas em **5 waves**. A **Wave 4** executa **3 features independentes em paralelo** (`F04`, `F05` e `F06`), apoiadas nos contratos estáveis entregues pelas Waves 1 a 3. A **Wave 5** (`F07`) consolida o cancelamento irreversível integrando todas as fronteiras do sistema.

### 2.1. Mapa de Waves

| Wave | Execução | Features | Objetivo da Wave |
|---|---|---|---|
| **Wave 1** | Sequencial | `F01` | Base de identidade, contas da seed, sessão e controle de acesso por perfil. |
| **Wave 2** | Sequencial | `F02` | Ciclo de vida inicial de eventos (rascunho/publicado), isolamento por organizador e vitrine pública. |
| **Wave 3** | Sequencial | `F03` | Motor transacional de compras com garantia de lotação sob concorrência, gateway simulado, trava de redução de lotação e "Meus ingressos". |
| **Wave 4** | **Paralela (3 branches / PRs simultâneos)** | `F04`, `F05`, `F06` | Entregar em paralelo os três consumidores independentes do motor de compras: API de Parceiros (`F04`), Check-in (`F05`) e Painel de Métricas (`F06`). |
| **Wave 5** | Sequencial (integração final) | `F07` | Cancelamento irreversível de eventos, estorno/cancelamento imune a callback tardio e integração com vitrine, API, check-in e painel. |

### 2.2. Grafo de Dependências

```mermaid
flowchart TD
  F01["F01: Auth, Contas e Acesso"] --> F02["F02: Eventos e Vitrine"]
  F01 --> F03["F03: Compras, Concorrência e Gateway"]
  F02 --> F03
  F02 --> F04["F04: API de Parceiros"]
  F03 --> F04
  F02 --> F05["F05: Check-in de Ingressos"]
  F03 --> F05
  F02 --> F06["F06: Painel do Evento"]
  F03 --> F06
  F02 --> F07["F07: Cancelamento Irreversível"]
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

> **Nota sobre o paralelismo da Wave 4:** `F04`, `F05` e `F06` não dependem entre si porque `F03` já entrega o contrato completo da tabela/domínio de ingressos (`status`, `checked_in`, `price_paid_cents`, `code`, `event_id`) e do serviço de compra/cálculo de vagas.

---

## 3. Especificação das Features (Provides, Consumes e Critérios de Aceite)

---

### `F01` — Autenticação, Contas e Controle de Acesso

- **Wave:** 1
- **Regras do brief:** `R13`
- **Consumes:** Nenhuma (feature fundacional).
- **Provides:**
  - Tabela `users` (`id`, `name`, `email`, `password_hash`, `role: 'organizer' | 'participant'`) e seed idempotente criando Organizador A, Organizador B e Participante padrão.
  - Fluxo de cadastro de participante (nome, e-mail, senha), login e logout via cookie de sessão `HttpOnly`.
  - Telas web de login, cadastro de participante e barra de navegação com estado de autenticação e logout.
  - Middlewares/guards de backend (`getSessionUser`, `requireAuth`, `requireRole('organizer')`, `requireRole('participant')`) e proteção de rotas web da área `/organizer/*`.

#### Critérios de Aceite — `F01`

- **`F01-AC01`:** Participante consegue criar nova conta pela interface informando nome, e-mail único e senha, entrar, manter sessão autenticada e sair (logout).
- **`F01-AC02`:** Seed cria Organizador A, Organizador B e Participante padrão e pode ser reexecutada múltiplas vezes sem erro; todas as contas da seed conseguem fazer login.
- **`F01-AC03` (`R13`):** Participante autenticado e visitante deslogado não conseguem acessar a área de organizador (páginas `/organizer/*` nem endpoints `/api/organizer/*`), recebendo bloqueio/redirecionamento sem exposição de dados.
- **`F01-AC04` (`R13`):** Não existe cadastro público de conta com perfil `organizer` na interface nem na API; qualquer conta criada pelo produto nasce estritamente como `participant`.

---

### `F02` — Gestão de Eventos e Vitrine Pública

- **Wave:** 2
- **Regras do brief:** `R01`, `R02`, `R03`, `R04`, `R13`
- **Consumes:**
  - De `F01`: `users` (contas de organizadores da seed), `requireRole('organizer')`, `getSessionUser` e navegação autenticada.
- **Provides:**
  - Tabela `events` (`id`, `organizer_id`, `name`, `starts_at`, `location`, `capacity`, `price_cents`, `status: 'draft' | 'published' | 'cancelled'`, timestamps).
  - Endpoints e páginas da área do organizador: listagem dos próprios eventos, criação de evento (nasce `draft`), edição de evento, publicação (`draft → published`) e página de gestão com URL própria (`/organizer/events/:eventId`) com pontos de extensão para Check-in (`F05`), Painel (`F06`) e Cancelamento (`F07`).
  - Guard de ownership `requireEventOwner(eventId, organizerId)` garantindo isolamento estrito entre organizadores (`R13`).
  - Consulta compartilhada `listPublishedEvents()` e tela pública da **Vitrine** (acessível a visitantes, participantes e organizadores).

#### Critérios de Aceite — `F02`

- **`F02-AC01` (`R01`):** Organizador cria evento com nome, data/hora de início no futuro, local, lotação inteira `>= 1` e preço em reais `> 0` (armazenado em `price_cents`).
- **`F02-AC02` (`R01`):** Tentativa de criar ou editar evento com data/hora de início no passado, lotação `< 1` (ou não inteira) ou preço `<= 0` é rejeitada com erro de validação.
- **`F02-AC03` (`R02`):** Todo evento nasce com status `draft` (rascunho) e não aparece na vitrine pública nem em `listPublishedEvents()`.
- **`F02-AC04` (`R02`):** Ao publicar o evento (`draft → published`), ele passa a aparecer na vitrine pública (inclusive para visitantes deslogados).
- **`F02-AC05` (`R03`):** Organizador consegue editar nome, data futura, local, preço e aumentar lotação do evento.
- **`F02-AC06` (`R04`):** Cada evento possui página de gestão com endereço (URL) próprio (`/organizer/events/:eventId`), acessível pelo organizador dono para editar e publicar o evento.
- **`F02-AC07` (`R13`):** Na área de organizador, Organizador B não vê eventos do Organizador A na listagem e, ao abrir diretamente a URL `/organizer/events/:eventId` de um evento de A (ou chamar seus endpoints), não recebe nenhum dado do evento (nem nome, números ou ingressos).

---

### `F03` — Motor de Compras, Concorrência, Gateway Simulado e Meus Ingressos

- **Wave:** 3
- **Regras do brief:** `R03`, `R05`, `R06`, `R07`, `R08`, `R09`
- **Consumes:**
  - De `F01`: `requireRole('participant')` e identidade do participante autenticado.
  - De `F02`: tabela `events`, fluxo de edição de evento (para aplicar trava de redução de lotação) e tela da Vitrine (para exibir vagas, botão de compra ou `Ingressos esgotados`).
- **Provides:**
  - Tabelas `tickets` (`id`, `event_id`, `user_id` nullable, `buyer_email`, `code` UNIQUE, `status`, `price_paid_cents`, `checked_in` boolean default `false`, timestamps) e `payment_jobs` (fila persistida do gateway simulado).
  - Serviço transacional `PurchaseService.createPurchase({ eventId, userId, buyerEmail, cardNumber })` com lock pessimista `SELECT ... FOR UPDATE` na linha do evento, validação de cartão (16 dígitos), geração de código único, snapshot de `price_paid_cents` e resposta imediata em `pending`.
  - Função/serviço `SeatAvailabilityService.getAvailability(eventId)` implementando `R05` (`occupied = pending + confirmed`; `available = cancelled ? 0 : capacity - occupied`).
  - Worker assíncrono do gateway simulado (`0001`..`0004` + outros finais) com atualização condicional segura (`WHERE status = 'pending'`).
  - Regra de validação na edição de lotação em `events` sob lock `FOR UPDATE` (`newCapacity >= occupiedSeats`, `R03`).
  - UI de compra na vitrine (com texto literal `Ingressos esgotados` quando `availableSeats === 0`) e tela **"Meus ingressos"** exibindo evento, rótulo de status em português e código único.

#### Critérios de Aceite — `F03`

- **`F03-AC01` (`R05`):** Vagas ocupadas contabilizam ingressos `pending` + `confirmed`; vagas disponíveis são `lotação - ocupadas` (e `0` se o evento estiver cancelado).
- **`F03-AC02` (`R06`):** Compra pela vitrine exige 1 ingresso por operação, valida cartão com exatamente 16 dígitos antes de criar o ingresso, cria o ingresso em status `pending`, ocupa vaga imediatamente e responde sem aguardar o gateway.
- **`F03-AC03` (`R07`):** Quando não há vaga disponível, a vitrine exibe literalmente `Ingressos esgotados` (no lugar da compra ou na tentativa) e o serviço de compra recusa com erro de esgotado.
- **`F03-AC04` (`R07`):** Sob compras simultâneas (ex.: 30 requisições concorrentes para evento de lotação 5), o lock transacional garante que exatamente 5 ingressos sejam criados e 25 sejam recusados como esgotados; `ocupadas` nunca excede `lotação`.
- **`F03-AC05` (`R05`, `R08`):** Gateway simulado aprova cartão final `0001` em 2–5s (`confirmed`), recusa `0002` e outros finais em 2–5s (`declined`, liberando vaga), aprova `0003` em 30–40s (`confirmed`) e recusa `0004` em 30–40s (`declined`, liberando vaga).
- **`F03-AC06` (`R08`):** Enquanto uma compra com cartão `0004` aguarda resposta (durante os 30–40s), a vaga permanece ocupada; após a recusa, o status muda para `declined` e a vaga volta a ficar disponível.
- **`F03-AC07` (`R03`):** Tentativa de reduzir a lotação de um evento para valor menor que as vagas ocupadas atuais é rejeitada; aumentar a lotação é aceito.
- **`F03-AC08` (`R03`):** Cada ingresso persiste `price_paid_cents` com o preço vigente no momento da compra; alterar o preço do evento depois afeta apenas compras futuras.
- **`F03-AC09` (`R09`):** Cada ingresso recebe um código único; na tela **"Meus ingressos"**, o participante vê o evento, o rótulo do status (`pendente`, `confirmado`, `recusado`, `cancelado`, `estornado`) e o código de cada ingresso comprado.

---

### `F04` — API de Parceiros (Contrato Fixo)

- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R02`, `R05`, `R06`, `R07`, `R08`, `R09` + Contrato Fixo da API de Parceiros
- **Consumes:**
  - De `F02`: `listPublishedEvents()` e dados de eventos (`id`, `name`, `starts_at`, `price_cents`, `status`).
  - De `F03`: `PurchaseService.createPurchase`, `SeatAvailabilityService.getAvailability` e leitura da tabela `tickets` (de qualquer canal).
- **Provides:**
  - Middleware de autenticação `requirePartnerApiKey` validando o cabeçalho `X-Api-Key` (`401 {"error":"unauthorized"}`).
  - Rotas fixas:
    - `GET /api/partner/events`
    - `POST /api/partner/events/{eventId}/purchases`
    - `GET /api/partner/tickets/{ticketId}`

#### Critérios de Aceite — `F04`

- **`F04-AC01`:** Sem o cabeçalho `X-Api-Key` ou com chave inválida, todas as 3 rotas de `/api/partner/*` respondem `401` com `{"error":"unauthorized"}`.
- **`F04-AC02` (`R02`, `R05`):** `GET /api/partner/events` retorna `200` com array JSON contendo somente eventos publicados e não cancelados, com campos exatos `id`, `name`, `startsAt`, `priceCents` e `availableSeats`.
- **`F04-AC03` (`R06`):** `POST /api/partner/events/{eventId}/purchases` valida erros na ordem exata após a chave: corpo inválido (campo faltando, e-mail mal formado ou cartão ≠ 16 dígitos) → `422 {"error":"invalid_request"}`; evento inexistente/rascunho/cancelado → `404 {"error":"event_not_available"}`; sem vaga → `409 {"error":"sold_out"}`; sucesso → `202` com `{ ticketId, code, status: "pending" }`.
- **`F04-AC04` (`R07`):** Em duas rodadas independentes com eventos novos de lotação 5, 30 chamadas simultâneas a `POST /api/partner/events/{eventId}/purchases` resultam em exatamente 5 respostas `202` e 25 respostas `409` (`sold_out`).
- **`F04-AC05` (`R09`):** `GET /api/partner/tickets/{ticketId}` retorna `200` com `{ ticketId, code, eventId, status, checkedIn }` para ingressos de qualquer canal (API ou vitrine), e `404 {"error":"ticket_not_found"}` para ID inexistente.

---

### `F05` — Check-in de Ingressos

- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R04`, `R09`, `R10`, `R13`
- **Consumes:**
  - De `F02`: página de gestão do evento (`/organizer/events/:eventId`) e guard `requireEventOwner`.
  - De `F03`: tabela `tickets` (campos `code`, `event_id`, `status`, `checked_in`).
- **Provides:**
  - Endpoint `POST /api/organizer/events/:eventId/checkin` (protegido por `requireEventOwner`) e seção de check-in na página de gestão do evento.
  - Validação atômica de check-in seguindo a ordem exata de precedência de `R10`, atualizando `tickets.checked_in = true` apenas quando liberado.

#### Critérios de Aceite — `F05`

- **`F05-AC01` (`R04`):** A página de gestão do evento exibe o formulário de check-in onde o organizador informa o código do ingresso e visualiza a mensagem resultante.
- **`F05-AC02` (`R09`, `R10`):** O check-in avalia exatamente nesta ordem e retorna as mensagens literais:
  1. Código não existe ou pertence a outro evento → `Ingresso inválido para este evento`
  2. Evento está cancelado → `Evento cancelado`
  3. Ingresso não está `confirmed` (`pending`, `declined`, `cancelled`, `refunded`) → `Ingresso não confirmado`
  4. Ingresso já tem `checkedIn = true` → `Ingresso já utilizado`
  5. Nenhuma das anteriores → marca `checkedIn = true` e exibe `Entrada liberada`
- **`F05-AC03` (`R10`):** Check-in bem-sucedido marca `checked_in = true` de forma atômica, garantindo que uma segunda tentativa com o mesmo código exiba `Ingresso já utilizado` e não altere o status `confirmed` do ingresso.
- **`F05-AC04` (`R13`):** Apenas o organizador dono do evento consegue acionar o endpoint/interface de check-in daquele evento; outro organizador, participante ou visitante são bloqueados.

---

### `F06` — Painel de Métricas do Evento

- **Wave:** 4 *(Paralela)*
- **Regras do brief:** `R04`, `R05`, `R12`, `R13`
- **Consumes:**
  - De `F02`: página de gestão do evento (`/organizer/events/:eventId`), tabela `events` e guard `requireEventOwner`.
  - De `F03`: tabela `tickets` (`status`, `checked_in`, `price_paid_cents`) e `SeatAvailabilityService.getAvailability`.
- **Provides:**
  - Endpoint `GET /api/organizer/events/:eventId/dashboard` (protegido por `requireEventOwner`) e componente de Painel renderizado na página de gestão do evento com os 6 indicadores obrigatórios de `R12`.

#### Critérios de Aceite — `F06`

- **`F06-AC01` (`R04`, `R12`):** A página de gestão do evento exibe o painel contendo os 6 indicadores: **Confirmados**, **Pendentes**, **Check-ins**, **Vagas disponíveis**, **Receita** (em reais formatados, ex.: `R$ 350,00`) e **Estornados**.
- **`F06-AC02` (`R05`, `R12`):** Cada indicador segue a definição exata:
  - Confirmados = contagem de `status = 'confirmed'` (inclusive os que já fizeram check-in)
  - Pendentes = contagem de `status = 'pending'`
  - Check-ins = contagem de `status = 'confirmed' AND checked_in = true`
  - Vagas disponíveis = conforme `R05` (`0` quando cancelado)
  - Receita = soma de `price_paid_cents` dos ingressos com `status = 'confirmed'` (nunca soma `refunded`, `pending`, `declined` ou `cancelled`)
  - Estornados = contagem de `status = 'refunded'`
- **`F06-AC03` (`R12`):** O painel soma igualmente vendas da vitrine e vendas da API de parceiros, refletindo o preço vigente no momento de cada compra (ex.: 2 ingressos a R$ 100,00 + 1 ingresso após reajuste a R$ 150,00 = Receita `R$ 350,00`).
- **`F06-AC04` (`R13`):** O endpoint e a exibição do painel respeitam `requireEventOwner`; outro organizador, participante ou visitante nunca veem métricas do evento.

---

### `F07` — Cancelamento Irreversível de Evento

- **Wave:** 5 *(Integração Cross-Cutting)*
- **Regras do brief:** `R02`, `R04`, `R05`, `R10`, `R11`, `R12`, `R13`
- **Consumes:**
  - De `F02`: tabela `events`, páginas/endpoints de vitrine, edição, publicação e gestão (`requireEventOwner`).
  - De `F03`: tabela `tickets`, `PurchaseService`, `SeatAvailabilityService`, worker do gateway simulado e "Meus ingressos".
  - De `F04`: rotas `/api/partner/events`, `/api/partner/events/{eventId}/purchases` e `/api/partner/tickets/{ticketId}`.
  - De `F05`: interface e endpoint de check-in na página de gestão.
  - De `F06`: painel de métricas na página de gestão.
- **Provides:**
  - Endpoint `POST /api/organizer/events/:eventId/cancel` (protegido por `requireEventOwner`) e ação de cancelar na página de gestão para eventos publicados.
  - Transação atômica com `SELECT ... FOR UPDATE` no evento que marca `events.status = 'cancelled'`, converte `confirmed → refunded` e `pending → cancelled` em menos de 10s e impede qualquer transição futura pelo gateway ou por edição/republicação.

#### Critérios de Aceite — `F07`

- **`F07-AC01` (`R11`, `R13`):** Somente o organizador dono pode cancelar um evento publicado pela página de gestão; o cancelamento é irreversível.
- **`F07-AC02` (`R02`, `R11`):** Evento cancelado sai imediatamente da vitrine pública, não aceita mais compras e não pode ser editado nem republicado (controles de edição desabilitados/ocultos na gestão e bloqueados no backend).
- **`F07-AC03` (`R05`, `R11`):** Em até 10 segundos após o cancelamento, ingressos `confirmed` passam a `refunded`, ingressos `pending` passam a `cancelled` e vagas disponíveis passam a `0`.
- **`F07-AC04` (`R11`):** Resposta do gateway simulado que chegue após o cancelamento (ex.: cartão `0003` ou `0004` completando após 30–40s) não altera o status de nenhum ingresso (`cancelled` permanece `cancelled`; `refunded` permanece `refunded`).
- **`F07-AC05` (`R10`, `R11`):** Na página de gestão de evento cancelado, o check-in exibe `Evento cancelado` (no lugar do campo ou ao validar ingresso do evento) e nunca libera entrada.

---

## 4. Critérios de Aceite Cross-Feature (Cobertura 100% do Grafo de Dependências)

Cada dependência declarada no grafo da Seção 2.2 possui pelo menos um critério abaixo comprovando que o artefato provido pela feature origem funciona integrado na feature consumidora.

| ID | Dependência (Provedor → Consumidor) | Regras | Critério de Aceite Cross-Feature | Coberto no Contrato de |
|---|---|---|---|---|
| **`CF-01`** | `F01 → F02` | `R13` | Sessão de organizador criada por `F01` autentica criação, edição e publicação em `F02`; participante e visitante de `F01` são bloqueados em todas as telas e endpoints de organizador de `F02`. | `F02` |
| **`CF-02`** | `F01 → F02` | `R04`, `R13` | Organizador B (seed de `F01`) não vê eventos do Organizador A na listagem de `F02` e, ao abrir diretamente a URL `/organizer/events/:id` de um evento de A, nenhum dado do evento é exibido. | `F02` |
| **`CF-03`** | `F01 → F03` | `R06`, `R09` | Participante recém-cadastrado via `F01` consegue comprar ingresso na vitrine de `F03` e vê apenas seus próprios ingressos em "Meus ingressos" com evento, rótulo de status e código único. | `F03` |
| **`CF-04`** | `F02 → F03` | `R02`, `R06` | Evento em `draft` criado em `F02` não pode ser comprado em `F03`; somente após publicado em `F02` a vitrine e o motor de `F03` aceitam compras. | `F03` |
| **`CF-05`** | `F02 → F03` | `R03`, `R05` | Edição de evento em `F02` consulta vagas ocupadas de `F03`: reduzir lotação abaixo de `pending + confirmed` é rejeitado, aumentar é aceito e mudar o preço preserva o `price_paid_cents` dos ingressos já comprados em `F03`. | `F03` |
| **`CF-06`** | `F02 → F04` | `R02` | Evento criado como rascunho em `F02` fica fora de `GET /api/partner/events` em `F04` e retorna `404 event_not_available` em `POST /purchases`; ao ser publicado em `F02`, passa a aparecer em `GET /api/partner/events` com `priceCents` e `availableSeats`. | `F04` |
| **`CF-07`** | `F03 → F04` | `R05`, `R06`, `R07`, `R08` | Compras via `POST /api/partner/events/{id}/purchases` (`F04`) compartilham o lock transacional e o gateway simulado de `F03`: ocupam vaga imediata (esgotando a vitrine com `Ingressos esgotados`), liberam vaga quando `0004` é recusado e mantêm exatamente 5x `202` e 25x `409` sob 30 compras simultâneas. | `F04` |
| **`CF-08`** | `F03 → F04` | `R06`, `R09` | Ingresso comprado pela vitrine em `F03` é consultável via `GET /api/partner/tickets/{ticketId}` em `F04` retornando o mesmo `code`, `eventId`, `status` e `checkedIn`. | `F04` |
| **`CF-09`** | `F02 → F05` | `R04`, `R13` | O check-in de `F05` opera na página de gestão provida por `F02` e herda `requireEventOwner`, impedindo que Organizador B, participante ou visitante executem check-in em evento de Organizador A. | `F05` |
| **`CF-10`** | `F03 → F05` | `R08`, `R09`, `R10` | Códigos de ingressos gerados por `F03` (tanto pela vitrine quanto pela API de parceiros) são validados em `F05` na ordem exata de `R10`: `confirmed` libera entrada e marca `checkedIn = true` (visível depois em `GET /api/partner/tickets/{id}`), segunda tentativa retorna `Ingresso já utilizado`, `pending`/`declined` retorna `Ingresso não confirmado` e código de evento de outro organizador retorna `Ingresso inválido para este evento`. | `F05` |
| **`CF-11`** | `F02 → F06` | `R04`, `R12`, `R13` | O painel de `F06` é renderizado na página de gestão de `F02` somente para o organizador dono, refletindo alterações válidas de lotação e preço feitas em `F02`. | `F06` |
| **`CF-12`** | `F03 → F06` | `R03`, `R05`, `R12` | O painel de `F06` agrega ingressos criados via `F03` (vitrine e API), refletindo transições do gateway (`pending` → `confirmed`/`declined`), `Check-ins` realizados (`checked_in = true`) e `Receita` calculada com o `price_paid_cents` vigente no momento de cada compra. | `F06` |
| **`CF-13`** | `F02 → F07` | `R02`, `R04`, `R11`, `R13` | Cancelar evento publicado em `F07` (somente pelo dono) remove o evento da vitrine de `F02` e bloqueia edição e republicação na página de gestão e nos endpoints de `F02`. | `F07` |
| **`CF-14`** | `F03 → F07` | `R05`, `R08`, `R09`, `R11` | Cancelar evento em `F07` converte em até 10s ingressos `confirmed` de `F03` em `refunded` e `pending` em `cancelled`, zera vagas disponíveis de `R05`, impede que resposta tardia do gateway (`0003`/`0004` após 30–40s) altere o status e exibe `estornado`/`cancelado` em "Meus ingressos". | `F07` |
| **`CF-15`** | `F04 → F07` | `R02`, `R11` | Após cancelamento em `F07`, o evento sai de `GET /api/partner/events`, compras via `POST /api/partner/events/{id}/purchases` retornam `404 {"error":"event_not_available"}` e `GET /api/partner/tickets/{id}` reflete `refunded`/`cancelled` inclusive após 45s. | `F07` |
| **`CF-16`** | `F05 → F07` | `R10`, `R11` | Após cancelamento em `F07`, o check-in em `F05` para ingresso do evento cancelado exibe `Evento cancelado` (ou exibe a mensagem no lugar do campo), nunca retornando `Entrada liberada` nem `Ingresso não confirmado` para ingresso estornado do evento cancelado. | `F07` |
| **`CF-17`** | `F06 → F07` | `R05`, `R11`, `R12` | Após cancelamento em `F07`, o painel de `F06` exibe `Confirmados: 0`, `Pendentes: 0`, `Check-ins: 0`, `Vagas disponíveis: 0`, `Receita: R$ 0,00` e `Estornados` igual ao total de ingressos anteriormente confirmados. | `F07` |

---

## 5. Matriz de Rastreabilidade das Regras do Brief (`R01` a `R13`)

| Regra | Resumo | Features | Critérios no PRD |
|---|---|---|---|
| **`R01`** | Campos do evento, lotação ≥ 1, preço > 0, data futura ao criar e editar | `F02` | `F02-AC01`, `F02-AC02` |
| **`R02`** | Nasce rascunho; só publicado e não cancelado aparece na vitrine/API e vende | `F02`, `F04`, `F07` | `F02-AC03`, `F02-AC04`, `F04-AC02`, `F07-AC02`, `CF-04`, `CF-06`, `CF-13`, `CF-15` |
| **`R03`** | Lotação nunca < vagas ocupadas; mudança de preço só vale para compras futuras | `F02`, `F03`, `F06` | `F02-AC05`, `F03-AC07`, `F03-AC08`, `CF-05`, `CF-12` |
| **`R04`** | Página de gestão por evento com URL própria (editar, publicar, cancelar, check-in, painel) | `F02`, `F05`, `F06`, `F07` | `F02-AC06`, `F05-AC01`, `F06-AC01`, `CF-02`, `CF-09`, `CF-11`, `CF-13` |
| **`R05`** | Ocupadas = `pending + confirmed`; disponíveis = `lotação - ocupadas` (`0` se cancelado) | `F03`, `F04`, `F06`, `F07` | `F03-AC01`, `F03-AC05`, `F04-AC02`, `F06-AC02`, `F07-AC03`, `CF-05`, `CF-07`, `CF-12`, `CF-14`, `CF-17` |
| **`R06`** | 1 ingresso por compra (vitrine/API), nasce `pending`, ocupa vaga e responde sem esperar gateway | `F03`, `F04` | `F03-AC02`, `F04-AC03`, `CF-03`, `CF-04`, `CF-07`, `CF-08` |
| **`R07`** | Sem vaga: vitrine exibe `Ingressos esgotados`, API responde `409 sold_out`; nunca excede lotação sob concorrência | `F03`, `F04` | `F03-AC03`, `F03-AC04`, `F04-AC04`, `CF-07` |
| **`R08`** | Gateway aprova → `confirmed`; recusa → `declined` e libera vaga | `F03`, `F04`, `F07` | `F03-AC05`, `F03-AC06`, `CF-07`, `CF-10`, `CF-14` |
| **`R09`** | Código único por ingresso; "Meus ingressos" mostra evento, status e código | `F03`, `F04`, `F05` | `F03-AC09`, `F04-AC05`, `F05-AC02`, `CF-03`, `CF-08`, `CF-10`, `CF-14` |
| **`R10`** | Check-in na página de gestão com 5 mensagens literais na ordem exata de precedência | `F05`, `F07` | `F05-AC02`, `F05-AC03`, `F07-AC05`, `CF-10`, `CF-16` |
| **`R11`** | Cancelamento irreversível; sai da vitrine/API, bloqueia edição/venda; estorna/cancela em ≤10s; imune a callback tardio | `F07` | `F07-AC01`..`F07-AC05`, `CF-13`..`CF-17` |
| **`R12`** | Painel do evento (Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita histórica, Estornados) somando vitrine e API | `F06`, `F07` | `F06-AC01`, `F06-AC02`, `F06-AC03`, `CF-11`, `CF-12`, `CF-17` |
| **`R13`** | Isolamento estrito na área de organizador (lista e URL direta); participante e visitante não acessam | `F01`, `F02`, `F05`, `F06`, `F07` | `F01-AC03`, `F01-AC04`, `F02-AC07`, `F05-AC04`, `F06-AC04`, `F07-AC01`, `CF-01`, `CF-02`, `CF-09`, `CF-11`, `CF-13` |

---

## 6. Fora de Escopo

Os itens abaixo estão explicitamente **fora do escopo** deste MVP e não devem ser implementados:

- Deploy em nuvem ou qualquer ambiente além da execução local via Docker.
- Integração com gateway de pagamento real, envio de e-mails ou notificações (push/SMS/webhook externo).
- Aplicativo mobile e refinamento visual/design avançado (basta interface web clara e funcional).
- Cadastro público de contas de organizador pelo produto (organizadores vêm exclusivamente da seed).
- Compra de múltiplos ingressos em uma única operação, mapa de assentos, cancelamento de ingresso pelo participante ou transferência de ingresso entre participantes.
- Atualização em tempo real via WebSockets/SSE (recarregar a página para consultar status atualizado é suficiente).
- Tratamento avançado de fusos horários (padronização interna em ISO-8601 UTC / fuso único da aplicação é suficiente).
