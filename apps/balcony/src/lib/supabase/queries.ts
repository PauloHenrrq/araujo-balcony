import { z } from 'zod';
import { labelMetodo } from '@/core/metodos';
import { formatarCentavosParaBRL } from '@/core/money';
import { createClient } from './server';

const uuidSchema = z.string().uuid();

export interface ClienteComSaldo {
  clienteId: string;
  apelidoBalcao: string;
  nomeReal: string | null;
  whatsapp: string | null;
  semWhatsapp: boolean;
  ativo: boolean;
  saldoCentavos: number;
  ultimoMovimentoEm: string | null;
  totalRegistrosFiado?: number;
}

export interface MovimentoDetalhado {
  id: string;
  clienteId: string;
  tipo: 'COMPRA' | 'SALDO_INICIAL' | 'PAGAMENTO' | 'ESTORNO';
  valorCentavos: number;
  historicoCalculadora: string | null;
  retiradoPor: string | null;
  estornoDeId: string | null;
  quitandoMovimentoId: string | null;
  motivoEstorno: string | null;
  operadorNome: string;
  createdAt: string;
  estornado: boolean;
  pagamentos: Array<{
    metodo: string;
    valorAbatidoCentavos: number;
    taxaAplicadaPct: number;
    acrescimoCreditoCentavos: number;
    valorMaquininhaCentavos: number;
  }>;
}

export async function listarClientesComSaldo(): Promise<ClienteComSaldo[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('vw_saldos_clientes')
    .select(
      'cliente_id, apelido_balcao, nome_real, whatsapp, sem_whatsapp, ativo, saldo_centavos, ultimo_movimento_em, total_registros_fiado',
    )
    .eq('ativo', true)
    .order('saldo_centavos', { ascending: false })
    .order('apelido_balcao', { ascending: true });

  if (error) {
    console.error('[Balcony] Erro ao listar clientes com saldo:', error);
    throw new Error('Não foi possível carregar a lista de clientes.');
  }

  return (data ?? []).map((row: any) => ({
    clienteId: row.cliente_id,
    apelidoBalcao: row.apelido_balcao,
    nomeReal: row.nome_real,
    whatsapp: row.whatsapp,
    semWhatsapp: Boolean(row.sem_whatsapp),
    ativo: Boolean(row.ativo),
    saldoCentavos: Number(row.saldo_centavos ?? 0),
    ultimoMovimentoEm: row.ultimo_movimento_em,
    totalRegistrosFiado: Number(row.total_registros_fiado ?? 0),
  }));
}

export async function listarApelidosClientesAtivos(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('clientes')
    .select('apelido_balcao')
    .eq('ativo', true)
    .order('apelido_balcao', { ascending: true });

  if (error) {
    console.error('[Balcony] Erro ao listar apelidos de clientes:', error);
    throw new Error('Não foi possível carregar os clientes cadastrados.');
  }

  return (data ?? []).map((row) => String(row.apelido_balcao));
}

