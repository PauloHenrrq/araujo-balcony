# Mercadinho Araújo — Workspace Context

## Identidade do Projeto
- **Objetivo:** Ecossistema digital do Mercadinho Araújo: `apps/balcony` (Fiado Auditável + Extratos Mercado Pago/Nubank/PicPay) e futura `apps/landing` (Vitrine).
- **Tipo:** Next.js App Router (Monorepo) | **Foco:** Fast Delivery + Solid Architecture | **Tamanho:** Small | **Governança:** Continuous Flow
- **TypeScript:** Flexible TS (`strict: false`, `allowJs: true`) | **SOLID:** Core only (`src/core/`) | **Arquitetura:** Pragmatic / Feature-based
- **Explicação:** Didactic | **Crítica:** Standard | **Git Workflow:** Standard (atomic commits após `/gate`)
- **Obsidian Hub:** `/home/ph/workspace/notas/Projetos/MercadinhoAraujo/00 - Hub MercadinhoAraujo.md`

## Stack Ativa
- **Gerenciador de Pacotes & Scripts (Obrigatório):** **Bun** (`bun install`, `bun add`, `bun run` — `npm` proibido neste projeto)
- Next.js (App Router) + React + TypeScript (`Flexible TS`) + Tailwind CSS
- Supabase (`@supabase/supabase-js`, `@supabase/ssr`) — PostgreSQL + Auth fechado (Paulo Henrique & Ana Célia) + RLS
- Zod + Lucide React
- Vitest + ESLint + Prettier

## Estrutura de Pastas + Responsabilidades
- `apps/balcony/src/app/`: Rotas Next.js App Router (`/`, `/clientes`, `/clientes/novo`, `/clientes/[id]`, `/extrato`, `/importar`, `/login`), error boundaries (`error.tsx`, `global-error.tsx`) e Server Actions.
- `apps/balcony/src/components/`: Componentes de UI (Balcão thumb-zone com fitinha, Clientes/Cadastro, Extrato Digital com drawer de filtros, Conta/Baixa Mista, Importação JSON).
- `apps/balcony/src/core/`: Lógica pura de domínio financeiro (Ledger imutável, cálculo +5% Crédito, métodos unificados, busca fuzzy Damerau-Levenshtein, validação Zod).
- `apps/balcony/src/lib/`: Integração Supabase (`createServerClient`, `auth.ts`, `queries.ts`) e formatação temporal (`date.ts`).
- `apps/balcony/src/types/`: Definições de tipos TypeScript.
- `apps/landing/`: Reservado para a vitrine pós-Balcony.

## True North
- **Comece lendo:** `WORKSPACE.md` e `notas/Projetos/MercadinhoAraujo/Produto/PRD - Hub Balcony.md`.
- **Comece codando:** `apps/balcony/src/core/` (regras financeiras testáveis) -> `apps/balcony/src/lib/` -> `apps/balcony/src/app/`.

## Decisões Arquiteturais Travadas
1. **Pasta mãe única (`mercadinho-araujo`):** `apps/balcony` e `apps/landing` isolados em deploy, compartilhando contexto.
2. **Ledger Imutável (*append-only*):** Nenhuma deleção física; correções via estorno auditado com motivo obrigatório.
3. **Precisão Monetária:** Valores armazenados em centavos inteiros (`BIGINT`) no PostgreSQL e manipulados exclusivamente em inteiros no código.
4. **Regra do Crédito (+5%):** Taxa configurável aplicada sobre o valor abatido/vendido no Crédito, registrando `valor_abatido`, `acrescimo_credito` e `valor_bruto_maquininha`.
5. **Acesso Fechado:** Cadastro público desabilitado no Supabase; apenas Paulo Henrique e Ana Célia autenticados.
6. **Bun Obrigatório:** `npm` proibido; todo gerenciamento de dependências e execução de scripts usa exclusivamente **Bun** (`bun.lock`).

## Workflows Ativos
- `/po` (concluído) → `/init` (atual) → `gsd-plan-phase` → `/build` / `gsd-execute-phase` → `/gate` → `/commit` → `/log`

