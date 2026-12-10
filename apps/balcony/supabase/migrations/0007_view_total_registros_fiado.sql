CREATE OR REPLACE VIEW public.vw_saldos_clientes
WITH (security_invoker = true) AS
SELECT
  c.id AS cliente_id,
  c.apelido_balcao,
  c.nome_real,
  c.whatsapp,
  c.sem_whatsapp,
  c.ativo,
  COALESCE(SUM(m.valor_centavos), 0)::BIGINT AS saldo_centavos,
  MAX(m.created_at) AS ultimo_movimento_em,
  COUNT(m.id) FILTER (WHERE m.tipo IN ('COMPRA', 'SALDO_INICIAL'))::INTEGER AS total_registros_fiado
FROM public.clientes c
LEFT JOIN public.movimentos_fiado m ON m.cliente_id = c.id
GROUP BY c.id;
