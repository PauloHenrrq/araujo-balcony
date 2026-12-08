'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { gerarLinkComprovanteWhatsApp, prepararBaixaFiado } from '@/core/ledger';
import { parseReaisParaCentavos } from '@/core/money';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { DomainError, MetodoDigital, ParcelaPagamentoInput } from '@/types/balcony';

function formatarDataHoraAgora(): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date());
}

const uuidSchema = z.string().uuid('Identificador inválido.');

const novoClienteSchema = z
  .object({
    apelidoBalcao: z
      .string()
      .trim()
      .min(2, 'O apelido de balcão deve ter pelo menos 2 caracteres.')
      .max(80, 'O apelido deve ter no máximo 80 caracteres.'),
    nomeReal: z.string().trim().max(120).optional().or(z.literal('')),
    whatsapp: z.string().trim().max(25).optional().or(z.literal('')),
    semWhatsapp: z.boolean().default(false),
    observacoes: z.string().trim().max(280).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    if (!data.semWhatsapp && data.whatsapp) {
      const digitos = data.whatsapp.replace(/\D/g, '');
      if (digitos.length < 10 || digitos.length > 13) {
        ctx.addIssue({
          code: 'custom',
          path: ['whatsapp'],
          message: 'Informe um WhatsApp válido com DDD (10 a 13 dígitos) ou deixe em branco.',
        });
      }
    }
  });

const importacaoLoteConfirmadoSchema = z
  .array(
    z.object({
      apelidoBalcao: z.string().trim().min(2).max(80),
      saldoCentavos: z.number().int().positive().max(100_000_000),
      nomeReal: z.string().trim().max(120).nullable(),
      whatsapp: z.string().trim().max(25).nullable(),
      semWhatsapp: z.boolean(),
      observacao: z.string().trim().max(280).nullable(),
    }),
  )
  .min(1, 'Nenhum item para importar.')
  .max(500, 'Limite máximo de 500 registros por lote.');

const taxaCreditoSchema = z
  .string()
  .trim()
  .regex(/^\d{1,2}([.,]\d{1,2})?$/, 'Informe uma taxa válida (ex.: 5 ou 4,5).')
  .transform((val) => Number(val.replace(',', '.')))
  .refine((n) => Number.isFinite(n) && n >= 0 && n <= 50, {
    message: 'A taxa deve estar entre 0% e 50%.',
  });

