import { describe, expect, it } from 'vitest';
import { pontuarBuscaCliente } from '@/core/busca';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { validarJsonImportacaoCaderno } from '@/core/import-json';
import {
  calcularSaldoCentavos,
  gerarLinkComprovanteWhatsApp,
  prepararBaixaFiado,
  prepararEstorno,
} from '@/core/ledger';
import {
  avaliarFitinhaCalculadora,
  formatarCentavosParaBRL,
  parseReaisParaCentavos,
  resolverParcialAoOperar,
} from '@/core/money';
import { DomainError, MovimentoFiado } from '@/types/balcony';

describe('Core Financeiro — Money & Calculadora (US-03)', () => {
  it('converte reais pt-BR e decimais para centavos inteiros sem float drift', () => {
    expect(parseReaisParaCentavos('10,50')).toBe(1050);
    expect(parseReaisParaCentavos('R$ 1.250,35')).toBe(125035);
    expect(parseReaisParaCentavos(18.0)).toBe(1800);
    expect(formatarCentavosParaBRL(10500)).toBe('R$ 105,00');
  });

  it('rejeita entradas monetárias malformadas que poderiam multiplicar valor (regressão A-01)', () => {
    expect(() => parseReaisParaCentavos('10.50,00')).toThrowError(DomainError);
    expect(() => parseReaisParaCentavos('1.2.3,50')).toThrowError(DomainError);
    expect(() => parseReaisParaCentavos('1.250')).toThrowError(DomainError);
    expect(() => formatarCentavosParaBRL(Number.NaN)).toThrowError(DomainError);
  });

  it('avalia fitinha da calculadora com precisão exata (US-03 Cenário 1)', () => {
    const res = avaliarFitinhaCalculadora('10.00 + 5,50 + 2.50');
    expect(res.totalCentavos).toBe(1800);
    expect(res.fitinhaNormalizada).toBe('10.00 + 5.50 + 2.50');
    expect(res.itensCentavos).toEqual([1000, 550, 250]);
  });

  it('aplica precedência matemática (× e ÷ antes de + e −) e cálculo parcial de visor', () => {
    expect(avaliarFitinhaCalculadora('10 + 3 × 2').totalCentavos).toBe(1600);
    expect(avaliarFitinhaCalculadora('10 − 2,50').totalCentavos).toBe(750);
    expect(avaliarFitinhaCalculadora('10 ÷ 3').totalCentavos).toBe(333);
    expect(() => avaliarFitinhaCalculadora('10 ÷ 0')).toThrowError(DomainError);

    expect(resolverParcialAoOperar(['1', '+'], '2', '+')).toBe(300);
    expect(resolverParcialAoOperar(['10', '+'], '3', '*')).toBe(300);
    expect(resolverParcialAoOperar(['10', '+', '3', '*'], '2', '+')).toBe(1600);
  });

  it('aplica +5% no Crédito com precisão em centavos ímpares e limites de taxa (US-03 Cenário 2)', () => {
    const res = calcularValorComTaxaCredito(10000, 5);
    expect(res).toMatchObject({
      valorBaseCentavos: 10000,
      taxaAplicadaPct: 5,
      acrescimoCentavos: 500,
      valorMaquininhaCentavos: 10500,
    });

    // Centavos ímpares: R$ 10,10 * 5% = 50,5 centavos -> arredonda para 51 centavos
    expect(calcularValorComTaxaCredito(1010, 5).acrescimoCentavos).toBe(51);
    expect(calcularValorComTaxaCredito(1000, 0).acrescimoCentavos).toBe(0);
    expect(calcularValorComTaxaCredito(1000, 50).acrescimoCentavos).toBe(500);
    expect(() => calcularValorComTaxaCredito(1000, 50.01)).toThrowError(DomainError);
  });
});

describe('Core Financeiro — Baixa Mista/Parcial & Regra +5% Crédito (US-05)', () => {
  it('calcula pagamento parcial misto (Dinheiro R$ 30 + Crédito R$ 50) com +5% apenas no Crédito (US-05 Cenário 1)', () => {
    const resumo = prepararBaixaFiado({
      saldoAtualCentavos: 10000,
      taxaCreditoPct: 5,
      parcelas: [
        { metodo: 'DINHEIRO', valorAbatidoCentavos: 3000 },
        { metodo: 'CREDITO', valorAbatidoCentavos: 5000 },
      ],
    });

    expect(resumo.totalAbatidoCentavos).toBe(8000);
    expect(resumo.totalAcrescimoCreditoCentavos).toBe(250);
    expect(resumo.totalRecebidoBrutoCentavos).toBe(8250);
    expect(resumo.saldoRestanteCentavos).toBe(2000);
    expect(resumo.detalhes[1]).toMatchObject({
      metodo: 'CREDITO',
      valorAbatidoCentavos: 5000,
      acrescimoCreditoCentavos: 250,
      valorMaquininhaCentavos: 5250,
    });
  });

  it('bloqueia estritamente baixa acima da dívida atual e método inválido (US-05 Cenário 2)', () => {
    expect(() =>
      prepararBaixaFiado({
        saldoAtualCentavos: 2000,
        parcelas: [{ metodo: 'PIX', valorAbatidoCentavos: 2500 }],
      }),
    ).toThrowError(DomainError);

    expect(() =>
      prepararBaixaFiado({
        saldoAtualCentavos: 2000,
        parcelas: [{ metodo: 'CHEQUE' as any, valorAbatidoCentavos: 1000 }],
      }),
    ).toThrowError(/inválido/i);
  });
});

