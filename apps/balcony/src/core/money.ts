import { DomainError } from '@/types/balcony';

export const MAX_VALOR_CENTAVOS = 100_000_000;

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

export type OperadorCalc = '+' | '-' | '*' | '/';

const PRECEDENCIA_CALC: Record<OperadorCalc, number> = {
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
};

const SIMBOLO_EXIBICAO_CALC: Record<OperadorCalc, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
};

export function normalizarOperadorCalc(op: string): OperadorCalc | null {
  const limpo = op.trim();
  if (limpo === '+') return '+';
  if (limpo === '-' || limpo === '−') return '-';
  if (limpo === '*' || limpo === '×' || limpo === 'x' || limpo === 'X') return '*';
  if (limpo === '/' || limpo === '÷') return '/';
  return null;
}

export function simboloOperadorCalc(op: OperadorCalc): string {
  return SIMBOLO_EXIBICAO_CALC[op];
}

export function formatarCentavosVisor(centavos: number): string {
  const truncado = Math.trunc(centavos);
  const negativo = truncado < 0;
  const abs = Math.abs(truncado);
  const reais = Math.floor(abs / 100);
  const dec = abs % 100;
  if (dec === 0) return `${negativo ? '-' : ''}${reais}`;
  return `${negativo ? '-' : ''}${reais},${String(dec).padStart(2, '0')}`;
}

/**
 * Avalia uma expressão da calculadora de balcão com precedência matemática
 * (× e ÷ antes de + e −) operando exclusivamente em centavos inteiros.
 */
export function avaliarFitinhaCalculadora(expressao: string): {
  totalCentavos: number;
  fitinhaNormalizada: string;
  itensCentavos: number[];
} {
  const normalizada = expressao
    .replace(/−/g, '-')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/')
    .trim();

  if (!normalizada) {
    throw new DomainError('FITINHA_VAZIA', 'A calculadora não possui valores para calcular.');
  }

  const partes = normalizada
    .split(/\s*([+\-*/])\s*/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (partes.length === 0 || partes.length % 2 === 0) {
    throw new DomainError('FITINHA_INVALIDA', 'Expressão da calculadora incompleta.');
  }

  const itensCentavos: number[] = [];
  const operadores: OperadorCalc[] = [];

  for (let i = 0; i < partes.length; i += 1) {
    if (i % 2 === 0) {
      const centavos = parseReaisParaCentavos(partes[i]);
      if (partes.length === 1 && centavos <= 0) {
        throw new DomainError('ITEM_ZERO', 'O valor na calculadora deve ser maior que zero.');
      }
      itensCentavos.push(centavos);
    } else {
      const op = normalizarOperadorCalc(partes[i]);
      if (!op) {
        throw new DomainError('OPERADOR_INVALIDO', `Operador inválido: "${partes[i]}".`);
      }
      operadores.push(op);
    }
  }

  // Passo 1: resolve multiplicação e divisão da esquerda para a direita
  const valoresPosMult: number[] = [itensCentavos[0]];
  const opsSomaSub: Array<'+' | '-'> = [];

  for (let i = 0; i < operadores.length; i += 1) {
    const op = operadores[i];
    const proximo = itensCentavos[i + 1];

    if (op === '*') {
      const anterior = valoresPosMult[valoresPosMult.length - 1];
      const prod = Math.round((anterior * proximo) / 100);
      if (!Number.isSafeInteger(prod) || Math.abs(prod) > MAX_VALOR_CENTAVOS) {
        throw new DomainError('VALOR_FORA_DO_LIMITE', 'O total da calculadora excede o limite suportado.');
      }
      valoresPosMult[valoresPosMult.length - 1] = prod;
    } else if (op === '/') {
      if (proximo <= 0) {
        throw new DomainError('DIVISAO_POR_ZERO', 'Não é possível dividir por zero.');
      }
      const anterior = valoresPosMult[valoresPosMult.length - 1];
      const div = Math.round((anterior * 100) / proximo);
      if (!Number.isSafeInteger(div) || Math.abs(div) > MAX_VALOR_CENTAVOS) {
        throw new DomainError('VALOR_FORA_DO_LIMITE', 'O total da calculadora excede o limite suportado.');
      }
      valoresPosMult[valoresPosMult.length - 1] = div;
    } else {
      opsSomaSub.push(op);
      valoresPosMult.push(proximo);
    }
  }

  // Passo 2: resolve soma e subtração da esquerda para a direita
  let totalCentavos = valoresPosMult[0];
  for (let i = 0; i < opsSomaSub.length; i += 1) {
    const op = opsSomaSub[i];
    const proximo = valoresPosMult[i + 1];
    totalCentavos = op === '+' ? totalCentavos + proximo : totalCentavos - proximo;
  }

  if (!Number.isSafeInteger(totalCentavos) || Math.abs(totalCentavos) > MAX_VALOR_CENTAVOS) {
    throw new DomainError('VALOR_FORA_DO_LIMITE', 'O total da calculadora excede o limite suportado.');
  }

  const formatNum = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
  let fitinhaNormalizada = formatNum(itensCentavos[0]);
  for (let i = 0; i < operadores.length; i += 1) {
    const op = operadores[i];
    const opLabel = op === '+' ? '+' : SIMBOLO_EXIBICAO_CALC[op];
    fitinhaNormalizada += ` ${opLabel} ${formatNum(itensCentavos[i + 1])}`;
  }

  return { totalCentavos, fitinhaNormalizada, itensCentavos };
}

/**
 * Calcula o valor exibido no visor principal ao pressionar um operador:
 * resolve apenas os termos finais com precedência >= ao próximo operador,
 * preservando somas pendentes quando entra × ou ÷ (ex.: "10 + 3 ×" exibe "3").
 */
export function resolverParcialAoOperar(
  tokensAnteriores: string[],
  valorAtual: string,
  proximoOperador: OperadorCalc,
): number {
  const seq = [...tokensAnteriores, valorAtual];
  const precAlvo = PRECEDENCIA_CALC[proximoOperador];

  // Retrocede até o último operador de precedência estritamente menor
  let inicioSlice = 0;
  for (let i = seq.length - 2; i >= 1; i -= 2) {
    const op = normalizarOperadorCalc(seq[i]);
    if (op && PRECEDENCIA_CALC[op] < precAlvo) {
      inicioSlice = i + 1;
      break;
    }
  }

  const subExpr = seq.slice(inicioSlice).join(' ');
  return avaliarFitinhaCalculadora(subExpr).totalCentavos;
}
