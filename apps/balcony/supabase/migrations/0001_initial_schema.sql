-- ============================================================================
-- Mercadinho Araújo — Hub Balcony
-- Migration 0001: Schema Inicial (Ledger Imutável + Crédito +5% + RLS Fechado)
-- ============================================================================
-- Regra monetária: todos os valores em centavos inteiros (BIGINT) — zero float.
-- Regra de auditoria: movimentos_fiado, pagamentos_detalhe e vendas_diretas_digitais
--                     são estritamente APPEND-ONLY (sem UPDATE/DELETE).
-- Regra de acesso: apenas operadores ativos pré-cadastrados (Paulo Henrique & Ana Célia).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Operadores Autorizados (vinculados ao auth.users do Supabase)
-- ----------------------------------------------------------------------------
CREATE TABLE public.operadores (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  nome TEXT NOT NULL CHECK (char_length(trim(nome)) >= 2),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Função auxiliar usada nas políticas RLS de todas as tabelas
CREATE OR REPLACE FUNCTION public.is_operador_autorizado()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.operadores o
    WHERE o.id = auth.uid()
      AND o.ativo = TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.is_operador_autorizado() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_operador_autorizado() TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Configurações Operacionais (taxa de crédito configurável, padrão 5.00%)
-- ----------------------------------------------------------------------------
CREATE TABLE public.configuracoes_operacionais (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  taxa_credito_pct NUMERIC(5,2) NOT NULL DEFAULT 5.00
    CHECK (taxa_credito_pct >= 0 AND taxa_credito_pct <= 50),
  janela_conciliacao_dias INTEGER NOT NULL DEFAULT 2
    CHECK (janela_conciliacao_dias >= 0 AND janela_conciliacao_dias <= 15),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES public.operadores(id)
);

INSERT INTO public.configuracoes_operacionais (id, taxa_credito_pct, janela_conciliacao_dias)
VALUES (1, 5.00, 2)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. Clientes Fixos (identificação por apelido de balcão único)
-- ----------------------------------------------------------------------------
CREATE TABLE public.clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  apelido_balcao TEXT NOT NULL CHECK (char_length(trim(apelido_balcao)) >= 2),
  nome_real TEXT,
  whatsapp TEXT,
  sem_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  limite_credito_centavos BIGINT CHECK (limite_credito_centavos IS NULL OR limite_credito_centavos >= 0),
  observacoes TEXT,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NOT NULL REFERENCES public.operadores(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Impede apelidos duplicados ignorando maiúsculas/minúsculas e espaços extras
CREATE UNIQUE INDEX idx_clientes_apelido_unique
  ON public.clientes (lower(trim(apelido_balcao)));

CREATE INDEX idx_clientes_created_by ON public.clientes (created_by);

-- Preserva autoria original (created_by) e atualiza updated_at automaticamente
CREATE OR REPLACE FUNCTION public.proteger_update_cliente()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.created_by <> OLD.created_by THEN
    RAISE EXCEPTION 'created_by é imutável após a criação do cliente.';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_clientes_proteger_update
  BEFORE UPDATE ON public.clientes
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_update_cliente();

-- ----------------------------------------------------------------------------
-- 4. Ledger Imutável de Fiado (APPEND-ONLY)
-- ----------------------------------------------------------------------------
-- Convenção de sinal de valor_centavos:
--   COMPRA / SALDO_INICIAL -> positivo (> 0) — aumenta a dívida
--   PAGAMENTO              -> negativo (< 0) — abate a dívida
--   ESTORNO                -> sinal inverso exato do movimento original (!= 0)
CREATE TABLE public.movimentos_fiado (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE RESTRICT,
  tipo TEXT NOT NULL CHECK (tipo IN ('COMPRA', 'SALDO_INICIAL', 'PAGAMENTO', 'ESTORNO')),
  valor_centavos BIGINT NOT NULL CHECK (valor_centavos <> 0),
  historico_calculadora TEXT,
  retirado_por TEXT,
  estorno_de_id UUID REFERENCES public.movimentos_fiado(id) ON DELETE RESTRICT,
  motivo_estorno TEXT,
  operador_id UUID NOT NULL REFERENCES public.operadores(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_sinal_por_tipo CHECK (
    (tipo IN ('COMPRA', 'SALDO_INICIAL') AND valor_centavos > 0) OR
    (tipo = 'PAGAMENTO' AND valor_centavos < 0) OR
    (tipo = 'ESTORNO' AND valor_centavos <> 0)
  ),
  CONSTRAINT chk_estorno_obrigatorio CHECK (
    (tipo = 'ESTORNO' AND estorno_de_id IS NOT NULL AND char_length(trim(coalesce(motivo_estorno, ''))) >= 3) OR
    (tipo <> 'ESTORNO' AND estorno_de_id IS NULL AND motivo_estorno IS NULL)
  )
);

-- Garante que um mesmo lançamento nunca seja estornado duas vezes
CREATE UNIQUE INDEX idx_movimentos_estorno_unico
  ON public.movimentos_fiado (estorno_de_id)
  WHERE estorno_de_id IS NOT NULL;

CREATE INDEX idx_movimentos_cliente_data ON public.movimentos_fiado (cliente_id, created_at DESC);
CREATE INDEX idx_movimentos_operador_id ON public.movimentos_fiado (operador_id);

-- Trava física contra UPDATE e DELETE nas tabelas financeiras append-only
CREATE OR REPLACE FUNCTION public.bloquear_mutacao_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Tabela financeira é imutável (append-only). Use um registro do tipo ESTORNO.';
END;
$$;

-- Valida consistência de ESTORNO no banco (mesmo cliente, alvo não-estorno, valor inverso exato)
CREATE OR REPLACE FUNCTION public.validar_estorno_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_original public.movimentos_fiado%ROWTYPE;
BEGIN
  IF NEW.tipo = 'ESTORNO' THEN
    SELECT * INTO v_original
    FROM public.movimentos_fiado
    WHERE id = NEW.estorno_de_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Movimento original % não encontrado para estorno.', NEW.estorno_de_id;
    END IF;

    IF v_original.tipo = 'ESTORNO' THEN
      RAISE EXCEPTION 'Não é permitido estornar um registro que já é ESTORNO.';
    END IF;

    IF NEW.cliente_id <> v_original.cliente_id THEN
      RAISE EXCEPTION 'Estorno deve pertencer ao mesmo cliente do movimento original.';
    END IF;

    IF NEW.valor_centavos <> -v_original.valor_centavos THEN
      RAISE EXCEPTION 'Valor do estorno (%) deve ser exatamente o inverso do original (%).',
        NEW.valor_centavos, v_original.valor_centavos;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_movimentos_fiado_validar_estorno
  BEFORE INSERT ON public.movimentos_fiado
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_estorno_ledger();

CREATE TRIGGER trg_movimentos_fiado_imutavel
  BEFORE UPDATE OR DELETE ON public.movimentos_fiado
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_mutacao_ledger();

-- ----------------------------------------------------------------------------
-- 5. Detalhamento de Pagamentos (suporta baixa mista e regra +5% no Crédito)
-- ----------------------------------------------------------------------------
CREATE TABLE public.pagamentos_detalhe (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movimento_id UUID NOT NULL REFERENCES public.movimentos_fiado(id) ON DELETE RESTRICT,
  metodo TEXT NOT NULL CHECK (metodo IN ('DINHEIRO', 'PIX_NUBANK', 'PIX_PICPAY', 'DEBITO', 'CREDITO')),
  valor_abatido_centavos BIGINT NOT NULL CHECK (valor_abatido_centavos > 0),
  taxa_aplicada_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (taxa_aplicada_pct >= 0 AND taxa_aplicada_pct <= 50),
  acrescimo_credito_centavos BIGINT NOT NULL DEFAULT 0 CHECK (acrescimo_credito_centavos >= 0),
  valor_maquininha_centavos BIGINT NOT NULL CHECK (valor_maquininha_centavos = valor_abatido_centavos + acrescimo_credito_centavos),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_pagamento_taxa_so_credito CHECK (
    metodo = 'CREDITO' OR (taxa_aplicada_pct = 0 AND acrescimo_credito_centavos = 0)
  )
);

CREATE INDEX idx_pagamentos_detalhe_movimento_id ON public.pagamentos_detalhe (movimento_id);
CREATE INDEX idx_pagamentos_detalhe_metodo_data ON public.pagamentos_detalhe (metodo, created_at DESC);

CREATE OR REPLACE FUNCTION public.validar_movimento_pagamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_tipo TEXT;
BEGIN
  SELECT tipo INTO v_tipo
  FROM public.movimentos_fiado
  WHERE id = NEW.movimento_id;

  IF v_tipo IS DISTINCT FROM 'PAGAMENTO' THEN
    RAISE EXCEPTION 'pagamentos_detalhe só pode referenciar movimentos do tipo PAGAMENTO.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_pagamentos_detalhe_validar_movimento
  BEFORE INSERT ON public.pagamentos_detalhe
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_movimento_pagamento();

CREATE TRIGGER trg_pagamentos_detalhe_imutavel
  BEFORE UPDATE OR DELETE ON public.pagamentos_detalhe
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_mutacao_ledger();

-- ----------------------------------------------------------------------------
-- 6. Vendas Diretas Digitais (da Calculadora sem gerar fiado — para MVP 2)
-- ----------------------------------------------------------------------------
CREATE TABLE public.vendas_diretas_digitais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metodo TEXT NOT NULL CHECK (metodo IN ('PIX_NUBANK', 'PIX_PICPAY', 'DEBITO', 'CREDITO')),
  valor_base_centavos BIGINT NOT NULL CHECK (valor_base_centavos > 0),
  taxa_aplicada_pct NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (taxa_aplicada_pct >= 0 AND taxa_aplicada_pct <= 50),
  acrescimo_credito_centavos BIGINT NOT NULL DEFAULT 0 CHECK (acrescimo_credito_centavos >= 0),
  valor_bruto_centavos BIGINT NOT NULL CHECK (valor_bruto_centavos = valor_base_centavos + acrescimo_credito_centavos),
  historico_calculadora TEXT,
  operador_id UUID NOT NULL REFERENCES public.operadores(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT chk_venda_direta_taxa_so_credito CHECK (
    metodo = 'CREDITO' OR (taxa_aplicada_pct = 0 AND acrescimo_credito_centavos = 0)
  )
);

CREATE INDEX idx_vendas_diretas_metodo_data ON public.vendas_diretas_digitais (metodo, created_at DESC);
CREATE INDEX idx_vendas_diretas_operador_id ON public.vendas_diretas_digitais (operador_id);

CREATE TRIGGER trg_vendas_diretas_imutavel
  BEFORE UPDATE OR DELETE ON public.vendas_diretas_digitais
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_mutacao_ledger();

-- ----------------------------------------------------------------------------
-- 7. View de Saldo Atual por Cliente (calculado transacionalmente do Ledger)
-- ----------------------------------------------------------------------------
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
  MAX(m.created_at) AS ultimo_movimento_em
FROM public.clientes c
LEFT JOIN public.movimentos_fiado m ON m.cliente_id = c.id
GROUP BY c.id;

-- ----------------------------------------------------------------------------
-- 8. Row-Level Security (RLS) — Acesso estrito aos 2 operadores autenticados
-- ----------------------------------------------------------------------------
ALTER TABLE public.operadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes_operacionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimentos_fiado ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagamentos_detalhe ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas_diretas_digitais ENABLE ROW LEVEL SECURITY;

-- operadores: leitura apenas para operadores autorizados
CREATE POLICY "operadores_select_autorizado" ON public.operadores
  FOR SELECT USING (public.is_operador_autorizado());

-- configuracoes_operacionais: leitura e atualização exigindo autoria
CREATE POLICY "config_select_autorizado" ON public.configuracoes_operacionais
  FOR SELECT USING (public.is_operador_autorizado());

CREATE POLICY "config_update_autorizado" ON public.configuracoes_operacionais
  FOR UPDATE USING (public.is_operador_autorizado())
  WITH CHECK (public.is_operador_autorizado() AND updated_by = auth.uid());

-- clientes: CRUD sem delete físico (soft delete via ativo = false)
CREATE POLICY "clientes_select_autorizado" ON public.clientes
  FOR SELECT USING (public.is_operador_autorizado());

CREATE POLICY "clientes_insert_autorizado" ON public.clientes
  FOR INSERT WITH CHECK (public.is_operador_autorizado() AND created_by = auth.uid());

CREATE POLICY "clientes_update_autorizado" ON public.clientes
  FOR UPDATE USING (public.is_operador_autorizado())
  WITH CHECK (public.is_operador_autorizado());

-- movimentos_fiado: apenas SELECT e INSERT (append-only) com autoria do operador logado
CREATE POLICY "movimentos_select_autorizado" ON public.movimentos_fiado
  FOR SELECT USING (public.is_operador_autorizado());

CREATE POLICY "movimentos_insert_autorizado" ON public.movimentos_fiado
  FOR INSERT WITH CHECK (public.is_operador_autorizado() AND operador_id = auth.uid());

-- pagamentos_detalhe: apenas SELECT e INSERT
CREATE POLICY "pagamentos_select_autorizado" ON public.pagamentos_detalhe
  FOR SELECT USING (public.is_operador_autorizado());

CREATE POLICY "pagamentos_insert_autorizado" ON public.pagamentos_detalhe
  FOR INSERT WITH CHECK (public.is_operador_autorizado());

-- vendas_diretas_digitais: apenas SELECT e INSERT com autoria do operador logado
CREATE POLICY "vendas_diretas_select_autorizado" ON public.vendas_diretas_digitais
  FOR SELECT USING (public.is_operador_autorizado());

CREATE POLICY "vendas_diretas_insert_autorizado" ON public.vendas_diretas_digitais
  FOR INSERT WITH CHECK (public.is_operador_autorizado() AND operador_id = auth.uid());
