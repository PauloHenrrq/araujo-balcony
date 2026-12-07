# Phase 1 Plan — Fundação de Dados, Auth Fechado & Core Financeiro

**Objetivo da Fase:** Colocar de pé a fundação transacional segura no Supabase, o login fechado dos 2 operadores (Paulo Henrique e Ana Célia, revezando por turnos) e 100% da lógica financeira pura em `src/core/` testada via Vitest antes de construir as telas do balcão.

---

## Slice 1.1 — Banco de Dados & Segurança (Supabase PostgreSQL + RLS)
- **Arquivo:** `apps/balcony/supabase/migrations/0001_initial_schema.sql`
- **Tabelas:**
  1. `operadores` (vinculada a `auth.users`, 2 registros: `Paulo Henrique` e `Ana Célia`)
  2. `configuracoes_operacionais` (`taxa_credito_pct NUMERIC(5,2) DEFAULT 5.00`)
  3. `clientes` (`id`, `apelido_balcao TEXT UNIQUE NOT NULL`, `nome_real TEXT`, `whatsapp TEXT`, `sem_whatsapp BOOLEAN DEFAULT FALSE`, `limite_credito_centavos BIGINT`, `created_at`)
  4. `movimentos_fiado` (*append-only*: `id`, `cliente_id`, `tipo` [`COMPRA`, `SALDO_INICIAL`, `ESTORNO`, `PAGAMENTO`], `valor_centavos BIGINT`, `historico_calculadora TEXT`, `retirado_por TEXT`, `estorno_de_id UUID`, `motivo_estorno TEXT`, `operador_id`, `created_at`)
  5. `pagamentos_detalhe` (`id`, `movimento_id`, `metodo` [`DINHEIRO`, `PIX_NUBANK`, `PIX_PICPAY`, `DEBITO`, `CREDITO`], `valor_abatido_centavos BIGINT`, `acrescimo_credito_centavos BIGINT`, `valor_maquininha_centavos BIGINT`)
  6. `vendas_diretas_digitais` (`id`, `metodo`, `valor_base_centavos BIGINT`, `acrescimo_credito_centavos BIGINT`, `valor_bruto_centavos BIGINT`, `historico_calculadora TEXT`, `operador_id`, `created_at`)
- **Travas:**
  - Política RLS em todas as tabelas permitindo acesso apenas a `auth.uid() IN (SELECT id FROM operadores)`.
  - Trigger/regra bloqueando `DELETE` em `movimentos_fiado`.

## Slice 1.2 — Core Financeiro Puro (`apps/balcony/src/core/`) + Vitest
- **Arquivos:**
  - `src/core/money.ts`: conversão segura reais ↔ centavos inteiros, formatação `BRL`.
  - `src/core/credito.ts`: cálculo determinístico de `+5%` configurável (`calcularParcelaCredito(valorAbatidoCentavos, taxaPct)`).
  - `src/core/ledger.ts`: cálculo de saldo por cliente, validação estrita de baixa (`totalAbatido <= saldoDevedor`), validação de estorno (motivo obrigatório + bloqueio de estorno duplicado).
  - `src/core/import-json.ts`: schema Zod estrito para o JSON do caderno (`apelido_balcao`, `saldo_centavos > 0`, `nome_real?`, `whatsapp?`, `observacao?`).
  - `src/core/__tests__/core.test.ts`: suíte Vitest cobrindo todos os cenários BDD de `US-03`, `US-05`, `US-06`, `US-07` e `US-08`.

## Slice 1.3 — Integração Supabase SSR & Auth Fechado (`apps/balcony/src/lib/` + `/login`)
- **Arquivos:**
  - `src/lib/supabase/client.ts` (`createBrowserClient`)
  - `src/lib/supabase/server.ts` (`createServerClient`)
  - `src/proxy.ts` / `middleware.ts` (proteção de rotas redirecionando não autenticados para `/login`, sem rota de `/signup`)
  - `src/app/login/page.tsx` (tela mobile-first limpa para login dos 2 operadores)

## Critérios de Verificação da Fase 1
1. `bun run test` (Vitest) passando 100% dos casos de centavos, `+5%` Crédito, baixa mista/parcial, bloqueio acima da dívida, estorno e validação JSON.
2. `bun run lint` e `bun run build` passando sem erros.
3. `/gate` aprovado antes do primeiro commit local.
