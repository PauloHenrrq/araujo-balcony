export type MetodoPagamento =
  | 'DINHEIRO'
  | 'PIX_NUBANK'
  | 'PIX_PICPAY'
  | 'DEBITO'
  | 'CREDITO';

export type MetodoDigital = Exclude<MetodoPagamento, 'DINHEIRO'>;

export type TipoMovimentoFiado =
  | 'COMPRA'
  | 'SALDO_INICIAL'
  | 'PAGAMENTO'
  | 'ESTORNO';

export interface MovimentoFiado {
  id: string;
  clienteId: string;
  tipo: TipoMovimentoFiado;
  valorCentavos: number;
  historicoCalculadora?: string | null;
  retiradoPor?: string | null;
  estornoDeId?: string | null;
  motivoEstorno?: string | null;
  operadorId: string;
  createdAt: string;
}

export interface ParcelaPagamentoInput {
  metodo: MetodoPagamento;
  /** Valor que será abatido da dívida do fiado (em centavos inteiros) */
  valorAbatidoCentavos: number;
}

export interface ParcelaPagamentoCalculada {
  metodo: MetodoPagamento;
  valorAbatidoCentavos: number;
  taxaAplicadaPct: number;
  acrescimoCreditoCentavos: number;
  valorMaquininhaCentavos: number;
}

export interface ResumoBaixaFiado {
  totalAbatidoCentavos: number;
  totalAcrescimoCreditoCentavos: number;
  totalRecebidoBrutoCentavos: number;
  saldoRestanteCentavos: number;
  detalhes: ParcelaPagamentoCalculada[];
}

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
