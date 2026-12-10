-- ============================================================================
-- Mercadinho Araújo — Hub Balcony
-- Migration 0003: Unificação de PIX_NUBANK / PIX_PICPAY para PIX único
-- ============================================================================

-- 1. Remove constraints antigas antes de converter os valores existentes
ALTER TABLE public.pagamentos_detalhe
  DROP CONSTRAINT IF EXISTS pagamentos_detalhe_metodo_check;

ALTER TABLE public.vendas_diretas_digitais
  DROP CONSTRAINT IF EXISTS vendas_diretas_digitais_metodo_check;

-- 2. Converte eventuais registros históricos para 'PIX'
ALTER TABLE public.pagamentos_detalhe DISABLE TRIGGER trg_pagamentos_detalhe_imutavel;
UPDATE public.pagamentos_detalhe
   SET metodo = 'PIX'
 WHERE metodo IN ('PIX_NUBANK', 'PIX_PICPAY');
ALTER TABLE public.pagamentos_detalhe ENABLE TRIGGER trg_pagamentos_detalhe_imutavel;

ALTER TABLE public.vendas_diretas_digitais DISABLE TRIGGER trg_vendas_diretas_imutavel;
UPDATE public.vendas_diretas_digitais
   SET metodo = 'PIX'
 WHERE metodo IN ('PIX_NUBANK', 'PIX_PICPAY');
ALTER TABLE public.vendas_diretas_digitais ENABLE TRIGGER trg_vendas_diretas_imutavel;

-- 3. Recria constraints CHECK aceitando 'PIX' único
ALTER TABLE public.pagamentos_detalhe
  ADD CONSTRAINT pagamentos_detalhe_metodo_check
    CHECK (metodo IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO'));

ALTER TABLE public.vendas_diretas_digitais
  ADD CONSTRAINT vendas_diretas_digitais_metodo_check
    CHECK (metodo IN ('PIX', 'DEBITO', 'CREDITO'));

-- 4. Atualiza RPC de baixa mista para aceitar 'PIX' no lugar de 'PIX_NUBANK'/'PIX_PICPAY'
CREATE OR REPLACE FUNCTION public.rpc_registrar_baixa_fiado(
  p_cliente_id UUID,
  p_parcelas JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_operador_id UUID := auth.uid();
  v_taxa_credito NUMERIC(5,2);
  v_basis_points INTEGER;
  v_saldo_atual BIGINT;
  v_total_abatido BIGINT := 0;
  v_total_acrescimo BIGINT := 0;
  v_total_bruto BIGINT := 0;
  v_movimento_id UUID;
  v_item JSONB;
  v_metodo TEXT;
  v_valor_texto TEXT;
  v_abatido BIGINT;
  v_taxa_parcela NUMERIC(5,2);
  v_acrescimo BIGINT;
  v_maquininha BIGINT;
BEGIN
  IF v_operador_id IS NULL OR NOT public.is_operador_autorizado() THEN
    RAISE EXCEPTION 'Operador não autorizado.';
  END IF;

  IF p_parcelas IS NULL OR jsonb_typeof(p_parcelas) <> 'array' OR jsonb_array_length(p_parcelas) = 0 THEN
    RAISE EXCEPTION 'Informe pelo menos uma forma de pagamento.';
  END IF;

  IF jsonb_array_length(p_parcelas) > 20 THEN
    RAISE EXCEPTION 'Limite máximo de 20 parcelas por baixa.';
  END IF;

  PERFORM 1 FROM public.clientes WHERE id = p_cliente_id AND ativo = TRUE FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado ou inativo.';
  END IF;

  SELECT COALESCE(SUM(valor_centavos), 0)::BIGINT
    INTO v_saldo_atual
    FROM public.movimentos_fiado
   WHERE cliente_id = p_cliente_id;

  IF v_saldo_atual <= 0 THEN
    RAISE EXCEPTION 'Cliente não possui dívida aberta para baixa.';
  END IF;

  SELECT taxa_credito_pct INTO v_taxa_credito
    FROM public.configuracoes_operacionais
   WHERE id = 1;

  v_taxa_credito := COALESCE(v_taxa_credito, 5.00);
  v_basis_points := ROUND(v_taxa_credito * 100)::INTEGER;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_parcelas)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Formato inválido de parcela.';
    END IF;

    v_metodo := v_item ->> 'metodo';
    v_valor_texto := COALESCE(v_item ->> 'valor_abatido_centavos', '');

    IF v_metodo NOT IN ('DINHEIRO', 'PIX', 'DEBITO', 'CREDITO') THEN
      RAISE EXCEPTION 'Método de pagamento inválido: %', COALESCE(v_metodo, 'NULL');
    END IF;

    IF v_valor_texto !~ '^\d{1,12}$' THEN
      RAISE EXCEPTION 'Valor da parcela deve ser um inteiro positivo em centavos.';
    END IF;

    v_abatido := v_valor_texto::BIGINT;
    IF v_abatido <= 0 THEN
      RAISE EXCEPTION 'Cada parcela de pagamento deve ser maior que zero.';
    END IF;

    v_total_abatido := v_total_abatido + v_abatido;
  END LOOP;

  IF v_total_abatido > v_saldo_atual THEN
    RAISE EXCEPTION 'Valor a abater (%) excede a dívida atual (%).', v_total_abatido, v_saldo_atual;
  END IF;

  INSERT INTO public.movimentos_fiado (
    cliente_id,
    tipo,
    valor_centavos,
    operador_id
  )
  VALUES (
    p_cliente_id,
    'PAGAMENTO',
    -v_total_abatido,
    v_operador_id
  )
  RETURNING id INTO v_movimento_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_parcelas)
  LOOP
    v_metodo := v_item ->> 'metodo';
    v_abatido := (v_item ->> 'valor_abatido_centavos')::BIGINT;

    IF v_metodo = 'CREDITO' THEN
      v_taxa_parcela := v_taxa_credito;
      v_acrescimo := ROUND((v_abatido::NUMERIC * v_basis_points) / 10000)::BIGINT;
    ELSE
      v_taxa_parcela := 0.00;
      v_acrescimo := 0;
    END IF;

    v_maquininha := v_abatido + v_acrescimo;
    v_total_acrescimo := v_total_acrescimo + v_acrescimo;
    v_total_bruto := v_total_bruto + v_maquininha;

    INSERT INTO public.pagamentos_detalhe (
      movimento_id,
      metodo,
      valor_abatido_centavos,
      taxa_aplicada_pct,
      acrescimo_credito_centavos,
      valor_maquininha_centavos
    )
    VALUES (
      v_movimento_id,
      v_metodo,
      v_abatido,
      v_taxa_parcela,
      v_acrescimo,
      v_maquininha
    );
  END LOOP;

  RETURN jsonb_build_object(
    'movimento_id', v_movimento_id,
    'total_abatido_centavos', v_total_abatido,
    'total_acrescimo_credito_centavos', v_total_acrescimo,
    'total_recebido_bruto_centavos', v_total_bruto,
    'saldo_restante_centavos', v_saldo_atual - v_total_abatido
  );
END;
$$;
