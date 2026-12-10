CREATE OR REPLACE FUNCTION public.rpc_registrar_baixa_fiado(
  p_cliente_id UUID,
  p_parcelas JSONB,
  p_quitando_movimento_id UUID DEFAULT NULL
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
  v_alvo_tipo TEXT;
  v_alvo_valor BIGINT;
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

  IF p_quitando_movimento_id IS NOT NULL THEN
    SELECT tipo, valor_centavos
      INTO v_alvo_tipo, v_alvo_valor
      FROM public.movimentos_fiado
     WHERE id = p_quitando_movimento_id
       AND cliente_id = p_cliente_id;

    IF NOT FOUND OR v_alvo_tipo NOT IN ('COMPRA', 'SALDO_INICIAL') THEN
      RAISE EXCEPTION 'Lançamento de fiado alvo não encontrado.';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.movimentos_fiado e
       WHERE e.tipo = 'ESTORNO'
         AND e.estorno_de_id = p_quitando_movimento_id
    ) THEN
      RAISE EXCEPTION 'Não é possível pagar um lançamento já estornado.';
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.movimentos_fiado p
       WHERE p.quitando_movimento_id = p_quitando_movimento_id
         AND p.tipo = 'PAGAMENTO'
         AND NOT EXISTS (
           SELECT 1
             FROM public.movimentos_fiado e
            WHERE e.tipo = 'ESTORNO'
              AND e.estorno_de_id = p.id
         )
    ) THEN
      RAISE EXCEPTION 'Este lançamento já foi pago.';
    END IF;

    IF v_total_abatido <> v_alvo_valor THEN
      RAISE EXCEPTION 'Pagamento individual travado deve corresponder exatamente ao valor do item (%).', v_alvo_valor;
    END IF;
  END IF;

  INSERT INTO public.movimentos_fiado (
    cliente_id,
    tipo,
    valor_centavos,
    quitando_movimento_id,
    operador_id
  )
  VALUES (
    p_cliente_id,
    'PAGAMENTO',
    -v_total_abatido,
    p_quitando_movimento_id,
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

CREATE OR REPLACE FUNCTION public.validar_estorno_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_alvo RECORD;
BEGIN
  IF NEW.tipo <> 'ESTORNO' THEN
    RETURN NEW;
  END IF;

  SELECT id, cliente_id, tipo, valor_centavos
    INTO v_alvo
    FROM public.movimentos_fiado
   WHERE id = NEW.estorno_de_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Movimento original do estorno (%) não encontrado.', NEW.estorno_de_id;
  END IF;

  IF v_alvo.tipo = 'ESTORNO' THEN
    RAISE EXCEPTION 'Não é permitido estornar um movimento que já é um ESTORNO.';
  END IF;

  IF v_alvo.cliente_id <> NEW.cliente_id THEN
    RAISE EXCEPTION 'Estorno deve pertencer ao mesmo cliente do movimento original.';
  END IF;

  IF NEW.valor_centavos <> -v_alvo.valor_centavos THEN
    RAISE EXCEPTION 'Valor do estorno (%) deve ser exatamente o inverso do movimento original (%).',
      NEW.valor_centavos, v_alvo.valor_centavos;
  END IF;

  IF v_alvo.tipo IN ('COMPRA', 'SALDO_INICIAL') AND EXISTS (
    SELECT 1
      FROM public.movimentos_fiado p
     WHERE p.quitando_movimento_id = v_alvo.id
       AND p.tipo = 'PAGAMENTO'
       AND NOT EXISTS (
         SELECT 1
           FROM public.movimentos_fiado e
          WHERE e.tipo = 'ESTORNO'
            AND e.estorno_de_id = p.id
       )
  ) THEN
    RAISE EXCEPTION 'Reverta primeiro o pagamento vinculado a este fiado.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_estornar_movimento(
  p_cliente_id UUID,
  p_movimento_id UUID,
  p_motivo TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_operador_id UUID := auth.uid();
  v_motivo TEXT := btrim(COALESCE(p_motivo, ''));
  v_alvo RECORD;
  v_estorno_id UUID;
BEGIN
  IF v_operador_id IS NULL OR NOT public.is_operador_autorizado() THEN
    RAISE EXCEPTION 'Operador não autorizado.';
  END IF;

  IF char_length(v_motivo) < 3 THEN
    RAISE EXCEPTION 'Informe o motivo do estorno (mínimo 3 caracteres).';
  END IF;

  PERFORM 1 FROM public.clientes WHERE id = p_cliente_id AND ativo = TRUE FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cliente não encontrado ou inativo.';
  END IF;

  SELECT id, cliente_id, tipo, valor_centavos
    INTO v_alvo
    FROM public.movimentos_fiado
   WHERE id = p_movimento_id
     AND cliente_id = p_cliente_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lançamento não encontrado.';
  END IF;

  IF v_alvo.tipo = 'ESTORNO' THEN
    RAISE EXCEPTION 'Não é permitido estornar um registro que já é estorno.';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.movimentos_fiado e
     WHERE e.tipo = 'ESTORNO'
       AND e.estorno_de_id = v_alvo.id
  ) THEN
    RAISE EXCEPTION 'Este lançamento já foi estornado anteriormente.';
  END IF;

  INSERT INTO public.movimentos_fiado (
    cliente_id,
    tipo,
    valor_centavos,
    estorno_de_id,
    motivo_estorno,
    operador_id
  )
  VALUES (
    p_cliente_id,
    'ESTORNO',
    -v_alvo.valor_centavos,
    v_alvo.id,
    left(v_motivo, 280),
    v_operador_id
  )
  RETURNING id INTO v_estorno_id;

  RETURN jsonb_build_object('estorno_id', v_estorno_id);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_estornar_movimento(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_estornar_movimento(UUID, UUID, TEXT) TO authenticated;