describe('Core Financeiro — Estorno Auditado no Ledger (US-06)', () => {
  const movimentoOriginal: MovimentoFiado = {
    id: 'mov-1',
    clienteId: 'cli-1',
    tipo: 'COMPRA',
    valorCentavos: 5000,
    operadorId: 'op-paulo',
    createdAt: '2026-12-07T15:00:00Z',
  };

  it('gera lançamento inverso e zera saldo ao estornar lançamento errado (US-06 Cenário 1)', () => {
    const estorno = prepararEstorno({
      movimentoAlvo: movimentoOriginal,
      movimentosExistentes: [movimentoOriginal],
      motivo: 'Valor digitado errado',
    });

    expect(estorno).toEqual({
      estornoDeId: 'mov-1',
      valorCentavos: -5000,
      motivoEstorno: 'Valor digitado errado',
    });

    const saldoFinal = calcularSaldoCentavos([
      movimentoOriginal,
      {
        id: 'mov-2',
        clienteId: 'cli-1',
        tipo: 'ESTORNO',
        valorCentavos: estorno.valorCentavos,
        estornoDeId: estorno.estornoDeId,
        motivoEstorno: estorno.motivoEstorno,
        operadorId: 'op-ana',
        createdAt: '2026-12-07T15:05:00Z',
      },
    ]);
    expect(saldoFinal).toBe(0);
  });

  it('bloqueia estorno sem motivo, estorno de ESTORNO e estorno duplicado (US-06 Cenário 2)', () => {
    expect(() =>
      prepararEstorno({
        movimentoAlvo: movimentoOriginal,
        movimentosExistentes: [movimentoOriginal],
        motivo: '  ',
      }),
    ).toThrowError(/motivo/i);

    const jaEstornado: MovimentoFiado = {
      id: 'mov-estorno',
      clienteId: 'cli-1',
      tipo: 'ESTORNO',
      valorCentavos: -5000,
      estornoDeId: 'mov-1',
      motivoEstorno: 'Valor errado',
      operadorId: 'op-paulo',
      createdAt: '2026-12-07T15:05:00Z',
    };

    expect(() =>
      prepararEstorno({
        movimentoAlvo: jaEstornado,
        movimentosExistentes: [movimentoOriginal, jaEstornado],
        motivo: 'Estornar estorno',
      }),
    ).toThrowError(/já é um estorno/i);

    try {
      prepararEstorno({
        movimentoAlvo: movimentoOriginal,
        movimentosExistentes: [movimentoOriginal, jaEstornado],
        motivo: 'Tentando estornar novamente',
      });
      expect.fail('Deveria lançar LANCAMENTO_JA_ESTORNADO');
    } catch (err: any) {
      expect(err.code).toBe('LANCAMENTO_JA_ESTORNADO');
    }
  });
});

describe('Core Financeiro — Importador JSON do Caderno (US-07)', () => {
  it('valida JSON e identifica clientes NOVOS vs EXISTENTES na pré-visualização (US-07 Cenário 1)', () => {
    const json = JSON.stringify([
      { apelido_balcao: 'Fabiana Social', valor: '85,50', whatsapp: '11999998888' },
      { apelido_balcao: 'Seu João', valor: 40, observacao: 'Caderno folha 12' },
    ]);

    const res = validarJsonImportacaoCaderno(json, ['fabiana social']);
    expect(res.valido).toBe(true);
    expect(res.itens).toHaveLength(2);
    expect(res.itens[0]).toMatchObject({
      apelidoBalcao: 'Fabiana Social',
      saldoCentavos: 8550,
      statusCliente: 'EXISTENTE',
    });
    expect(res.itens[1]).toMatchObject({
      apelidoBalcao: 'Seu João',
      saldoCentavos: 4000,
      statusCliente: 'NOVO',
    });
  });

  it('rejeita JSON com valor <= 0 e apelidos duplicados dentro do mesmo lote (US-07 Cenário 3 + regressão M-02)', () => {
    const jsonValorNegativo = JSON.stringify([
      { apelido_balcao: 'Fabiana Cab', valor: 50 },
      { apelido_balcao: 'Carlos', valor: -10 },
    ]);

    const resNeg = validarJsonImportacaoCaderno(jsonValorNegativo);
    expect(resNeg.valido).toBe(false);
    expect(resNeg.erros[0]).toMatchObject({
      indice: 1,
      campo: 'valor',
    });

    const jsonDuplicado = JSON.stringify([
      { apelido_balcao: 'Seu João', valor: 40 },
      { apelido_balcao: 'seu joão', valor: 25 },
    ]);
    const resDup = validarJsonImportacaoCaderno(jsonDuplicado);
    expect(resDup.valido).toBe(false);
    expect(resDup.erros[0]).toMatchObject({
      indice: 1,
      campo: 'apelido_balcao',
    });
  });
});

