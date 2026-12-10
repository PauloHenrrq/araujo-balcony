REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon;

REVOKE ALL ON public.operadores FROM authenticated;
GRANT SELECT ON public.operadores TO authenticated;

REVOKE ALL ON public.configuracoes_operacionais FROM authenticated;
GRANT SELECT, UPDATE ON public.configuracoes_operacionais TO authenticated;

REVOKE ALL ON public.clientes FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.clientes TO authenticated;

REVOKE ALL ON public.movimentos_fiado FROM authenticated;
GRANT SELECT, INSERT ON public.movimentos_fiado TO authenticated;

REVOKE ALL ON public.pagamentos_detalhe FROM authenticated;
GRANT SELECT, INSERT ON public.pagamentos_detalhe TO authenticated;

REVOKE ALL ON public.vendas_diretas_digitais FROM authenticated;
GRANT SELECT, INSERT ON public.vendas_diretas_digitais TO authenticated;

REVOKE ALL ON public.vw_saldos_clientes FROM authenticated;
GRANT SELECT ON public.vw_saldos_clientes TO authenticated;

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_operador_autorizado() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_operador_autorizado() TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_registrar_baixa_fiado(UUID, JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_baixa_fiado(UUID, JSONB, UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_estornar_movimento(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_estornar_movimento(UUID, UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.rpc_importar_saldos_iniciais(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_importar_saldos_iniciais(JSONB) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_config_operacionais_updated_by
  ON public.configuracoes_operacionais (updated_by);

ALTER POLICY "operadores_select_autorizado" ON public.operadores
  TO authenticated;

ALTER POLICY "config_select_autorizado" ON public.configuracoes_operacionais
  TO authenticated;

ALTER POLICY "config_update_autorizado" ON public.configuracoes_operacionais
  TO authenticated
  WITH CHECK (public.is_operador_autorizado() AND updated_by = (SELECT auth.uid()));

ALTER POLICY "clientes_select_autorizado" ON public.clientes
  TO authenticated;

ALTER POLICY "clientes_insert_autorizado" ON public.clientes
  TO authenticated
  WITH CHECK (public.is_operador_autorizado() AND created_by = (SELECT auth.uid()));

ALTER POLICY "clientes_update_autorizado" ON public.clientes
  TO authenticated;

ALTER POLICY "movimentos_select_autorizado" ON public.movimentos_fiado
  TO authenticated;

ALTER POLICY "movimentos_insert_autorizado" ON public.movimentos_fiado
  TO authenticated
  WITH CHECK (public.is_operador_autorizado() AND operador_id = (SELECT auth.uid()));

ALTER POLICY "pagamentos_select_autorizado" ON public.pagamentos_detalhe
  TO authenticated;

ALTER POLICY "pagamentos_insert_autorizado" ON public.pagamentos_detalhe
  TO authenticated;

ALTER POLICY "vendas_diretas_select_autorizado" ON public.vendas_diretas_digitais
  TO authenticated;

ALTER POLICY "vendas_diretas_insert_autorizado" ON public.vendas_diretas_digitais
  TO authenticated
  WITH CHECK (public.is_operador_autorizado() AND operador_id = (SELECT auth.uid()));
