import { DomainError } from '@/types/balcony';

export const TAXA_CREDITO_PADRAO_PCT = 5;

export interface CalculoCreditoResultado {
  valorBaseCentavos: number;
  taxaAplicadaPct: number;
  acrescimoCentavos: number;
  valorMaquininhaCentavos: number;
}

/**
 * Aplica a taxa configurável do cartão de Crédito (padrão 5%) sobre o valor base em centavos.
 * Exemplo: R$ 50,00 abatido (5000 centavos) com 5% -> acréscimo 250 centavos -> maquininha 5250 (R$ 52,50).
 */
export function calcularValorComTaxaCredito(
  valorBaseCentavos: number,
  taxaCreditoPct: number = TAXA_CREDITO_PADRAO_PCT,
): CalculoCreditoResultado {
  if (!Number.isSafeInteger(valorBaseCentavos) || valorBaseCentavos <= 0) {
    throw new DomainError(
      'VALOR_CREDITO_INVALIDO',
      'O valor base para cálculo do crédito deve ser um inteiro positivo em centavos.',
    );
  }
  if (!Number.isFinite(taxaCreditoPct) || taxaCreditoPct < 0 || taxaCreditoPct > 50) {
    throw new DomainError(
      'TAXA_CREDITO_INVALIDA',
      'A taxa de crédito deve estar entre 0% e 50%.',
    );
  }

  // Converte taxa percentual para basis points (5.00% -> 500) e deriva taxaAplicadaPct exatamente dos mesmos bps
  const basisPoints = Math.round(taxaCreditoPct * 100);
  const acrescimoCentavos = Math.round((valorBaseCentavos * basisPoints) / 10000);
  const valorMaquininhaCentavos = valorBaseCentavos + acrescimoCentavos;

  if (!Number.isSafeInteger(valorMaquininhaCentavos)) {
    throw new DomainError('VALOR_FORA_DO_LIMITE', 'O valor calculado excede o limite suportado.');
  }

  return {
    valorBaseCentavos,
    taxaAplicadaPct: basisPoints / 100,
    acrescimoCentavos,
    valorMaquininhaCentavos,
  };
}
