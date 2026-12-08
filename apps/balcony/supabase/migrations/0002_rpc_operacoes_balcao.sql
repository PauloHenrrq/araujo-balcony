-- ============================================================================
-- Mercadinho Araújo — Hub Balcony
-- Migration 0002: RPCs Transacionais (Baixa Mista Atômica + Importação JSON)
-- ============================================================================
-- Todas as RPCs usam SECURITY INVOKER para respeitar integralmente as políticas RLS.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RPC: Baixa Total, Parcial ou Mista com Lock Pessimista (FOR UPDATE)
-- ----------------------------------------------------------------------------
-- p_parcelas: JSONB array de objetos { "metodo": "DINHEIRO|PIX_NUBANK|PIX_PICPAY|DEBITO|CREDITO", "valor_abatido_centavos": 5000 }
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

  -- Lock no cliente impede race condition de duas baixas simultâneas zerarem abaixo de 0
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

  -- Primeira passagem: validação estrita de tipos e soma total abatida
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_parcelas)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Formato inválido de parcela.';
    END IF;

    v_metodo := v_item ->> 'metodo';
    v_valor_texto := COALESCE(v_item ->> 'valor_abatido_centavos', '');

    IF v_metodo NOT IN ('DINHEIRO', 'PIX_NUBANK', 'PIX_PICPAY', 'DEBITO', 'CREDITO') THEN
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

REVOKE ALL ON FUNCTION public.rpc_registrar_baixa_fiado(UUID, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_registrar_baixa_fiado(UUID, JSONB) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RPC: Importação Atômica de Saldos Iniciais do Caderno (US-07 Cenário 2)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_importar_saldos_iniciais(
  p_itens JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_operador_id UUID := auth.uid();
  v_item JSONB;
  v_apelido TEXT;
  v_apelido_norm TEXT;
  v_apelidos_vistos TEXT[] := ARRAY[]::TEXT[];
  v_saldo_texto TEXT;
  v_saldo BIGINT;
  v_sem_whatsapp BOOLEAN;
  v_whatsapp TEXT;
  v_cliente_id UUID;
  v_cliente_ativo BOOLEAN;
  v_clientes_criados INTEGER := 0;
  v_saldos_lancados INTEGER := 0;
BEGIN
  IF v_operador_id IS NULL OR NOT public.is_operador_autorizado() THEN
    RAISE EXCEPTION 'Operador não autorizado.';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Nenhum item informado para importação.';
  END IF;

  IF jsonb_array_length(p_itens) > 500 THEN
    RAISE EXCEPTION 'Limite máximo de 500 itens por importação.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Item de importação inválido.';
    END IF;

    v_apelido := trim(COALESCE(v_item ->> 'apelido_balcao', ''));
    v_apelido_norm := lower(v_apelido);
    v_saldo_texto := COALESCE(v_item ->> 'saldo_centavos', '');

    IF char_length(v_apelido) < 2 OR char_length(v_apelido) > 80 THEN
      RAISE EXCEPTION 'Apelido inválido na importação.';
    END IF;

    IF v_apelido_norm = ANY(v_apelidos_vistos) THEN
      RAISE EXCEPTION 'Apelido "%" duplicado no mesmo lote de importação.', v_apelido;
    END IF;
    v_apelidos_vistos := array_append(v_apelidos_vistos, v_apelido_norm);

    IF v_saldo_texto !~ '^\d{1,12}$' THEN
      RAISE EXCEPTION 'Saldo inicial inválido para "%".', v_apelido;
    END IF;

    v_saldo := v_saldo_texto::BIGINT;
    IF v_saldo <= 0 THEN
      RAISE EXCEPTION 'Saldo inicial para "%" deve ser maior que zero.', v_apelido;
    END IF;

    v_sem_whatsapp := CASE
      WHEN jsonb_typeof(v_item -> 'sem_whatsapp') = 'boolean' THEN (v_item -> 'sem_whatsapp')::BOOLEAN
      ELSE FALSE
    END;

    v_whatsapp := CASE
      WHEN v_sem_whatsapp THEN NULL
      ELSE NULLIF(trim(COALESCE(v_item ->> 'whatsapp', '')), '')
    END;

    SELECT id, ativo INTO v_cliente_id, v_cliente_ativo
      FROM public.clientes
     WHERE lower(trim(apelido_balcao)) = v_apelido_norm
     LIMIT 1;

    IF v_cliente_id IS NOT NULL AND NOT v_cliente_ativo THEN
      RAISE EXCEPTION 'Cliente "%" está inativo e não pode receber saldo inicial.', v_apelido;
    END IF;

    IF v_cliente_id IS NULL THEN
      INSERT INTO public.clientes (
        apelido_balcao,
        nome_real,
        whatsapp,
        sem_whatsapp,
        observacoes,
        created_by
      )
      VALUES (
        v_apelido,
        NULLIF(trim(COALESCE(v_item ->> 'nome_real', '')), ''),
        v_whatsapp,
        v_sem_whatsapp,
        NULLIF(trim(COALESCE(v_item ->> 'observacao', '')), ''),
        v_operador_id
      )
      RETURNING id INTO v_cliente_id;

      v_clientes_criados := v_clientes_criados + 1;
    END IF;

    INSERT INTO public.movimentos_fiado (
      cliente_id,
      tipo,
      valor_centavos,
      historico_calculadora,
      operador_id
    )
    VALUES (
      v_cliente_id,
      'SALDO_INICIAL',
      v_saldo,
      NULLIF(trim(COALESCE(v_item ->> 'observacao', '')), ''),
      v_operador_id
    );

    v_saldos_lancados := v_saldos_lancados + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'clientes_criados', v_clientes_criados,
    'saldos_lancados', v_saldos_lancados
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_importar_saldos_iniciais(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_importar_saldos_iniciais(JSONB) TO authenticated;
