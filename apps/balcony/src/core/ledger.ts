import {
  DomainError,
  MetodoPagamento,
  MovimentoFiado,
  ParcelaPagamentoCalculada,
  ParcelaPagamentoInput,
  ResumoBaixaFiado,
} from '@/types/balcony';
import { calcularValorComTaxaCredito, TAXA_CREDITO_PADRAO_PCT } from './credito';
import { formatarCentavosParaBRL } from './money';

const METODOS_PAGAMENTO_VALIDOS = new Set<MetodoPagamento>([
  'DINHEIRO',
  'PIX',
  'DEBITO',
  'CREDITO',
]);

/**
 * Calcula o saldo devedor atual (em centavos) a partir da soma algébrica do Ledger imutável.
 */
export function calcularSaldoCentavos(movimentos: MovimentoFiado[]): number {
  return movimentos.reduce((acc, mov) => acc + mov.valorCentavos, 0);
}

/**
 * Retorna o conjunto de IDs de movimentos que já foram estornados no Ledger.
 */
export function obterIdsEstornados(movimentos: MovimentoFiado[]): Set<string> {
  const estornados = new Set<string>();
  for (const mov of movimentos) {
    if (mov.tipo === 'ESTORNO' && mov.estornoDeId) {
      estornados.add(mov.estornoDeId);
    }
  }
  return estornados;
}

/**
 * Valida e calcula uma baixa total, parcial ou mista de fiado.
 * Regra US-05:
 * - Bloqueia estritamente qualquer abatimento total maior que o saldo devedor atual.
 * - Aplica a taxa de crédito (+5% configurável) somente sobre parcelas com metodo === 'CREDITO'.
 */
export function prepararBaixaFiado(params: {
  saldoAtualCentavos: number;
  parcelas: ParcelaPagamentoInput[];
  taxaCreditoPct?: number;
}): ResumoBaixaFiado {
  const { saldoAtualCentavos, parcelas, taxaCreditoPct = TAXA_CREDITO_PADRAO_PCT } = params;

  if (!Number.isSafeInteger(saldoAtualCentavos) || saldoAtualCentavos <= 0) {
    throw new DomainError(
      'SEM_DIVIDA_ABERTA',
      'Este cliente não possui saldo devedor aberto para baixa.',
    );
  }

  if (!parcelas || parcelas.length === 0) {
    throw new DomainError(
      'BAIXA_SEM_PARCELAS',
      'Informe pelo menos uma forma de pagamento para registrar a baixa.',
    );
  }

  const detalhes: ParcelaPagamentoCalculada[] = parcelas.map((parcela) => {
    if (!METODOS_PAGAMENTO_VALIDOS.has(parcela.metodo)) {
      throw new DomainError(
        'METODO_PAGAMENTO_INVALIDO',
        `Método de pagamento inválido: "${String(parcela.metodo)}".`,
      );
    }

    if (
      !Number.isSafeInteger(parcela.valorAbatidoCentavos) ||
      parcela.valorAbatidoCentavos <= 0 ||
      parcela.valorAbatidoCentavos > 100_000_000
    ) {
      throw new DomainError(
        'PARCELA_INVALIDA',
        'Cada parcela de pagamento deve estar entre R$ 0,01 e R$ 1.000.000,00.',
      );
    }

    if (parcela.metodo === 'CREDITO') {
      const calc = calcularValorComTaxaCredito(parcela.valorAbatidoCentavos, taxaCreditoPct);
      return {
        metodo: parcela.metodo,
        valorAbatidoCentavos: calc.valorBaseCentavos,
        taxaAplicadaPct: calc.taxaAplicadaPct,
        acrescimoCreditoCentavos: calc.acrescimoCentavos,
        valorMaquininhaCentavos: calc.valorMaquininhaCentavos,
      };
    }

    return {
      metodo: parcela.metodo,
      valorAbatidoCentavos: parcela.valorAbatidoCentavos,
      taxaAplicadaPct: 0,
      acrescimoCreditoCentavos: 0,
      valorMaquininhaCentavos: parcela.valorAbatidoCentavos,
    };
  });

  const totalAbatidoCentavos = detalhes.reduce((acc, d) => acc + d.valorAbatidoCentavos, 0);

  if (totalAbatidoCentavos > saldoAtualCentavos) {
    throw new DomainError(
      'BAIXA_ACIMA_DA_DIVIDA',
      `Valor a abater (${formatarCentavosParaBRL(totalAbatidoCentavos)}) excede a dívida atual (${formatarCentavosParaBRL(saldoAtualCentavos)}). Ajuste para um valor igual ou menor.`,
    );
  }

  const totalAcrescimoCreditoCentavos = detalhes.reduce(
    (acc, d) => acc + d.acrescimoCreditoCentavos,
    0,
  );
  const totalRecebidoBrutoCentavos = detalhes.reduce(
    (acc, d) => acc + d.valorMaquininhaCentavos,
    0,
  );
  const saldoRestanteCentavos = saldoAtualCentavos - totalAbatidoCentavos;

  return {
    totalAbatidoCentavos,
    totalAcrescimoCreditoCentavos,
    totalRecebidoBrutoCentavos,
    saldoRestanteCentavos,
    detalhes,
  };
}