export async function buscarClienteComExtrato(clienteId: string): Promise<{
  cliente: ClienteComSaldo | null;
  movimentos: MovimentoDetalhado[];
  truncado?: boolean;
}> {
  if (!uuidSchema.safeParse(clienteId).success) {
    return { cliente: null, movimentos: [] };
  }

  const supabase = await createClient();

  const [
    { data: clienteRow, error: clienteErr },
    { data: movRows, error: movErr },
  ] = await Promise.all([
    supabase
      .from('vw_saldos_clientes')
      .select(
        'cliente_id, apelido_balcao, nome_real, whatsapp, sem_whatsapp, ativo, saldo_centavos, ultimo_movimento_em',
      )
      .eq('cliente_id', clienteId)
      .maybeSingle(),
    supabase
      .from('movimentos_fiado')
      .select(
        `
        id,
        cliente_id,
        tipo,
        valor_centavos,
        historico_calculadora,
        retirado_por,
        estorno_de_id,
        quitando_movimento_id,
        motivo_estorno,
        created_at,
        operadores ( nome ),
        pagamentos_detalhe (
          metodo,
          valor_abatido_centavos,
          taxa_aplicada_pct,
          acrescimo_credito_centavos,
          valor_maquininha_centavos
        )
      `,
      )
      .eq('cliente_id', clienteId)
      .order('created_at', { ascending: false })
      .limit(201),
  ]);

  if (clienteErr) {
    console.error('[Balcony] Erro ao buscar cliente:', clienteErr);
    throw new Error('Não foi possível carregar os dados do cliente.');
  }

  if (!clienteRow) {
    return { cliente: null, movimentos: [] };
  }

  if (movErr) {
    console.error('[Balcony] Erro ao buscar movimentos do cliente:', movErr);
    throw new Error('Não foi possível carregar o histórico do cliente.');
  }

  const listaBruta = movRows ?? [];
  const truncado = listaBruta.length > 200;
  const lista = truncado ? listaBruta.slice(0, 200) : listaBruta;

  const estornados = new Set<string>();
  for (const row of lista as any[]) {
    if (row.tipo === 'ESTORNO' && row.estorno_de_id) {
      estornados.add(row.estorno_de_id);
    }
  }

  const movimentos: MovimentoDetalhado[] = (lista as any[]).map((row) => ({
    id: row.id,
    clienteId: row.cliente_id,
    tipo: row.tipo,
    valorCentavos: Number(row.valor_centavos),
    historicoCalculadora: row.historico_calculadora,
    retiradoPor: row.retirado_por,
    estornoDeId: row.estorno_de_id,
    quitandoMovimentoId: row.quitando_movimento_id ?? null,
    motivoEstorno: row.motivo_estorno,
    operadorNome: row.operadores?.nome ?? 'Operador',
    createdAt: row.created_at,
    estornado: estornados.has(row.id),
    pagamentos: (row.pagamentos_detalhe ?? []).map((p: any) => ({
      metodo: p.metodo,
      valorAbatidoCentavos: Number(p.valor_abatido_centavos),
      taxaAplicadaPct: Number(p.taxa_aplicada_pct),
      acrescimoCreditoCentavos: Number(p.acrescimo_credito_centavos),
      valorMaquininhaCentavos: Number(p.valor_maquininha_centavos),
    })),
  }));

  return {
    cliente: {
      clienteId: clienteRow.cliente_id,
      apelidoBalcao: clienteRow.apelido_balcao,
      nomeReal: clienteRow.nome_real,
      whatsapp: clienteRow.whatsapp,
      semWhatsapp: Boolean(clienteRow.sem_whatsapp),
      ativo: Boolean(clienteRow.ativo),
      saldoCentavos: Number(clienteRow.saldo_centavos ?? 0),
      ultimoMovimentoEm: clienteRow.ultimo_movimento_em,
    },
    movimentos,
    truncado,
  };
}

export interface PagamentoExtratoResumo {
  metodo: string;
  valorAbatidoCentavos: number;
  acrescimoCreditoCentavos: number;
  valorMaquininhaCentavos: number;
}

export interface ItemExtratoGeral {
  id: string;
  origem:
    | 'VENDA_DIGITAL'
    | 'FIADO_COMPRA'
    | 'FIADO_SALDO_INICIAL'
    | 'FIADO_PAGAMENTO'
    | 'FIADO_ESTORNO';
  titulo: string;
  subtitulo: string;
  valorCentavos: number;
  valorBaseCentavos: number;
  metodo?: string;
  pagamentos: PagamentoExtratoResumo[];
  clienteId?: string;
  clienteApelido?: string;
  operadorNome: string;
  createdAt: string;
  estornado: boolean;
}

