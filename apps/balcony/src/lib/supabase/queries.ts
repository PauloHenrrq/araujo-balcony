import { z } from 'zod';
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
}

export interface MovimentoDetalhado {
  id: string;
  clienteId: string;
  tipo: 'COMPRA' | 'SALDO_INICIAL' | 'PAGAMENTO' | 'ESTORNO';
  valorCentavos: number;
  historicoCalculadora: string | null;
  retiradoPor: string | null;
  estornoDeId: string | null;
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
      'cliente_id, apelido_balcao, nome_real, whatsapp, sem_whatsapp, ativo, saldo_centavos, ultimo_movimento_em',
    )
    .eq('ativo', true)
    .order('saldo_centavos', { ascending: false })
    .order('apelido_balcao', { ascending: true });

  if (error) {
    console.error('[Balcony] Erro ao listar clientes com saldo:', error);
    return [];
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
  }));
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

  const { data: clienteRow, error: clienteErr } = await supabase
    .from('vw_saldos_clientes')
    .select(
      'cliente_id, apelido_balcao, nome_real, whatsapp, sem_whatsapp, ativo, saldo_centavos, ultimo_movimento_em',
    )
    .eq('cliente_id', clienteId)
    .maybeSingle();

  if (clienteErr) {
    console.error('[Balcony] Erro ao buscar cliente:', clienteErr);
    return { cliente: null, movimentos: [] };
  }

  if (!clienteRow) {
    return { cliente: null, movimentos: [] };
  }

  const { data: movRows, error: movErr } = await supabase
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
    .limit(201);

  if (movErr) {
    console.error('[Balcony] Erro ao buscar movimentos do cliente:', movErr);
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
