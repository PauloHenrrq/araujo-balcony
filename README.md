# Mercadinho Araújo — Ecossistema Digital

> Hub modular para gestão de fiado auditável, conciliação de extratos digitais e futura vitrine do Mercadinho Araújo.

## Contexto do Projeto
- **Tipo:** Monorepo Next.js App Router + Supabase | **Foco:** Fast Delivery + Solid Architecture | **Tamanho:** Small | **Governança:** Continuous Flow
- **TypeScript:** Flexible TS (`strict: false`, `allowJs: true`)
- **SOLID:** Core only (`src/core/`) | **Arquitetura:** Pragmatic / Feature-based | **Explicação:** Didactic | **Crítica:** Standard
- **Git Workflow:** Standard (commits atômicos por arquivo, sempre após `/gate`)
- **Obsidian Hub:** `/home/ph/workspace/notas/Projetos/MercadinhoAraujo/00 - Hub MercadinhoAraujo.md`

## Stack Principal
- **Runtime / Gerenciador de Pacotes (Obrigatório):** **Bun** (`bun.lock` — `npm` estritamente proibido neste projeto)
- **Frontend / Fullstack:** Next.js (App Router), React, TypeScript (`Flexible TS`), Tailwind CSS
- **Banco & Auth:** Supabase (PostgreSQL + Auth fechado para 2 operadores + RLS)
- **Validação & UI:** Zod, Lucide Icons
- **Qualidade & Testes:** ESLint, Prettier, Vitest

## Estrutura de Pastas
```text
mercadinho-araujo/
├── README.md                  # Este guia (True North e visão geral)
├── WORKSPACE.md               # Contexto vivo do projeto, convenções e log
├── .gitignore
└── apps/
    ├── balcony/               # App principal (Fiado Auditável + Extratos)
    │   ├── src/app/           # Rotas Next.js App Router e Server Actions
    │   ├── src/components/    # Componentes mobile-first (Calculadora, Balcão)
    │   ├── src/core/          # Regras puras (Ledger, Crédito +5%, Schema JSON)
    │   ├── src/lib/           # Clientes Supabase (browser/server/middleware)
    │   └── src/types/         # Tipos compartilhados (Flexible TS)
    └── landing/               # Vitrine / Landing Page (pós-Balcony)
```

## True North — Por Onde Começar
- **Comece lendo:** `WORKSPACE.md` (convenções, decisões e histórico) e `notas/Projetos/MercadinhoAraujo/Produto/PRD - Hub Balcony.md` (requisitos e critérios BDD).
- **Comece codando:** `apps/balcony/src/core/` (regras puras do Ledger e cálculo de +5% no Crédito) antes de ligar às telas em `apps/balcony/src/app/`.
- **Ordem recomendada:**
  1. Schema SQL + políticas RLS no Supabase
  2. `apps/balcony/src/lib/` (clientes Supabase SSR/Browser)
  3. `apps/balcony/src/core/` (Ledger, Crédito +5%, Schema JSON + testes Vitest)
  4. `apps/balcony/src/app/` e `src/components/` (fluxo mobile-first do balcão)

## Getting Started
```bash
cd apps/balcony
bun install
cp .env.example .env.local   # preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY
bun run dev
```

## Convenções
- **Commits:** Conventional Commits em inglês, atômicos por arquivo, somente após `/gate` (`🟢 PASS`).
- **Estilo:** `camelCase` (padrão JS/TS) e `snake_case` no PostgreSQL.
- **Formatter / Linter:** Prettier + ESLint (`Flexible TS`).