export async function listarExtratoGeral(): Promise<{
  itens: ItemExtratoGeral[];
  truncado: boolean;
}> {
  const supabase = await createClient();

  const [{ data: movRows, error: movErr }, { data: vendasRows, error: vendasErr }] =
    await Promise.all([
      supabase
        .from('movimentos_fiado')
        .select(
          `
          id,
          cliente_id,
          tipo,
          valor_centavos,
          historico_calculadora,
          retirado_por,
          estorno_de_id,
          motivo_estorno,
          created_at,
          clientes (apelido_balcao),
          operadores (nome),
          pagamentos_detalhe (
            metodo,
            valor_abatido_centavos,
            acrescimo_credito_centavos,
            valor_maquininha_centavos
          )
        `,
        )
        .order('created_at', { ascending: false })
        .limit(501),
      supabase
        .from('vendas_diretas_digitais')
        .select(
          `
          id,
          metodo,
          valor_base_centavos,
          acrescimo_credito_centavos,
          valor_bruto_centavos,
          historico_calculadora,
          created_at,
          operadores (nome)
        `,
        )
        .order('created_at', { ascending: false })
        .limit(501),
    ]);

  if (movErr || vendasErr) {
    console.error('[Balcony] Erro ao listar extrato geral:', movErr ?? vendasErr);
    throw new Error('Não foi possível carregar o extrato digital.');
  }

  const movListaBruta = movRows ?? [];
  const vendasListaBruta = vendasRows ?? [];
  const truncado = movListaBruta.length > 500 || vendasListaBruta.length > 500;
  const movLista = movListaBruta.slice(0, 500);
  const vendasLista = vendasListaBruta.slice(0, 500);

  const estornados = new Set<string>();
  for (const row of movLista as any[]) {
    if (row.tipo === 'ESTORNO' && row.estorno_de_id) {
      estornados.add(row.estorno_de_id);
    }
  }

  const itensMovimentos: ItemExtratoGeral[] = (movLista as any[]).map((row) => {
    const apelido = row.clientes?.apelido_balcao ?? 'Cliente';
    const operadorNome = row.operadores?.nome ?? 'Operador';
    const pagamentos: PagamentoExtratoResumo[] = (row.pagamentos_detalhe ?? []).map(
      (p: any) => ({
        metodo: p.metodo,
        valorAbatidoCentavos: Number(p.valor_abatido_centavos),
        acrescimoCreditoCentavos: Number(p.acrescimo_credito_centavos),
        valorMaquininhaCentavos: Number(p.valor_maquininha_centavos),
      }),
    );

    if (row.tipo === 'PAGAMENTO') {
      const metodosTexto =
        pagamentos.length > 0
          ? pagamentos.map((p) => labelMetodo(p.metodo)).join(' + ')
          : 'Pagamento';
      const totalMaquininha = pagamentos.reduce(
        (acc, p) => acc + p.valorMaquininhaCentavos,
        0,
      );
      const valorBase = Math.abs(Number(row.valor_centavos));
      return {
        id: `mov-${row.id}`,
        origem: 'FIADO_PAGAMENTO',
        titulo: `Pagamento Fiado · ${apelido}`,
        subtitulo: metodosTexto,
        valorCentavos: totalMaquininha > 0 ? totalMaquininha : valorBase,
        valorBaseCentavos: valorBase,
        metodo: pagamentos.length === 1 ? pagamentos[0].metodo : 'MISTO',
        pagamentos,
        clienteId: row.cliente_id,
        clienteApelido: apelido,
        operadorNome,
        createdAt: row.created_at,
        estornado: estornados.has(row.id),
      };
    }

    if (row.tipo === 'ESTORNO') {
      return {
        id: `mov-${row.id}`,
        origem: 'FIADO_ESTORNO',
        titulo: `Estorno · ${apelido}`,
        subtitulo: row.motivo_estorno ? `Motivo: ${row.motivo_estorno}` : 'Estorno',
        valorCentavos: Number(row.valor_centavos),
        valorBaseCentavos: Math.abs(Number(row.valor_centavos)),
        pagamentos: [],
        clienteId: row.cliente_id,
        clienteApelido: apelido,
        operadorNome,
        createdAt: row.created_at,
        estornado: false,
      };
    }

    const ehSaldoInicial = row.tipo === 'SALDO_INICIAL';
    const partesSub: string[] = [];
    if (row.retirado_por) partesSub.push(`Retirou: ${row.retirado_por}`);
    if (row.historico_calculadora) partesSub.push(`Fitinha: ${row.historico_calculadora}`);

    return {
      id: `mov-${row.id}`,
      origem: ehSaldoInicial ? 'FIADO_SALDO_INICIAL' : 'FIADO_COMPRA',
      titulo: ehSaldoInicial ? `Saldo Inicial · ${apelido}` : `Fiado · ${apelido}`,
      subtitulo: partesSub.join(' · ') || 'Lançamento no caderno digital',
      valorCentavos: Number(row.valor_centavos),
      valorBaseCentavos: Number(row.valor_centavos),
      metodo: 'FIADO',
      pagamentos: [],
      clienteId: row.cliente_id,
      clienteApelido: apelido,
      operadorNome,
      createdAt: row.created_at,
      estornado: estornados.has(row.id),
    };
  });

  const itensVendas: ItemExtratoGeral[] = (vendasLista as any[]).map((row) => {
    const label = labelMetodo(row.metodo);
    const acrescimo = Number(row.acrescimo_credito_centavos ?? 0);
    const subtitulo = row.historico_calculadora
      ? `Fitinha: ${row.historico_calculadora}`
      : acrescimo > 0
        ? `Base ${formatarCentavosParaBRL(Number(row.valor_base_centavos))} + taxa crédito`
        : 'Venda direta no balcão';

    return {
      id: `venda-${row.id}`,
      origem: 'VENDA_DIGITAL',
      titulo: `Venda ${label}`,
      subtitulo,
      valorCentavos: Number(row.valor_bruto_centavos),
      valorBaseCentavos: Number(row.valor_base_centavos),
      metodo: row.metodo,
      pagamentos: [
        {
          metodo: row.metodo,
          valorAbatidoCentavos: Number(row.valor_base_centavos),
          acrescimoCreditoCentavos: acrescimo,
          valorMaquininhaCentavos: Number(row.valor_bruto_centavos),
        },
      ],
      operadorNome: row.operadores?.nome ?? 'Operador',
      createdAt: row.created_at,
      estornado: false,
    };
  });

  const itens = [...itensMovimentos, ...itensVendas].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return { itens, truncado };
}