/**
 * Valida e gera o payload do lançamento inverso de estorno auditado (US-06).
 * Bloqueia estorno sem motivo (>= 3 chars), valor zero, estorno de ESTORNO e estorno duplicado.
 */
export function prepararEstorno(params: {
  movimentoAlvo: MovimentoFiado;
  movimentosExistentes: MovimentoFiado[];
  motivo: string;
}): {
  estornoDeId: string;
  valorCentavos: number;
  motivoEstorno: string;
} {
  const { movimentoAlvo, movimentosExistentes, motivo } = params;
  const motivoLimpo = (motivo ?? '').trim();

  if (motivoLimpo.length < 3) {
    throw new DomainError(
      'MOTIVO_ESTORNO_OBRIGATORIO',
      'Informe o motivo do estorno (mínimo de 3 caracteres).',
    );
  }

  if (!Number.isSafeInteger(movimentoAlvo.valorCentavos) || movimentoAlvo.valorCentavos === 0) {
    throw new DomainError(
      'VALOR_ESTORNO_INVALIDO',
      'O lançamento selecionado possui valor inválido para estorno.',
    );
  }

  if (movimentoAlvo.tipo === 'ESTORNO') {
    throw new DomainError(
      'ESTORNO_DE_ESTORNO_PROIBIDO',
      'Não é permitido estornar um registro que já é um estorno.',
    );
  }

  const movimentosDoCliente = movimentosExistentes.filter(
    (m) => m.clienteId === movimentoAlvo.clienteId,
  );
  const idsEstornados = obterIdsEstornados(movimentosDoCliente);
  if (idsEstornados.has(movimentoAlvo.id)) {
    throw new DomainError(
      'LANCAMENTO_JA_ESTORNADO',
      'Este lançamento já foi estornado anteriormente.',
    );
  }

  return {
    estornoDeId: movimentoAlvo.id,
    valorCentavos: -movimentoAlvo.valorCentavos,
    motivoEstorno: motivoLimpo,
  };
}

/**
 * Gera o link determinístico custo R$ 0 (https://wa.me/...) para comprovante no WhatsApp (US-08).
 * Trata corretamente DDD 55 (ex.: "(55) 99999-8888" tem 11 dígitos -> prefixa DDI 55).
 */
export function gerarLinkComprovanteWhatsApp(params: {
  apelidoBalcao: string;
  whatsapp?: string | null;
  semWhatsapp?: boolean;
  acao: 'COMPRA' | 'PAGAMENTO' | 'SALDO';
  valorCentavos: number;
  saldoAtualCentavos: number;
  retiradoPor?: string | null;
  dataFormatada: string;
}): string | null {
  if (params.semWhatsapp || !params.whatsapp) {
    return null;
  }

  const digitos = params.whatsapp.replace(/\D/g, '');
  if (digitos.length < 10 || digitos.length > 13) {
    return null;
  }

  // Números brasileiros com DDI já incluído têm 12 (fixo) ou 13 (celular) dígitos começando com 55
  const jaTemDdiBrasil = digitos.startsWith('55') && digitos.length >= 12;
  const numeroComDdi = jaTemDdiBrasil ? digitos : `55${digitos}`;

  const linhas = [`*Mercadinho Araújo*`, `Olá, ${params.apelidoBalcao}!`];

  if (params.acao === 'SALDO') {
    linhas.push(`Resumo do seu fiado em ${params.dataFormatada}:`);
  } else {
    const sinal = params.acao === 'COMPRA' ? '+' : '-';
    const tituloAcao = params.acao === 'COMPRA' ? 'Compra no fiado' : 'Pagamento recebido';
    linhas.push(
      `${tituloAcao} em ${params.dataFormatada}: *${sinal}${formatarCentavosParaBRL(Math.abs(params.valorCentavos))}*`,
    );
  }

  if (params.acao === 'COMPRA' && params.retiradoPor?.trim()) {
    linhas.push(`Retirado por: ${params.retiradoPor.trim()}`);
  }

  linhas.push(`Saldo atual do fiado: *${formatarCentavosParaBRL(params.saldoAtualCentavos)}*`);

  const textoCodificado = encodeURIComponent(linhas.join('\n'));
  return `https://wa.me/${numeroComDdi}?text=${textoCodificado}`;
}
