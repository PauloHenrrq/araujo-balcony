'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { gerarLinkComprovanteWhatsApp, prepararBaixaFiado } from '@/core/ledger';
import { METODOS_DIGITAIS } from '@/core/metodos';
import { parseReaisParaCentavos } from '@/core/money';
import { formatarDataHoraBR } from '@/lib/date';
import { exigirOperadorAtual, getTaxaCreditoAtual } from '@/lib/supabase/auth';
import { createClient } from '@/lib/supabase/server';
import { DomainError, MetodoDigital, ParcelaPagamentoInput } from '@/types/balcony';

const MAX_VALOR_CENTAVOS = 100_000_000;

function parseValorMonetarioPositivo(
  valorTexto: string,
  contexto: string,
): { centavos?: number; error?: string } {
  try {
    const centavos = parseReaisParaCentavos(valorTexto);
    if (centavos <= 0 || centavos > MAX_VALOR_CENTAVOS) {
      return {
        error: `O valor ${contexto} deve estar entre R$ 0,01 e R$ 1.000.000,00.`,
      };
    }
    return { centavos };
  } catch (err: any) {
    return { error: err?.message ?? 'Valor inválido.' };
  }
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
    z
      .object({
        apelidoBalcao: z.string().trim().min(2).max(80),
        saldoCentavos: z.number().int().positive().max(MAX_VALOR_CENTAVOS),
        nomeReal: z.string().trim().max(120).nullable(),
        whatsapp: z.string().trim().max(25).nullable(),
        semWhatsapp: z.boolean(),
        observacao: z.string().trim().max(280).nullable(),
      })
      .superRefine((data, ctx) => {
        if (!data.semWhatsapp && data.whatsapp) {
          const digitos = data.whatsapp.replace(/\D/g, '');
          if (digitos.length < 10 || digitos.length > 13) {
            ctx.addIssue({
              code: 'custom',
              path: ['whatsapp'],
              message: `WhatsApp inválido para ${data.apelidoBalcao} (use DDD + número, 10 a 13 dígitos).`,
            });
          }
        }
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

export async function atualizarClienteAction(input: {
  clienteId: string;
  apelidoBalcao: string;
  nomeReal?: string;
  whatsapp?: string;
  semWhatsapp?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  await exigirOperadorAtual();

  if (!uuidSchema.safeParse(input.clienteId).success) {
    return { ok: false, error: 'Cliente inválido.' };
  }

  const parsed = novoClienteSchema.safeParse({
    apelidoBalcao: input.apelidoBalcao,
    nomeReal: input.nomeReal,
    whatsapp: input.whatsapp,
    semWhatsapp: Boolean(input.semWhatsapp),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('clientes')
    .update({
      apelido_balcao: parsed.data.apelidoBalcao,
      nome_real: parsed.data.nomeReal || null,
      whatsapp: parsed.data.semWhatsapp ? null : parsed.data.whatsapp || null,
      sem_whatsapp: parsed.data.semWhatsapp,
    })
    .eq('id', input.clienteId)
    .select('id')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'Este apelido de balcão já está em uso.' };
    }
    console.error('[Balcony] Erro ao atualizar cliente:', error);
    return { ok: false, error: 'Não foi possível atualizar os dados do cliente.' };
  }

  if (!data) {
    return { ok: false, error: 'Cliente não encontrado.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
  revalidatePath(`/clientes/${input.clienteId}`);
  return { ok: true };
}

export async function lancarFiadoNovoClienteRapidoAction(input: {
  apelidoBalcao: string;
  valorTexto: string;
  historicoCalculadora?: string;
  retiradoPor?: string;
}): Promise<{
  ok: boolean;
  error?: string;
  novoSaldoCentavos?: number;
}> {
  const operador = await exigirOperadorAtual();
  const parsed = novoClienteSchema.safeParse({
    apelidoBalcao: input.apelidoBalcao,
    nomeReal: '',
    whatsapp: '',
    semWhatsapp: false,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Apelido inválido.' };
  }

  const valorRes = parseValorMonetarioPositivo(input.valorTexto, 'do fiado');
  if (valorRes.error || valorRes.centavos == null) {
    return { ok: false, error: valorRes.error };
  }
  const valorCentavos = valorRes.centavos;

  const supabase = await createClient();
  const { data: novoCliente, error: createError } = await supabase
    .from('clientes')
    .insert({
      apelido_balcao: parsed.data.apelidoBalcao,
      nome_real: null,
      whatsapp: null,
      sem_whatsapp: false,
      created_by: operador.id,
    })
    .select('id')
    .single();

  if (createError) {
    if (createError.code === '23505') {
      return {
        ok: false,
        error: 'Este apelido já existe. Selecione o cliente na lista.',
      };
    }
    console.error('[Balcony] Erro ao criar cliente rápido:', createError);
    return { ok: false, error: 'Não foi possível criar o cliente rápido.' };
  }

  const historico = input.historicoCalculadora?.trim().slice(0, 500) || null;
  const retiradoPor = input.retiradoPor?.trim().slice(0, 120) || null;

  const { error: insertError } = await supabase.from('movimentos_fiado').insert({
    cliente_id: novoCliente.id,
    tipo: 'COMPRA',
    valor_centavos: valorCentavos,
    historico_calculadora: historico,
    retirado_por: retiradoPor,
    operador_id: operador.id,
  });

  if (insertError) {
    console.error('[Balcony] Erro ao lançar fiado para cliente rápido:', insertError);
    return {
      ok: false,
      error: 'Cliente criado, mas não foi possível lançar o valor. Tente selecioná-lo na lista.',
    };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
  revalidatePath(`/clientes/${novoCliente.id}`);
  return { ok: true, novoSaldoCentavos: valorCentavos };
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

  const valorRes = parseValorMonetarioPositivo(input.valorTexto, 'do fiado');
  if (valorRes.error || valorRes.centavos == null) {
    return { ok: false, error: valorRes.error };
  }
  const valorCentavos = valorRes.centavos;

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
        dataFormatada: formatarDataHoraBR(),
      })
    : null;

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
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
  const metodosValidos = METODOS_DIGITAIS.map((m) => m.id);
  if (!metodosValidos.includes(input.metodo)) {
    return { ok: false, error: 'Forma de pagamento digital inválida.' };
  }

  const historico = input.historicoCalculadora?.trim().slice(0, 500) || null;

  const valorRes = parseValorMonetarioPositivo(input.valorTexto, 'da venda');
  if (valorRes.error || valorRes.centavos == null) {
    return { ok: false, error: valorRes.error };
  }
  const valorBaseCentavos = valorRes.centavos;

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
  revalidatePath('/extrato');
  return { ok: true, valorBrutoCentavos, acrescimoCentavos };
}

export async function registrarBaixaFiadoAction(input: {
  clienteId: string;
  parcelas: ParcelaPagamentoInput[];
  quitandoMovimentoId?: string | null;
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

  const quitandoId = input.quitandoMovimentoId?.trim() || null;

  if (quitandoId && !uuidSchema.safeParse(quitandoId).success) {
    return { ok: false, error: 'Lançamento de fiado inválido.' };
  }

  if (!Array.isArray(input.parcelas) || input.parcelas.length === 0 || input.parcelas.length > 20) {
    return { ok: false, error: 'Informe entre 1 e 20 parcelas de pagamento.' };
  }

  const temCredito = input.parcelas.some((p) => p.metodo === 'CREDITO');
  const supabase = await createClient();
  const [{ data: clienteRow }, taxaCreditoPct] = await Promise.all([
    supabase
      .from('vw_saldos_clientes')
      .select('apelido_balcao, whatsapp, sem_whatsapp, ativo, saldo_centavos')
      .eq('cliente_id', input.clienteId)
      .maybeSingle(),
    temCredito ? getTaxaCreditoAtual() : Promise.resolve(5),
  ]);

  if (!clienteRow) {
    return { ok: false, error: 'Cliente não encontrado.' };
  }

  if (!clienteRow.ativo) {
    return { ok: false, error: 'Cliente inativo.' };
  }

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
    p_quitando_movimento_id: quitandoId,
  });

  if (error) {
    console.error('[Balcony] Erro na RPC de baixa:', error);
    const msg = error.message ?? '';
    if (msg.includes('Este lançamento já foi pago')) {
      return { ok: false, error: 'Este lançamento já foi pago.' };
    }
    if (msg.includes('Lançamento de fiado alvo não encontrado')) {
      return { ok: false, error: 'Lançamento de fiado não encontrado.' };
    }
    if (msg.includes('já estornado')) {
      return { ok: false, error: 'Não é possível pagar um lançamento já estornado.' };
    }
    if (msg.includes('excede a dívida atual')) {
      return { ok: false, error: 'O valor informado excede a dívida atual.' };
    }
    return {
      ok: false,
      error: 'Não foi possível registrar o pagamento. Verifique o saldo e tente novamente.',
    };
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
    dataFormatada: formatarDataHoraBR(),
  });

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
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
  await exigirOperadorAtual();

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
  const { error } = await supabase.rpc('rpc_estornar_movimento', {
    p_cliente_id: input.clienteId,
    p_movimento_id: input.movimentoId,
    p_motivo: motivoLimpo,
  });

  if (error) {
    console.error('[Balcony] Erro ao estornar movimento:', error);
    const msg = error.message ?? '';
    if (error.code === '23505' || msg.includes('estornado anteriormente')) {
      return { ok: false, error: 'Este lançamento já foi estornado anteriormente.' };
    }
    if (msg.includes('Reverta primeiro o pagamento')) {
      return {
        ok: false,
        error: 'Reverta primeiro o pagamento vinculado a este fiado.',
      };
    }
    if (msg.includes('não encontrado')) {
      return { ok: false, error: 'Lançamento não encontrado.' };
    }
    return { ok: false, error: 'Não foi possível estornar o lançamento.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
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
    if ((error.message ?? '').includes('inativo')) {
      return {
        ok: false,
        error: 'Um ou mais clientes referenciados na importação estão inativos.',
      };
    }
    return { ok: false, error: 'Falha ao importar os saldos iniciais. Revise os itens e tente novamente.' };
  }

  revalidatePath('/');
  revalidatePath('/clientes');
  revalidatePath('/extrato');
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
