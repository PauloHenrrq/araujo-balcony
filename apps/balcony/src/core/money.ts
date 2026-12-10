import { DomainError } from '@/types/balcony';

const REGEX_PTBR_MILHAR = /^\d{1,3}(\.\d{3})+,\d{1,2}$/;
const REGEX_PTBR_SIMPLES = /^\d+(,\d{1,2})?$/;
const REGEX_DECIMAL_PONTO = /^\d+(\.\d{1,2})?$/;

/**
 * Converte um valor monetário em reais (string pt-BR/en-US ou number) para centavos inteiros.
 * Rejeita valores negativos, NaN, agrupamentos inválidos (ex.: "10.50,00") ou > 2 casas decimais.
 */
export function parseReaisParaCentavos(valor: string | number): number {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor < 0) {
      throw new DomainError('VALOR_INVALIDO', 'O valor monetário deve ser um número positivo.');
    }
    const arredondado = Math.round(valor * 100);
    if (Math.abs(valor * 100 - arredondado) > 1e-6) {
      throw new DomainError(
        'CASAS_DECIMAIS_INVALIDAS',
        'O valor monetário deve ter no máximo 2 casas decimais.',
      );
    }
    if (!Number.isSafeInteger(arredondado)) {
      throw new DomainError('VALOR_FORA_DO_LIMITE', 'Valor monetário excede o limite suportado.');
    }
    return arredondado;
  }

  const limpo = valor.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!limpo) {
    throw new DomainError('VALOR_VAZIO', 'Informe um valor monetário.');
  }

  let normalizado: string;
  if (REGEX_PTBR_MILHAR.test(limpo)) {
    normalizado = limpo.replace(/\./g, '').replace(',', '.');
  } else if (REGEX_PTBR_SIMPLES.test(limpo)) {
    normalizado = limpo.replace(',', '.');
  } else if (REGEX_DECIMAL_PONTO.test(limpo)) {
    normalizado = limpo;
  } else {
    throw new DomainError(
      'VALOR_FORMATO_INVALIDO',
      `Valor monetário inválido: "${valor}". Use formato como 10,50, 1.250,50 ou 10.50.`,
    );
  }

  const [inteiroStr, decimalStr = ''] = normalizado.split('.');
  const centavos = Number(inteiroStr) * 100 + Number(decimalStr.padEnd(2, '0'));
  if (!Number.isSafeInteger(centavos)) {
    throw new DomainError('VALOR_FORA_DO_LIMITE', 'Valor monetário excede o limite suportado.');
  }
  return centavos;
}

/**
 * Formata centavos inteiros no padrão brasileiro (ex.: 10500 -> "R$ 105,00").
 */
export function formatarCentavosParaBRL(centavos: number): string {
  if (!Number.isFinite(centavos) || !Number.isSafeInteger(Math.trunc(centavos))) {
    throw new DomainError('VALOR_INVALIDO', 'Valor em centavos inválido para formatação.');
  }

  const negativo = centavos < 0;
  const absoluto = Math.abs(Math.trunc(centavos));
  const reais = Math.floor(absoluto / 100);
  const resto = String(absoluto % 100).padStart(2, '0');
  const reaisFormatado = reais.toLocaleString('pt-BR');
  return `${negativo ? '-' : ''}R$ ${reaisFormatado},${resto}`;
}

/**
 * Formata centavos inteiros para campo decimal pt-BR editável (ex.: 10500 -> "105,00").
 */
export function formatarCentavosParaInput(centavos: number): string {
  return (Math.trunc(centavos) / 100).toFixed(2).replace('.', ',');
}

/**
 * Avalia uma "fitinha" de soma da calculadora de balcão (ex.: "10.00 + 5,50 + 2.50")
 * operando exclusivamente em centavos inteiros (sem eval e sem erro de ponto flutuante).
 */
export function avaliarFitinhaCalculadora(expressao: string): {
  totalCentavos: number;
  fitinhaNormalizada: string;
  itensCentavos: number[];
} {
  const partes = expressao
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);

  if (partes.length === 0) {
    throw new DomainError('FITINHA_VAZIA', 'A calculadora não possui valores para somar.');
  }

  const itensCentavos = partes.map((parte) => {
    const centavos = parseReaisParaCentavos(parte);
    if (centavos <= 0) {
      throw new DomainError('ITEM_ZERO', 'Cada item somado na calculadora deve ser maior que zero.');
    }
    return centavos;
  });

  const totalCentavos = itensCentavos.reduce((acc, item) => acc + item, 0);
  if (!Number.isSafeInteger(totalCentavos)) {
    throw new DomainError('VALOR_FORA_DO_LIMITE', 'O total da calculadora excede o limite suportado.');
  }

  const fitinhaNormalizada = itensCentavos
    .map((c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`)
    .join(' + ');

  return { totalCentavos, fitinhaNormalizada, itensCentavos };
}
