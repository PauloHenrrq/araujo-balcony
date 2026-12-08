# Phase 2 Plan — Operação Mobile-First no Balcão (`MVP 1 - Parte 2`)

**Objetivo:** Entregar todas as telas e ações operacionais do MVP 1 acopladas ao Supabase, prontas para uso diário no celular por Paulo Henrique e Ana Célia (revezando por turnos).

## Slices
1. **Slice 2.1 — Transações PostgreSQL & Auth Consolidado:**
   - `supabase/migrations/0002_rpc_operacoes_balcao.sql` (`rpc_registrar_baixa_fiado` com `FOR UPDATE`, `rpc_importar_saldos_iniciais` atômica).
   - `src/lib/supabase/auth.ts` (`getOperadorAtual` com `React.cache`).
2. **Slice 2.2 — Server Actions (`src/app/actions.ts`):**
   - Cadastro de cliente, lançamento de fiado com fitinha/`retirado_por`, venda direta digital (+5% Crédito), baixa mista/parcial via RPC, estorno auditado, importação JSON em lote via RPC e ajuste de taxa de crédito.
3. **Slice 2.3 — UI Mobile-First (CSS tokens semânticos):**
   - `/` (Calculadora com fitinha + encaminhamento Fiado / Venda Digital)
   - `/clientes` (Busca instantânea por apelido + cadastro rápido)
   - `/clientes/[id]` (Extrato imutável + Baixa Mista/Parcial + Estorno + `wa.me`)
   - `/importar` (Importador JSON com pré-visualização editável + Taxa de Crédito)
