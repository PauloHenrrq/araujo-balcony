# Mercadinho Araújo — Balcony

Sistema web mobile-first para operação de balcão, gestão de fiado auditável, baixa de pagamentos e extrato digital do **Mercadinho Araújo**.

> **Status:** MVP operacional com hardening de segurança, testes unitários de domínio (`Vitest`) e migrations PostgreSQL/Supabase aplicadas.

---

## Visão Geral e Funcionalidades

- **Balcão (`/`):**
  - Calculadora posicionada na zona do polegar (*thumb-zone*) com fitinha rolável de itens, confirmação em 2 cliques para limpar acima de 3 itens e soma bloqueada para valor `0`.
  - **Venda Digital:** registro rápido em `PIX`, `Débito`, `Crédito` (com acréscimo configurável, padrão `+5%`) e `Dinheiro`, além de atalho para o extrato.
  - **Fiado Inteligente:** grade priorizada pelos clientes com maior histórico de registros (`vw_saldos_clientes`), busca tolerante a erros de digitação (Damerau-Levenshtein) e criação rápida de cliente `Incompleto` direto no fluxo de lançamento.
- **Clientes (`/clientes`, `/clientes/novo`, `/clientes/[id]`):**
  - Visão consolidada do total em aberto e quantidade de clientes, com identificação visual de cadastros `Incompleto`.
  - Rota dedicada para novo cadastro (`/clientes/novo`).
  - Extrato individual com edição rápida pelo nome do cliente, baixa parcial/mista ou quitação total (`Quitar tudo`), pagamento individual travado por item (`Pago!` enviado para o final da lista), estorno auditado (`Corrigir`) e envio de resumo via WhatsApp (`wa.me`).
- **Extrato Digital (`/extrato`):**
  - Linha do tempo cronológica de movimentações (vendas digitais e fiados), resumo expansível por forma de pagamento e painel lateral de filtros por período e tipo.
- **Importação Inicial (`/importar`):**
  - Carga em lote via JSON com pré-visualização, validação de valores e detecção de apelidos duplicados ou já existentes.

---

## Arquitetura e Decisões Técnicas

1. **Ledger Imutável (*append-only*):** nenhum lançamento financeiro é apagado fisicamente; correções ocorrem por estorno auditado com motivo obrigatório e proteção via triggers e RPCs no PostgreSQL.
2. **Precisão Monetária em Inteiros:** todos os valores são manipulados em centavos inteiros (`BIGINT` no PostgreSQL e `number` inteiro no TypeScript), evitando erros de ponto flutuante.
3. **Acesso Fechado + RLS:** cadastro público desabilitado; apenas operadores autenticados acessam o aplicativo via `@supabase/ssr` (`createServerClient`), com Row Level Security restrita a `authenticated`.
4. **Concorrência Segura:** baixas e estornos executam via RPCs transacionais no PostgreSQL com bloqueio de linha (`FOR UPDATE`) e vínculo de quitação por item.
5. **Monorepo Isolado:** `apps/balcony/` concentra a aplicação principal; `apps/landing/` está reservado para a futura vitrine.

---

## Stack Tecnológica

| Camada | Tecnologia |
|---|---|
| **Runtime & Gerenciador de Pacotes** | Node.js `22` LTS (`.nvmrc`) + **Bun** (`bun.lock` obrigatório) |
| **Framework & UI** | Next.js `16.5.1` (App Router / Turbopack), React `19.3.1`, Tailwind CSS `4.3.3`, Lucide Icons |
| **Linguagem & Validação** | TypeScript `5`, Zod `4` |
| **Banco de Dados & Auth** | Supabase (PostgreSQL + Auth + RLS + RPCs) via `@supabase/ssr` e `@supabase/supabase-js` |
| **Qualidade & Testes** | Vitest `5`, ESLint `10`, Prettier `3` |

---

## Estrutura de Pastas

```text
mercadinho-araujo/
├── README.md
├── WORKSPACE.md
└── apps/
    ├── balcony/
    │   ├── .env.example
    │   ├── .nvmrc
    │   ├── bun.lock
    │   ├── next.config.ts
    │   ├── package.json
    │   ├── src/
    │   │   ├── app/
    │   │   │   ├── page.tsx                  # Balcão principal (/)
    │   │   │   ├── actions.ts                # Server Actions autenticadas
    │   │   │   ├── clientes/                 # Listagem, /clientes/novo e /clientes/[id]
    │   │   │   ├── extrato/                  # Extrato Digital (/extrato)
    │   │   │   ├── importar/                 # Importação JSON (/importar)
    │   │   │   ├── login/                    # Autenticação fechada (/login)
    │   │   │   ├── error.tsx                 # Error boundary da aplicação
    │   │   │   └── global-error.tsx          # Fallback global de erro
    │   │   ├── components/                   # Componentes client-side mobile-first
    │   │   ├── core/                         # Domínio puro (ledger, money, metodos, busca fuzzy, testes)
    │   │   ├── lib/
    │   │   │   ├── date.ts                   # Utilitários de data/horário
    │   │   │   └── supabase/                 # auth.ts, queries.ts e cliente SSR
    │   │   ├── proxy.ts                      # Middleware/Proxy de sessão Next.js 16
    │   │   └── types/                        # Definições de tipos TypeScript
    │   └── supabase/
    │       └── migrations/                   # Migrations SQL 0001 a 0007
    └── landing/                              # Reservado para futura vitrine
```

---

## Configuração Local

### Pré-requisitos
- **Bun** instalado
- **Node.js 22 LTS** (conforme `.nvmrc`)
- Projeto **Supabase** configurado com Auth de operadores

### Passo a passo

1. Clone o repositório e acesse a aplicação:
   ```bash
   git clone https://github.com/PauloHenrrq/araujo-balcony.git
   cd araujo-balcony/apps/balcony
   ```

2. Instale as dependências com **Bun** (não utilize `npm`):
   ```bash
   bun install
   ```

3. Configure as variáveis de ambiente:
   ```bash
   cp .env.example .env.local
   ```
   Preencha no `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=sua_url_do_supabase
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_anon_key_do_supabase
   ```

4. Aplique as migrations em ordem (`0001` a `0007`) no seu projeto Supabase:
   - `0001_initial_schema.sql`
   - `0002_rpc_operacoes_balcao.sql`
   - `0003_unificar_metodo_pix.sql`
   - `0004_pagamento_por_item_lock.sql`
   - `0005_fix_lock_e_estorno_seguro.sql`
   - `0006_security_hardening.sql`
   - `0007_view_total_registros_fiado.sql`

5. Inicie o servidor de desenvolvimento:
   ```bash
   bun run dev
   ```
   Acesse `http://localhost:3000`.

---

## Scripts Disponíveis (`apps/balcony`)

| Comando | Descrição |
|---|---|
| `bun run dev` | Inicia o servidor de desenvolvimento Next.js |
| `bun run build` | Gera o build de produção |
| `bun run start` | Executa o servidor de produção após o build |
| `bun run test` | Executa a suíte de testes unitários com Vitest |
| `bun run lint` | Executa o ESLint no projeto |
| `bun run format` | Formata os arquivos com Prettier |

---

## Deploy na Vercel

1. Conecte o repositório privado na Vercel.
2. Em **Root Directory**, defina **`apps/balcony`**.
3. Configure as variáveis de ambiente (`NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`) em **Settings → Environment Variables**.
4. A Vercel detecta automaticamente **Bun** (`bun.lock`) e **Node 22 LTS** (`.nvmrc`).
