-- ============================================================================
-- Migration 0008: Libera metodo 'DINHEIRO' em vendas_diretas_digitais
-- ============================================================================

ALTER TABLE public.vendas_diretas_digitais
  DROP CONSTRAINT IF EXISTS vendas_diretas_digitais_metodo_check;

ALTER TABLE public.vendas_diretas_digitais
  ADD CONSTRAINT vendas_diretas_digitais_metodo_check
    CHECK (metodo IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO'));