describe('Core Financeiro — Comprovante WhatsApp R$ 0 (US-08)', () => {
  it('gera link wa.me determinístico com quem retirou, saldo e suporte a DDD 55 (regressão M-01)', () => {
    const link = gerarLinkComprovanteWhatsApp({
      apelidoBalcao: 'Seu João',
      whatsapp: '(11) 98765-4321',
      semWhatsapp: false,
      acao: 'COMPRA',
      valorCentavos: 2500,
      saldoAtualCentavos: 6500,
      retiradoPor: 'Filha Maria',
      dataFormatada: '07/12/2026 16:00',
    });

    expect(link).toContain('https://wa.me/5511987654321?text=');
    const decoded = decodeURIComponent(link!.split('?text=')[1]);
    expect(decoded).toContain('R$ 25,00');
    expect(decoded).toContain('Filha Maria');
    expect(decoded).toContain('R$ 65,00');

    // Regressão DDD 55 (11 dígitos sem DDI deve receber prefixo 55)
    const linkDdd55 = gerarLinkComprovanteWhatsApp({
      apelidoBalcao: 'Cliente RS',
      whatsapp: '(55) 99999-8888',
      semWhatsapp: false,
      acao: 'PAGAMENTO',
      valorCentavos: 1000,
      saldoAtualCentavos: 0,
      dataFormatada: '07/12/2026',
    });
    expect(linkDdd55).toContain('https://wa.me/5555999998888?text=');

    // Já com DDI 55 (13 dígitos) não deve duplicar
    const linkComDdi = gerarLinkComprovanteWhatsApp({
      apelidoBalcao: 'Cliente RS DDI',
      whatsapp: '+55 (55) 99999-8888',
      semWhatsapp: false,
      acao: 'PAGAMENTO',
      valorCentavos: 1000,
      saldoAtualCentavos: 0,
      dataFormatada: '07/12/2026',
    });
    expect(linkComDdi).toContain('https://wa.me/5555999998888?text=');
  });

  it('gera resumo de saldo via modo SALDO sem simular compra de R$ 0,00 (regressão A-02)', () => {
    const linkSaldo = gerarLinkComprovanteWhatsApp({
      apelidoBalcao: 'Seu João',
      whatsapp: '11987654321',
      semWhatsapp: false,
      acao: 'SALDO',
      valorCentavos: 0,
      saldoAtualCentavos: 8550,
      dataFormatada: '08/12/2026',
    });

    expect(linkSaldo).toContain('https://wa.me/5511987654321?text=');
    const decoded = decodeURIComponent(linkSaldo!.split('?text=')[1]);
    expect(decoded).toContain('Resumo do seu fiado em 08/12/2026:');
    expect(decoded).toContain('R$ 85,50');
    expect(decoded).not.toContain('Compra no fiado');
    expect(decoded).not.toContain('+R$ 0,00');
  });

  it('retorna null para clientes marcados como sem_whatsapp (US-08 Cenário 2)', () => {
    const link = gerarLinkComprovanteWhatsApp({
      apelidoBalcao: 'Dona Maria',
      whatsapp: '11987654321',
      semWhatsapp: true,
      acao: 'COMPRA',
      valorCentavos: 1000,
      saldoAtualCentavos: 1000,
      dataFormatada: '07/12/2026',
    });
    expect(link).toBeNull();
  });
});

describe('Busca Inteligente de Clientes (Fuzzy)', () => {
  it('associa erros de digitação e inversões como Enledian -> Eneldina', () => {
    expect(pontuarBuscaCliente('Enledian', 'Eneldina')).toBeGreaterThan(0);
    expect(pontuarBuscaCliente('jose', 'José da Silva')).toBeGreaterThan(0);
    expect(pontuarBuscaCliente('Enledian', 'Carlos Alberto')).toBe(0);
  });
});
