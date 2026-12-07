# State — Mercadinho Araújo

- **Fase Atual:** Fase 1 concluída, endurecida e migrada para Bun (`12/12` Vitest, `eslint`, `bun run build` e `5/5` Playwright PASS); em aprovação de `/gate` → `/commit` para abrir a Fase 2.
- **Último Marco:** Hardening pós-auditoria + migração obrigatória para Bun (`bun.lock`).
- **Pendências Externas Registradas:**
  - Preencher `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` em `apps/balcony/.env.local` quando for rodar contra o projeto Supabase.
  - Verificar formatos exportáveis de Nubank/PicPay antes da Fase 3.