## Progress Log
<!-- LOG_START -->
- [2026-12-07] Projeto inicializado via `/init` (após `/chat` 5/5 tópicos e `/po` PRD aprovado) e vinculado ao Obsidian em `notas/Projetos/MercadinhoAraujo/`.
- [2026-12-07] Fase 1 concluída: migration SQL + RLS (`0001_initial_schema.sql`), domínio financeiro puro (`src/core/` com 11/11 testes Vitest), clientes `@supabase/ssr`, `src/proxy.ts` (Next.js 16) e `/login` fechado validados em `lint` e `build`.
- [2026-12-07] Hardening pós-auditoria (Playwright QA + Security Auditor): corrigido parser monetário (`"10.50,00"`), DDD 55 WhatsApp, duplicatas JSON, triggers SQL de estorno/append-only, Security Headers + `no-store`, revogação de operador ativo e UX/sanitização em `/login` (`12/12` Vitest + `5/5` Playwright PASS).
- [2026-12-07] Fase 1 commitada via `/gate` + `/commit` (6 commits atômicos em `main`) com migração obrigatória para Bun (`bun.lock`).
- [2026-12-07] Fase 2 (MVP 1 completo) implementada: migration `0002_rpc_operacoes_balcao.sql` (`rpc_registrar_baixa_fiado` com `FOR UPDATE` + `rpc_importar_saldos_iniciais`), helper único `auth.ts` (`React.cache`), Server Actions e telas mobile-first (`/`, `/clientes`, `/clientes/[id]`, `/importar`) com tokens semânticos de cor.
- [2026-12-08] Hardening pós-auditoria da Fase 2: corrigido zeramento de taxa vazia (`[A-01]`), modo `SALDO` no WhatsApp (`[A-02]`), validações Zod/RPC/duplicatas e sanitização de erros Postgres (`[A-03]`), auth-first nas páginas RSC (`[A-04]`), HSTS e ajustes de UI (`13/13` Vitest, `eslint` e `bun run build` PASS).
- [2026-12-08] Redesign UI/UX Light Mode (`balcony-light.canvas` + `UI-UX-REFERENCE.md`): fluxo em 2 passos com Barra-Resumo Sticky no mobile, toggle `Teclado celular` vs `Teclado grande`, layout 2 colunas com atalhos físicos no notebook, Baixa Mista em 2 linhas e tokens centralizados em `globals.css` (`13/13` Vitest, `eslint` e `bun run build` PASS).
- [2026-12-10] feat: Fluxo Balcão thumb-zone, Extrato Digital, Fiado inteligente e hardening
  - What: Reposicionada a calculadora para thumb-zone sem teclado nativo no Balcão, unificado `PIX`, adicionada criação rápida/busca fuzzy de clientes, rotas `/clientes/novo` e `/extrato`, quitação travada por item (`Pago!` + `Corrigir`) e migrations Supabase `0003`–`0007` (`14/14` Vitest, `eslint` e `next build` PASS).
  - Decisions: Ignorados `.kombai/` e `UI-UX-REFERENCE.md` no `.gitignore` local; removido `client.ts` não utilizado e endurecido RLS/auth/performance em banco e UI.
  - Workflows: `/review` (sub-agentes Segurança + Desempenho/SOLID), `/gate` (`🟡 RESSALVAS`, 0 FAILs), `/log`
  - Next: Executar commits atômicos via `/commit` e validar deploy em Vercel + Supabase.
- [2026-12-11] fix: Compensação de teclado mobile, enterKeyHint="done" e loading skeleton
  - What: Ajustado AppShell com visualViewport resize + blur em inputs fora de form, adicionado enterKeyHint="done" nos campos mobile e criado src/app/loading.tsx com prefetch na navegação (14/14 Vitest, eslint e next build PASS).
  - Workflows: /gate (🟢 LIBERADO), /log, /commit
  - Next: Publicação automática na Vercel após push em main.
- [2026-12-14] feat: Venda Direta com Dinheiro e calculadora com precedência (+, −, ×, ÷)
  - What: Adicionada migration `0008_venda_direta_dinheiro.sql`, suporte a `DINHEIRO` em Venda Direta (grade 2×2), calculadora estilo celular (`4×5` + fitinha abaixo) com precedência matemática (`×`/`÷` antes de `+`/`−`) e testes (`15/15` Vitest, `eslint` e `next build` PASS).
  - Workflows: QA sub-agente sem contexto (`bb1f9bc6`), `/log`, `/commit`
  - Next: Deploy automático na Vercel via `git push origin main`.
- [2026-12-14] style: Equalização de tamanho dos botões `+` e `=` na calculadora
  - What: Agrupados `+` e `=` em `col-start-4 row-start-3 row-span-3 flex flex-col gap-2` com `flex-1` em `BalcaoClient.tsx` (`15/15` Vitest, `eslint` e `next build` PASS).
  - Workflows: `/gate` (🟢 PASS), `/log`, `/commit`
  - Next: Deploy automático na Vercel via `git push origin main`.
<!-- LOG_END -->
