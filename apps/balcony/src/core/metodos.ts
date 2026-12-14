import type { MetodoDigital, MetodoPagamento } from '@/types/balcony';

export const METODO_LABEL: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  DEBITO: 'Débito',
  CREDITO: 'Crédito',
};

export const METODOS_PAGAMENTO: Array<{ id: MetodoPagamento; label: string }> = [
  { id: 'DINHEIRO', label: 'Dinheiro' },
  { id: 'PIX', label: 'Pix' },
  { id: 'DEBITO', label: 'Débito' },
  { id: 'CREDITO', label: 'Crédito' },
];

export const METODOS_DIGITAIS: Array<{ id: MetodoDigital; label: string }> = [
  { id: 'PIX', label: 'Pix' },
  { id: 'DEBITO', label: 'Débito' },
  { id: 'CREDITO', label: 'Crédito' },
  { id: 'DINHEIRO', label: 'Dinheiro' },
];

export function labelMetodo(metodo: string): string {
  return METODO_LABEL[metodo] ?? metodo;
}
