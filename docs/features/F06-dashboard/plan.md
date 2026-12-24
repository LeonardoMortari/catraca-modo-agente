# Plano de Implementação — F06: Painel de Métricas do Evento

1. **Serviço de métricas (`src/modules/dashboard/dashboard.service.ts`):** query agregada com as definições exatas de `R05` e `R12`.
2. **Rotas (`src/modules/dashboard/dashboard.routes.ts`):** `GET /api/organizer/events/:eventId/dashboard` protegido por `requireEventOwner`.
3. **Registrar rotas em `src/app.ts`.**
4. **Frontend (`web/src/components/DashboardSection.tsx`):** exibir os 6 indicadores formatados (Receita em `R$ X,XX`) e plugar no slot do painel na `OrganizerEventManagePage.tsx`.
5. **Testes automatizados (`tests/f06-dashboard.test.ts`):**
   - Soma unificada de vendas da vitrine + vendas externas (`user_id = NULL`).
   - Cálculo de receita com mudança de preço (`R$ 100` + `R$ 100` + `R$ 150` = `R$ 350,00`, `CF-12`).
   - Inclusão de ingressos `checked_in = true` tanto em `Confirmados` quanto em `Check-ins` (`R12`).
   - Exclusão de `pending`, `declined`, `cancelled` e `refunded` da `Receita`; contagem exata de `Estornados` e `Vagas disponíveis = 0` quando cancelado.
   - Isolamento `R13` (`CF-11`): Organizador B, participante e visitante bloqueados.
6. **Validação:** `./scripts/gates.sh` e `./scripts/up.sh` antes do Avaliador Independente.