export async function criarClienteAction(input: {
  apelidoBalcao: string;
  nomeReal?: string;
  whatsapp?: string;
  semWhatsapp?: boolean;
  observacoes?: string;
}): Promise<{ ok: boolean; error?: string; clienteId?: string }> {
  const operador = await exigirOperadorAtual();
  const parsed = novoClienteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('clientes')
    .insert({
      apelido_balcao: parsed.data.apelidoBalcao,
      nome_real: parsed.data.nomeReal || null,
      whatsapp: parsed.data.semWhatsapp ? null : parsed.data.whatsapp || null,
      sem_whatsapp: parsed.data.semWhatsapp,
      observacoes: parsed.data.observacoes || null,
      created_by: operador.id,
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Este apelido de balcão já está cadastrado.' };
    }
    console.error('[Balcony] Erro ao cadastrar cliente:', error);
    return { ok: false, error: 'Não foi possível cadastrar o cliente.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  return { ok: true, clienteId: data.id };
}

export async function lancarFiadoAction(input: {
  clienteId: string;
  valorTexto: string;
  historicoCalculadora?: string;
  retiradoPor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  novoSaldoCentavos?: number;
  whatsappLink?: string | null;
}> {
  const operador = await exigirOperadorAtual();

  if (!uuidSchema.safeParse(input.clienteId).success) {
    return { ok: false, error: 'Cliente inválido.' };
  }

  const historico = input.historicoCalculadora?.trim().slice(0, 500) || null;
  const retiradoPor = input.retiradoPor?.trim().slice(0, 120) || null;

  let valorCentavos: number;
  try {
    valorCentavos = parseReaisParaCentavos(input.valorTexto);
    if (valorCentavos <= 0) {
      return { ok: false, error: 'O valor do fiado deve ser maior que zero.' };
    }
  } catch (err: any) {
    return { ok: false, error: err?.message ?? 'Valor inválido.' };
  }

  const supabase = await createClient();
  const { data: clienteAtivo } = await supabase
    .from('clientes')
    .select('id, ativo')
    .eq('id', input.clienteId)
    .maybeSingle();

  if (!clienteAtivo || !clienteAtivo.ativo) {
    return { ok: false, error: 'Cliente não encontrado ou inativo.' };
  }

  const { error: insertError } = await supabase.from('movimentos_fiado').insert({
    cliente_id: input.clienteId,
    tipo: 'COMPRA',
    valor_centavos: valorCentavos,
    historico_calculadora: historico,
    retirado_por: retiradoPor,
    operador_id: operador.id,
  });

  if (insertError) {
    console.error('[Balcony] Erro ao lançar fiado:', insertError);
    return { ok: false, error: 'Não foi possível registrar o fiado.' };
  }

  const { data: saldoRow } = await supabase
    .from('vw_saldos_clientes')
    .select('apelido_balcao, whatsapp, sem_whatsapp, saldo_centavos')
    .eq('cliente_id', input.clienteId)
    .maybeSingle();

  const novoSaldoCentavos = Number(saldoRow?.saldo_centavos ?? valorCentavos);
  const whatsappLink = saldoRow
    ? gerarLinkComprovanteWhatsApp({
        apelidoBalcao: saldoRow.apelido_balcao,
        whatsapp: saldoRow.whatsapp,
        semWhatsapp: saldoRow.sem_whatsapp,
        acao: 'COMPRA',
        valorCentavos,
        saldoAtualCentavos: novoSaldoCentavos,
        retiradoPor,
        dataFormatada: formatarDataHoraAgora(),
      })
    : null;

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath(`/clientes/${input.clienteId}`);

  return { ok: true, novoSaldoCentavos, whatsappLink };
}

export async function registrarVendaDiretaAction(input: {
  metodo: MetodoDigital;
  valorTexto: string;
  historicoCalculadora?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  valorBrutoCentavos?: number;
  acrescimoCentavos?: number;
}> {
  const operador = await exigirOperadorAtual();
  const metodosValidos: MetodoDigital[] = ['PIX_NUBANK', 'PIX_PICPAY', 'DEBITO', 'CREDITO'];
  if (!metodosValidos.includes(input.metodo)) {
    return { ok: false, error: 'Forma de pagamento digital inválida.' };
  }

  const historico = input.historicoCalculadora?.trim().slice(0, 500) || null;

  let valorBaseCentavos: number;
  try {
    valorBaseCentavos = parseReaisParaCentavos(input.valorTexto);
    if (valorBaseCentavos <= 0) {
      return { ok: false, error: 'O valor da venda deve ser maior que zero.' };
    }
  } catch (err: any) {
    return { ok: false, error: err?.message ?? 'Valor inválido.' };
  }

  let taxaAplicadaPct = 0;
  let acrescimoCentavos = 0;
  let valorBrutoCentavos = valorBaseCentavos;

  if (input.metodo === 'CREDITO') {
    const taxaAtual = await getTaxaCreditoAtual();
    const calc = calcularValorComTaxaCredito(valorBaseCentavos, taxaAtual);
    taxaAplicadaPct = calc.taxaAplicadaPct;
    acrescimoCentavos = calc.acrescimoCentavos;
    valorBrutoCentavos = calc.valorMaquininhaCentavos;
  }

  const supabase = await createClient();
  const { error } = await supabase.from('vendas_diretas_digitais').insert({
    metodo: input.metodo,
    valor_base_centavos: valorBaseCentavos,
    taxa_aplicada_pct: taxaAplicadaPct,
    acrescimo_credito_centavos: acrescimoCentavos,
    valor_bruto_centavos: valorBrutoCentavos,
    historico_calculadora: historico,
    operador_id: operador.id,
  });

  if (error) {
    console.error('[Balcony] Erro ao registrar venda direta:', error);
    return { ok: false, error: 'Não foi possível registrar a venda digital.' };
  }

  revalidatePath('/');
  return { ok: true, valorBrutoCentavos, acrescimoCentavos };
}

export async function registrarBaixaFiadoAction(input: {
  clienteId: string;
  parcelas: ParcelaPagamentoInput[];
}): Promise<{
  ok: boolean;
  error?: string;
  saldoRestanteCentavos?: number;
  totalAbatidoCentavos?: number;
  totalRecebidoBrutoCentavos?: number;
  whatsappLink?: string | null;
}> {
  await exigirOperadorAtual();

  if (!uuidSchema.safeParse(input.clienteId).success) {
    return { ok: false, error: 'Cliente inválido.' };
  }

  if (!Array.isArray(input.parcelas) || input.parcelas.length === 0 || input.parcelas.length > 20) {
    return { ok: false, error: 'Informe entre 1 e 20 parcelas de pagamento.' };
  }

  const supabase = await createClient();
  const { data: clienteRow } = await supabase
    .from('vw_saldos_clientes')
    .select('apelido_balcao, whatsapp, sem_whatsapp, saldo_centavos')
    .eq('cliente_id', input.clienteId)
    .maybeSingle();

  if (!clienteRow) {
    return { ok: false, error: 'Cliente não encontrado.' };
  }

  const taxaCreditoPct = await getTaxaCreditoAtual();
  const saldoAtualCentavos = Number(clienteRow.saldo_centavos ?? 0);

  try {
    prepararBaixaFiado({
      saldoAtualCentavos,
      parcelas: input.parcelas,
      taxaCreditoPct,
    });
  } catch (err: any) {
    if (err instanceof DomainError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: 'Dados da baixa inválidos.' };
  }

  const payloadRpc = input.parcelas.map((p) => ({
    metodo: p.metodo,
    valor_abatido_centavos: p.valorAbatidoCentavos,
  }));

  const { data, error } = await supabase.rpc('rpc_registrar_baixa_fiado', {
    p_cliente_id: input.clienteId,
    p_parcelas: payloadRpc,
  });

  if (error) {
    console.error('[Balcony] Erro na RPC de baixa:', error);
    return { ok: false, error: 'Não foi possível registrar o pagamento. Verifique o saldo e tente novamente.' };
  }

  const saldoRestanteCentavos = Number(data?.saldo_restante_centavos ?? 0);
  const totalAbatidoCentavos = Number(data?.total_abatido_centavos ?? 0);
  const totalRecebidoBrutoCentavos = Number(data?.total_recebido_bruto_centavos ?? 0);

  const whatsappLink = gerarLinkComprovanteWhatsApp({
    apelidoBalcao: clienteRow.apelido_balcao,
    whatsapp: clienteRow.whatsapp,
    semWhatsapp: clienteRow.sem_whatsapp,
    acao: 'PAGAMENTO',
    valorCentavos: totalAbatidoCentavos,
    saldoAtualCentavos: saldoRestanteCentavos,
    dataFormatada: formatarDataHoraAgora(),
  });

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath(`/clientes/${input.clienteId}`);

  return {
    ok: true,
    saldoRestanteCentavos,
    totalAbatidoCentavos,
    totalRecebidoBrutoCentavos,
    whatsappLink,
  };
}

export async function estornarMovimentoAction(input: {
  movimentoId: string;
  clienteId: string;
  motivo: string;
}): Promise<{ ok: boolean; error?: string }> {
  const operador = await exigirOperadorAtual();

  if (
    !uuidSchema.safeParse(input.movimentoId).success ||
    !uuidSchema.safeParse(input.clienteId).success
  ) {
    return { ok: false, error: 'Identificador de lançamento inválido.' };
  }

  const motivoLimpo = (input.motivo ?? '').trim().slice(0, 280);
  if (motivoLimpo.length < 3) {
    return { ok: false, error: 'Informe o motivo do estorno (mínimo 3 caracteres).' };
  }

  const supabase = await createClient();
  const { data: alvo } = await supabase
    .from('movimentos_fiado')
    .select('id, cliente_id, tipo, valor_centavos')
    .eq('id', input.movimentoId)
    .eq('cliente_id', input.clienteId)
    .maybeSingle();

  if (!alvo) {
    return { ok: false, error: 'Lançamento não encontrado.' };
  }

  if (alvo.tipo === 'ESTORNO') {
    return { ok: false, error: 'Não é permitido estornar um registro que já é estorno.' };
  }

  const { error } = await supabase.from('movimentos_fiado').insert({
    cliente_id: alvo.cliente_id,
    tipo: 'ESTORNO',
    valor_centavos: -Number(alvo.valor_centavos),
    estorno_de_id: alvo.id,
    motivo_estorno: motivoLimpo,
    operador_id: operador.id,
  });

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Este lançamento já foi estornado anteriormente.' };
    }
    console.error('[Balcony] Erro ao estornar movimento:', error);
    return { ok: false, error: 'Não foi possível estornar o lançamento.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath(`/clientes/${input.clienteId}`);
  return { ok: true };
}

export async function confirmarImportacaoJsonAction(
  itensBrutos: unknown,
): Promise<{
  ok: boolean;
  error?: string;
  clientesCriados?: number;
  saldosLancados?: number;
}> {
  await exigirOperadorAtual();

  const parsed = importacaoLoteConfirmadoSchema.safeParse(itensBrutos);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para importação.',
    };
  }

  // Garante unicidade de apelido no servidor dentro do mesmo lote
  const vistos = new Set<string>();
  for (const item of parsed.data) {
    const chave = item.apelidoBalcao.trim().toLowerCase();
    if (vistos.has(chave)) {
      return {
        ok: false,
        error: `Apelido "${item.apelidoBalcao}" duplicado no lote de importação.`,
      };
    }
    vistos.add(chave);
  }

  const payload = parsed.data.map((item) => ({
    apelido_balcao: item.apelidoBalcao,
    saldo_centavos: item.saldoCentavos,
    nome_real: item.nomeReal || null,
    whatsapp: item.semWhatsapp ? null : item.whatsapp || null,
    sem_whatsapp: item.semWhatsapp,
    observacao: item.observacao || null,
  }));

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('rpc_importar_saldos_iniciais', {
    p_itens: payload,
  });

  if (error) {
    console.error('[Balcony] Erro na RPC de importação JSON:', error);
    return { ok: false, error: 'Falha ao importar os saldos iniciais. Revise os itens e tente novamente.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/importar');

  return {
    ok: true,
    clientesCriados: Number(data?.clientes_criados ?? 0),
    saldosLancados: Number(data?.saldos_lancados ?? 0),
  };
}

export async function atualizarTaxaCreditoAction(
  taxaTexto: string,
): Promise<{ ok: boolean; error?: string; taxaAtualizada?: number }> {
  const operador = await exigirOperadorAtual();
  const parsed = taxaCreditoSchema.safeParse(taxaTexto);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Informe uma taxa válida entre 0% e 50%.',
    };
  }

  const taxaArredondada = Math.round(parsed.data * 100) / 100;
  const supabase = await createClient();
  const { error } = await supabase
    .from('configuracoes_operacionais')
    .update({
      taxa_credito_pct: taxaArredondada,
      updated_at: new Date().toISOString(),
      updated_by: operador.id,
    })
    .eq('id', 1);

  if (error) {
    console.error('[Balcony] Erro ao atualizar taxa de crédito:', error);
    return { ok: false, error: 'Não foi possível salvar a taxa de crédito.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/importar');
  return { ok: true, taxaAtualizada: taxaArredondada };
}
