# Roadmap — Mercadinho Araújo (`mercadinho-araujo`)

**Fonte de Verdade:** [PRD - Hub Balcony.md](file:///home/ph/workspace/notas/Projetos/MercadinhoAraujo/Produto/PRD%20-%20Hub%20Balcony.md)  
**Obsidian Hub:** [00 - Hub MercadinhoAraujo.md](file:///home/ph/workspace/notas/Projetos/MercadinhoAraujo/00%20-%20Hub%20MercadinhoAraujo.md)

## Fases

- [x] **Fase 0 — Descoberta & Especificação (`/chat` + `/po` + `/init`)**
  - Escopo fechado em 5 tópicos, PRD auditado (`🛡️ APROVADO`), pasta mãe criada e validada (`lint` + `build`).
- [x] **Fase 1 — Fundação de Dados, Auth Fechado & Core Financeiro (`MVP 1 - Parte 1`)**
  - Schema SQL + RLS Supabase, clientes SSR/Browser, `/login` fechado (2 operadores por turno) e `src/core/` puro com testes Vitest (`US-01`, `US-03`, `US-05`, `US-06`, `US-07`).
- [x] **Fase 2 — Operação Mobile-First no Balcão (`MVP 1 - Parte 2`)**
  - Cadastro/busca por `apelido_balcao`, Calculadora com fitinha, Lançamento Expresso (`retirado_por`), Baixa Mista/Parcial, Estorno Auditado, Comprovante `wa.me` e Importador JSON com pré-visualização editável (`US-02` a `US-08`).
- [ ] **Fase 3 — Motor Multi-Extratos & Painel Analítico (`MVP 2`)**
  - Validação real de formatos Nubank/PicPay, integração oficial Mercado Pago, filtro de movimentação pessoal, conciliação assistida (`D0 a D+2`) e painel determinístico (`US-09`).
- [ ] **Fase 4 — Vitrine / Landing Page (`apps/landing`)**
  - Construção isolada pós-Balcony.
