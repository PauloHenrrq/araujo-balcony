'use client';

import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState, useTransition } from 'react';
import {
  atualizarClienteAction,
  estornarMovimentoAction,
  lancarFiadoAction,
  registrarBaixaFiadoAction,
} from '@/app/actions';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { gerarLinkComprovanteWhatsApp } from '@/core/ledger';
import { labelMetodo, METODOS_PAGAMENTO } from '@/core/metodos';
import {
  formatarCentavosParaBRL,
  formatarCentavosParaInput,
  parseReaisParaCentavos,
} from '@/core/money';
import { formatarDataHoraBR } from '@/lib/date';
import type { ClienteComSaldo, MovimentoDetalhado } from '@/lib/supabase/queries';
import type { MetodoPagamento, ParcelaPagamentoInput } from '@/types/balcony';
import { AppSelect } from './AppSelect';

interface ClienteExtratoClientProps {
  cliente: ClienteComSaldo;
  movimentos: MovimentoDetalhado[];
  taxaCreditoPct: number;
  extratoTruncado?: boolean;
}

interface ParcelaLinhaUI {
  id: number;
  metodo: MetodoPagamento;
  valorTexto: string;
}

const TIPO_MOVIMENTO_LABEL: Record<MovimentoDetalhado['tipo'], string> = {
  COMPRA: 'Compra',
  SALDO_INICIAL: 'Saldo inicial',
  PAGAMENTO: 'Pagamento',
  ESTORNO: 'Estorno',
};

function ClienteEditarForm({
  cliente,
  isPending,
  onSalvar,
  onCancelar,
}: {
  cliente: ClienteComSaldo;
  isPending: boolean;
  onSalvar: (dados: { nomeReal: string; whatsapp: string; semWhatsapp: boolean }) => void;
  onCancelar: () => void;
}) {
  const [nomeReal, setNomeReal] = useState(cliente.nomeReal ?? '');
  const [whatsapp, setWhatsapp] = useState(cliente.whatsapp ?? '');
  const [semWhatsapp, setSemWhatsapp] = useState(cliente.semWhatsapp);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSalvar({ nomeReal, whatsapp, semWhatsapp });
      }}
      className="space-y-2.5 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] p-3"
    >
      <div>
        <label
          htmlFor="edit-nome-real"
          className="mb-1 block text-xs font-medium text-[var(--muted)]"
        >
          Nome completo
        </label>
        <input
          id="edit-nome-real"
          type="text"
          enterKeyHint="done"
          maxLength={120}
          value={nomeReal}
          onChange={(e) => setNomeReal(e.target.value)}
          placeholder="Ex.: José da Silva"
          className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
        />
      </div>

      {!semWhatsapp && (
        <div>
          <label
            htmlFor="edit-whatsapp"
            className="mb-1 block text-xs font-medium text-[var(--muted)]"
          >
            WhatsApp (com DDD)
          </label>
          <input
            id="edit-whatsapp"
            type="tel"
            enterKeyHint="done"
            maxLength={25}
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="Ex.: 81 99999-9999"
            className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)]"
          />
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-[var(--ink)]">
        <input
          type="checkbox"
          checked={semWhatsapp}
          onChange={(e) => setSemWhatsapp(e.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        Cliente sem WhatsApp
      </label>

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-[40px] flex-1 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {isPending ? 'Salvando...' : 'Salvar informações'}
        </button>
        <button
          type="button"
          onClick={onCancelar}
          className="min-h-[40px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)]"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function ClienteExtratoClient({
  cliente,
  movimentos,
  taxaCreditoPct,
  extratoTruncado = false,
}: ClienteExtratoClientProps) {
  const nextParcelaId = useRef(2);
  const [painelAtivo, setPainelAtivo] = useState<'NENHUM' | 'BAIXA' | 'COMPRA' | 'ESTORNO'>('NENHUM');
  const [quitandoMovimentoId, setQuitandoMovimentoId] = useState<string | null>(null);
  const [parcelasUI, setParcelasUI] = useState<ParcelaLinhaUI[]>([
    { id: 1, metodo: 'DINHEIRO', valorTexto: '' },
  ]);
  const [valorCompra, setValorCompra] = useState('');
  const [retiradoPor, setRetiradoPor] = useState('');
  const [estornoAlvoId, setEstornoAlvoId] = useState<string | null>(null);
  const [motivoEstorno, setMotivoEstorno] = useState('');
  const [editandoDados, setEditandoDados] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<{
    mensagem: string;
    whatsappLink?: string | null;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const resumoBaixaPreview = useMemo(() => {
    let totalAbatido = 0;
    let totalAcrescimo = 0;
    let totalMaquininhaCredito = 0;
    let temErro = false;
    const maqCreditoPorLinha = new Map<number, number>();

    for (const p of parcelasUI) {
      if (!p.valorTexto.trim()) continue;
      try {
        const centavos = parseReaisParaCentavos(p.valorTexto);
        if (centavos <= 0) {
          temErro = true;
          continue;
        }
        totalAbatido += centavos;
        if (p.metodo === 'CREDITO') {
          const calc = calcularValorComTaxaCredito(centavos, taxaCreditoPct);
          totalAcrescimo += calc.acrescimoCentavos;
          totalMaquininhaCredito += calc.valorMaquininhaCentavos;
          maqCreditoPorLinha.set(p.id, calc.valorMaquininhaCentavos);
        }
      } catch {
        temErro = true;
      }
    }

    return {
      totalAbatido,
      totalAcrescimo,
      totalMaquininhaCredito,
      maqCreditoPorLinha,
      saldoRestante: cliente.saldoCentavos - totalAbatido,
      excedeDivida: totalAbatido > cliente.saldoCentavos,
      temErro,
    };
  }, [parcelasUI, cliente.saldoCentavos, taxaCreditoPct]);

  const linkResumoSaldo = useMemo(() => {
    return gerarLinkComprovanteWhatsApp({
      apelidoBalcao: cliente.apelidoBalcao,
      whatsapp: cliente.whatsapp,
      semWhatsapp: cliente.semWhatsapp,
      acao: 'SALDO',
      valorCentavos: 0,
      saldoAtualCentavos: cliente.saldoCentavos,
      dataFormatada: formatarDataHoraBR().slice(0, 10),
    });
  }, [cliente]);

  function adicionarParcela() {
    const id = nextParcelaId.current++;
    setParcelasUI((prev) => [...prev, { id, metodo: 'PIX', valorTexto: '' }]);
  }

  function removerParcela(id: number) {
    setParcelasUI((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  }

  function preencherQuitacaoTotal() {
    setQuitandoMovimentoId(null);
    setParcelasUI([
      {
        id: 1,
        metodo: parcelasUI[0]?.metodo ?? 'DINHEIRO',
        valorTexto: formatarCentavosParaInput(cliente.saldoCentavos),
      },
    ]);
  }

  function preencherPagamentoIndividual(mov: MovimentoDetalhado) {
    const pagamentoTravado = mov.valorCentavos <= cliente.saldoCentavos;
    const valorAlvo = pagamentoTravado ? mov.valorCentavos : cliente.saldoCentavos;
    if (valorAlvo <= 0) return;
    setErro(null);
    setSucesso(null);
    setEstornoAlvoId(null);
    setQuitandoMovimentoId(pagamentoTravado ? mov.id : null);
    setPainelAtivo('BAIXA');
    setParcelasUI([
      {
        id: nextParcelaId.current++,
        metodo: 'DINHEIRO',
        valorTexto: formatarCentavosParaInput(valorAlvo),
      },
    ]);
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30);
  }

  function handleConfirmarBaixa(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);

    const parcelas: ParcelaPagamentoInput[] = [];
    try {
      for (const p of parcelasUI) {
        if (!p.valorTexto.trim()) continue;
        const centavos = parseReaisParaCentavos(p.valorTexto);
        if (centavos <= 0) {
          setErro('Cada parcela preenchida deve ser maior que zero.');
          return;
        }
        parcelas.push({ metodo: p.metodo, valorAbatidoCentavos: centavos });
      }
    } catch (err: any) {
      setErro(err?.message ?? 'Valor inválido em uma das parcelas.');
      return;
    }

    if (parcelas.length === 0) {
      setErro('Informe o valor de pelo menos uma forma de pagamento.');
      return;
    }

    startTransition(async () => {
      try {
        const res = await registrarBaixaFiadoAction({
          clienteId: cliente.clienteId,
          parcelas,
          quitandoMovimentoId,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao registrar baixa.');
          return;
        }

        setPainelAtivo('NENHUM');
        setQuitandoMovimentoId(null);
        setParcelasUI([{ id: 1, metodo: 'DINHEIRO', valorTexto: '' }]);
        setSucesso({
          mensagem: `Baixa registrada: ${formatarCentavosParaBRL(res.totalAbatidoCentavos ?? 0)} abatidos. Saldo restante: ${formatarCentavosParaBRL(res.saldoRestanteCentavos ?? 0)}.`,
          whatsappLink: res.whatsappLink,
        });
      } catch {
        setErro('Falha de conexão ao registrar pagamento. Confira o extrato antes de repetir.');
      }
    });
  }

  function handleConfirmarCompra(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);

    startTransition(async () => {
      try {
        const res = await lancarFiadoAction({
          clienteId: cliente.clienteId,
          valorTexto: valorCompra,
          retiradoPor,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao lançar fiado.');
          return;
        }

        setValorCompra('');
        setRetiradoPor('');
        setPainelAtivo('NENHUM');
        setSucesso({
          mensagem: `Novo lançamento adicionado. Saldo atual: ${formatarCentavosParaBRL(res.novoSaldoCentavos ?? 0)}.`,
          whatsappLink: res.whatsappLink,
        });
      } catch {
        setErro('Falha de conexão ao lançar fiado. Confira o extrato antes de repetir.');
      }
    });
  }

  function handleConfirmarEstorno(movimentoId: string) {
    setErro(null);
    setSucesso(null);

    startTransition(async () => {
      try {
        const res = await estornarMovimentoAction({
          movimentoId,
          clienteId: cliente.clienteId,
          motivo: motivoEstorno,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao estornar lançamento.');
          return;
        }

        setEstornoAlvoId(null);
        setMotivoEstorno('');
        setPainelAtivo('NENHUM');
        setSucesso({
          mensagem: 'Lançamento estornado.',
        });
      } catch {
        setErro('Falha de conexão ao estornar. Confira o extrato antes de repetir.');
      }
    });
  }

  function handleSalvarDadosCliente(dados: {
    nomeReal: string;
    whatsapp: string;
    semWhatsapp: boolean;
  }) {
    setErro(null);
    setSucesso(null);

    startTransition(async () => {
      try {
        const res = await atualizarClienteAction({
          clienteId: cliente.clienteId,
          apelidoBalcao: cliente.apelidoBalcao,
          nomeReal: dados.nomeReal,
          whatsapp: dados.whatsapp,
          semWhatsapp: dados.semWhatsapp,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao atualizar cadastro.');
          return;
        }

        setEditandoDados(false);
        setSucesso({ mensagem: 'Cadastro do cliente atualizado.' });
      } catch {
        setErro('Falha de conexão ao atualizar cadastro.');
      }
    });
  }

  const cadastroIncompleto =
    !cliente.nomeReal?.trim() && !cliente.whatsapp?.trim() && !cliente.semWhatsapp;

  const labelSaldo =
    cliente.saldoCentavos > 0
      ? 'Saldo devedor'
      : cliente.saldoCentavos < 0
        ? 'Crédito a favor'
        : 'Quitado';

  const { pagamentosPorCompraId, movimentosOrdenados } = useMemo(() => {
    const porCompra = new Map<string, MovimentoDetalhado>();
    const vinculados = new Set<string>();
    const movimentosIds = new Set(movimentos.map((m) => m.id));

    for (const m of movimentos) {
      if (
        m.tipo === 'PAGAMENTO' &&
        !m.estornado &&
        m.quitandoMovimentoId &&
        movimentosIds.has(m.quitandoMovimentoId)
      ) {
        porCompra.set(m.quitandoMovimentoId, m);
        vinculados.add(m.id);
      }
    }

    const visiveis = movimentos.filter((m) => !vinculados.has(m.id));
    visiveis.sort((a, b) => {
      const pagoA = porCompra.has(a.id) ? 1 : 0;
      const pagoB = porCompra.has(b.id) ? 1 : 0;
      if (pagoA !== pagoB) return pagoA - pagoB;
      const dataA = porCompra.get(a.id)?.createdAt ?? a.createdAt;
      const dataB = porCompra.get(b.id)?.createdAt ?? b.createdAt;
      return new Date(dataB).getTime() - new Date(dataA).getTime();
    });

    return {
      pagamentosPorCompraId: porCompra,
      movimentosOrdenados: visiveis,
    };
  }, [movimentos]);

  const movEstornoSelecionado = estornoAlvoId
    ? movimentos.find((m) => m.id === estornoAlvoId) ?? null
    : null;
  const pagamentoTravado = quitandoMovimentoId !== null;

  return (
    <div
      className={`flex flex-1 flex-col gap-3 ${
        painelAtivo === 'BAIXA' || painelAtivo === 'COMPRA'
          ? 'pb-[10px] md:pb-0'
          : ''
      }`}
    >
      {painelAtivo === 'NENHUM' ? (
        <Link
          href="/clientes"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Clientes
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => {
            setPainelAtivo('NENHUM');
            setEstornoAlvoId(null);
            setQuitandoMovimentoId(null);
            setErro(null);
          }}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </button>
      )}

      {/* Cabeçalho do Cliente & Saldo (visível apenas na tela principal) */}
      {painelAtivo === 'NENHUM' && (
        <section className="space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setEditandoDados((v) => !v)}
              aria-expanded={editandoDados}
              aria-label="Editar dados do cliente"
              className="group flex flex-col items-start text-left"
            >
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-display text-xl font-bold text-[var(--ink)] transition group-hover:text-[var(--accent)]">
                  {cliente.apelidoBalcao}
                </span>
                <Pencil className="h-3.5 w-3.5 shrink-0 text-[var(--muted)] transition group-hover:text-[var(--accent)]" />
                {cadastroIncompleto && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--warn)]/35 bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warn)]">
                    <AlertTriangle className="h-2.5 w-2.5" />
                    Incompleto
                  </span>
                )}
              </span>
              {cliente.nomeReal && (
                <span className="text-xs text-[var(--muted)]">{cliente.nomeReal}</span>
              )}
            </button>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              {labelSaldo}
            </p>
            <p
              className={`font-display text-2xl font-bold tabular-nums ${
                cliente.saldoCentavos > 0
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--success)]'
              }`}
            >
              {formatarCentavosParaBRL(Math.abs(cliente.saldoCentavos))}
            </p>
          </div>
        </div>

        {editandoDados && (
          <ClienteEditarForm
            cliente={cliente}
            isPending={isPending}
            onSalvar={handleSalvarDadosCliente}
            onCancelar={() => setEditandoDados(false)}
          />
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={cliente.saldoCentavos <= 0}
            onClick={() => {
              setErro(null);
              setQuitandoMovimentoId(null);
              setParcelasUI([{ id: 1, metodo: 'DINHEIRO', valorTexto: '' }]);
              setPainelAtivo('BAIXA');
            }}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--success)] px-3 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
          >
            <Wallet className="h-4 w-4 shrink-0" />
            Receber
          </button>

          <button
            type="button"
            onClick={() => {
              setErro(null);
              setPainelAtivo('COMPRA');
            }}
            className="flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--accent)] px-3 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Lançar fiado
          </button>
        </div>

        {!cliente.semWhatsapp && linkResumoSaldo && (
          <a
            href={linkResumoSaldo}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-2 text-xs font-semibold text-[var(--success)]"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar saldo no WhatsApp
          </a>
        )}
        </section>
      )}

      {sucesso && (
        <div
          role="status"
          className="space-y-2.5 rounded-2xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-4 text-sm text-[var(--success)]"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="font-medium">{sucesso.mensagem}</p>
          </div>
          {sucesso.whatsappLink && (
            <a
              href={sucesso.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--success)] px-4 py-2 text-sm font-semibold text-white"
            >
              <MessageCircle className="h-4 w-4" />
              Enviar Comprovante no WhatsApp
            </a>
          )}
        </div>
      )}

      {erro && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm font-medium text-[var(--accent-deep)]"
        >
          {erro}
        </p>
      )}

      {/* Tela dedicada: Baixa Total, Parcial ou Mista */}
      {painelAtivo === 'BAIXA' && (
        <>
          {/* Valores Abatido e Restante em destaque separados no topo */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 text-center shadow-sm">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Abatido
              </span>
              <span className="mt-1 block font-display text-2xl font-bold tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(resumoBaixaPreview.totalAbatido)}
              </span>
            </div>

            <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 text-center shadow-sm">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Restante
              </span>
              <span
                className={`mt-1 block font-display text-2xl font-bold tabular-nums ${
                  resumoBaixaPreview.excedeDivida
                    ? 'text-[var(--accent)]'
                    : 'text-[var(--success)]'
                }`}
              >
                {resumoBaixaPreview.excedeDivida
                  ? 'Excede!'
                  : formatarCentavosParaBRL(resumoBaixaPreview.saldoRestante)}
              </span>
            </div>
          </div>

          <form
            onSubmit={handleConfirmarBaixa}
            className="mt-auto space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm md:mt-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-display text-base font-bold text-[var(--ink)]">
                  {cliente.apelidoBalcao}
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {pagamentoTravado
                    ? 'Pagamento exato do lançamento'
                    : `Saldo atual: ${formatarCentavosParaBRL(cliente.saldoCentavos)}`}
                </p>
              </div>
              {pagamentoTravado ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--muted)]">
                  <Lock className="h-3 w-3" />
                  Valor travado
                </span>
              ) : (
                <button
                  type="button"
                  onClick={preencherQuitacaoTotal}
                  className="min-h-[38px] shrink-0 rounded-xl bg-[var(--success)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90 active:scale-95"
                >
                  Quitar tudo
                </button>
              )}
            </div>

          <div className="space-y-2.5">
            {parcelasUI.map((linha) => {
              const maqCreditoCentavos =
                resumoBaixaPreview.maqCreditoPorLinha.get(linha.id) ?? 0;

              return (
                <div
                  key={linha.id}
                  className="space-y-2 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] p-3"
                >
                  {/* Linha 1: Select amplo + remover */}
                  <div className="flex items-center gap-2">
                    <AppSelect<MetodoPagamento>
                      ariaLabel="Forma de pagamento"
                      value={linha.metodo}
                      onChange={(novoMetodo) =>
                        setParcelasUI((prev) =>
                          prev.map((p) =>
                            p.id === linha.id ? { ...p, metodo: novoMetodo } : p,
                          ),
                        )
                      }
                      options={METODOS_PAGAMENTO.map((m) => ({
                        value: m.id,
                        label: `${m.label}${m.id === 'CREDITO' ? ` (+${taxaCreditoPct}%)` : ''}`,
                      }))}
                      className="flex-1"
                    />

                    {parcelasUI.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removerParcela(linha.id)}
                        aria-label="Remover parcela"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--line-soft)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--accent)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {/* Linha 2: Input amplo + pill de maquininha se Crédito */}
                  <div className="flex items-center justify-between gap-2">
                    {maqCreditoCentavos > 0 ? (
                      <span className="rounded-lg bg-[var(--warn-soft)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--warn)]">
                        Maq.: {formatarCentavosParaBRL(maqCreditoCentavos)}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--muted)]">Abater:</span>
                    )}

                    <input
                      aria-label="Valor a abater da dívida"
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="done"
                      readOnly={pagamentoTravado}
                      value={linha.valorTexto}
                      onChange={(e) => {
                        if (pagamentoTravado) return;
                        setParcelasUI((prev) =>
                          prev.map((p) =>
                            p.id === linha.id ? { ...p, valorTexto: e.target.value } : p,
                          ),
                        );
                      }}
                      placeholder="0,00"
                      className={`min-h-[44px] w-32 rounded-xl border px-3 text-right font-mono text-base font-semibold tabular-nums ${
                        pagamentoTravado
                          ? 'cursor-not-allowed border-[var(--line-soft)] bg-[var(--elev)] text-[var(--muted)]'
                          : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {!pagamentoTravado && (
            <button
              type="button"
              onClick={adicionarParcela}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--line)] text-xs font-semibold text-[var(--muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <Plus className="h-4 w-4" />
              Adicionar outra forma
            </button>
          )}

          {resumoBaixaPreview.totalMaquininhaCredito > 0 && (
            <div className="flex justify-between rounded-xl border border-[var(--warn)]/30 bg-[var(--warn-soft)] px-3 py-2 text-xs text-[var(--warn)]">
              <span>Crédito (+{taxaCreditoPct}%):</span>
              <strong className="font-mono tabular-nums">
                {formatarCentavosParaBRL(resumoBaixaPreview.totalMaquininhaCredito)}
              </strong>
            </div>
          )}

          <button
            type="submit"
            disabled={
              isPending ||
              resumoBaixaPreview.totalAbatido <= 0 ||
              resumoBaixaPreview.excedeDivida ||
              resumoBaixaPreview.temErro
            }
            className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--success)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 active:scale-95 disabled:opacity-40"
          >
            {isPending ? 'Registrando...' : 'Confirmar Pagamento'}
          </button>
        </form>
        </>
      )}

      {/* Tela dedicada: Lançamento Direto de Fiado */}
      {painelAtivo === 'COMPRA' && (
        <form
          onSubmit={handleConfirmarCompra}
          className="mt-auto space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm md:mt-0"
        >
          <h3 className="font-display text-base font-bold text-[var(--ink)]">
            {cliente.apelidoBalcao}
          </h3>
          <div>
            <label htmlFor="valor-compra" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Valor (R$){' '}
              <span className="font-bold text-[var(--accent)]">*</span>
            </label>
            <input
              id="valor-compra"
              type="text"
              inputMode="decimal"
              enterKeyHint="done"
              required
              value={valorCompra}
              onChange={(e) => setValorCompra(e.target.value)}
              placeholder="0,00"
              className="min-h-[46px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 font-mono text-base tabular-nums text-[var(--ink)]"
            />
          </div>
          <div>
            <label htmlFor="retirado-cliente" className="mb-1 block text-xs font-medium text-[var(--muted)]">
              Quem retirou? (opcional)
            </label>
            <input
              id="retirado-cliente"
              type="text"
              enterKeyHint="done"
              maxLength={120}
              value={retiradoPor}
              onChange={(e) => setRetiradoPor(e.target.value)}
              placeholder="Opcional"
              className="min-h-[46px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            {isPending ? 'Salvando...' : 'Confirmar Fiado'}
          </button>
        </form>
      )}

      {/* Tela dedicada: Corrigir / Estornar lançamento */}
      {painelAtivo === 'ESTORNO' && movEstornoSelecionado && (
        <section className="space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--ink)]">
              Corrigir lançamento
            </h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {TIPO_MOVIMENTO_LABEL[movEstornoSelecionado.tipo]} ·{' '}
              {formatarDataHoraBR(movEstornoSelecionado.createdAt)}
            </p>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[var(--warn-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--warn)]">
            <span>Valor a reverter</span>
            <strong className="font-mono text-sm tabular-nums">
              {formatarCentavosParaBRL(Math.abs(movEstornoSelecionado.valorCentavos))}
            </strong>
          </div>

          <div>
            <label
              htmlFor={`motivo-${movEstornoSelecionado.id}`}
              className="mb-1 block text-xs font-medium text-[var(--muted)]"
            >
              Motivo <span className="font-bold text-[var(--accent)]">*</span>
            </label>
            <input
              id={`motivo-${movEstornoSelecionado.id}`}
              type="text"
              enterKeyHint="done"
              autoFocus
              maxLength={280}
              value={motivoEstorno}
              onChange={(e) => setMotivoEstorno(e.target.value)}
              placeholder="Ex.: Valor errado"
              className="min-h-[46px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
            />
          </div>

          <button
            type="button"
            disabled={isPending || motivoEstorno.trim().length < 3}
            onClick={() => handleConfirmarEstorno(movEstornoSelecionado.id)}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--warn)] px-4 py-3 text-sm font-semibold text-white transition active:scale-95 disabled:opacity-40"
          >
            {isPending ? 'Estornando...' : 'Confirmar Estorno'}
          </button>
        </section>
      )}

      {/* Extrato Cronológico Imutável (visível apenas na tela principal) */}
      {painelAtivo === 'NENHUM' && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Histórico
            </h3>
            {extratoTruncado && (
              <span className="text-[11px] font-medium text-[var(--warn)]">
                200 mais recentes
              </span>
            )}
          </div>

          {movimentosOrdenados.length === 0 ? (
            <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--muted)]">
              Nenhuma movimentação ainda.
            </div>
          ) : (
            movimentosOrdenados.map((mov) => {
              const pagamentoVinculado = pagamentosPorCompraId.get(mov.id);
              const estaPago = Boolean(pagamentoVinculado);
              const podeEstornar = mov.tipo !== 'ESTORNO' && !mov.estornado;
              const positivo = mov.valorCentavos > 0;
              const alvoCorrigirId = pagamentoVinculado?.id ?? mov.id;

              return (
                <article
                  key={mov.id}
                  className={`space-y-2 rounded-2xl p-3.5 shadow-sm ${
                    mov.estornado
                      ? 'border border-[var(--line-soft)] bg-[var(--surface)]/60 opacity-65'
                      : estaPago
                        ? 'border-2 border-[var(--success)] bg-[var(--surface)]'
                        : 'border border-[var(--line-soft)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink)]">
                          {TIPO_MOVIMENTO_LABEL[mov.tipo]}
                        </span>
                        {mov.estornado && (
                          <span className="rounded-md bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--warn)]">
                            Estornado
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {formatarDataHoraBR(pagamentoVinculado?.createdAt ?? mov.createdAt)} ·{' '}
                        {pagamentoVinculado?.operadorNome ?? mov.operadorNome}
                      </p>
                    </div>

                    <span
                      className={`font-mono text-base font-bold tabular-nums ${
                        mov.estornado
                          ? 'line-through text-[var(--control)]'
                          : estaPago
                            ? 'line-through text-[var(--success)]'
                            : positivo
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--success)]'
                      }`}
                    >
                      {positivo ? '+' : ''}
                      {formatarCentavosParaBRL(mov.valorCentavos)}
                    </span>
                  </div>

                  {mov.historicoCalculadora && (
                    <p className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--muted)]">
                      {mov.historicoCalculadora}
                    </p>
                  )}

                  {mov.retiradoPor && (
                    <p className="text-xs text-[var(--muted)]">
                      Retirou: <strong className="text-[var(--ink)]">{mov.retiradoPor}</strong>
                    </p>
                  )}

                  {mov.motivoEstorno && (
                    <p className="text-xs font-medium text-[var(--warn)]">
                      Motivo: {mov.motivoEstorno}
                    </p>
                  )}

                  {pagamentoVinculado && pagamentoVinculado.pagamentos.length > 0 && (
                    <div className="space-y-1 rounded-lg bg-[var(--success-soft)]/60 p-2.5 text-xs text-[var(--success)]">
                      {pagamentoVinculado.pagamentos.map((p, idx) => (
                        <div key={idx} className="flex justify-between font-medium">
                          <span>Pago em {labelMetodo(p.metodo)}</span>
                          <span className="font-mono tabular-nums">
                            {formatarCentavosParaBRL(p.valorMaquininhaCentavos)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {mov.pagamentos.length > 0 && (
                    <div className="space-y-1 rounded-lg bg-[var(--bg)] p-2.5 text-xs text-[var(--ink)]">
                      {mov.pagamentos.map((p, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{labelMetodo(p.metodo)}</span>
                          <span className="font-mono tabular-nums">
                            {formatarCentavosParaBRL(p.valorAbatidoCentavos)}
                            {p.acrescimoCreditoCentavos > 0
                              ? ` (maq. ${formatarCentavosParaBRL(p.valorMaquininhaCentavos)})`
                              : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {podeEstornar && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                      {estaPago ? (
                        <span className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[var(--success)] px-3 py-1 text-xs font-semibold text-white">
                          Pago!
                        </span>
                      ) : (
                        positivo &&
                        cliente.saldoCentavos > 0 && (
                          <button
                            type="button"
                            onClick={() => preencherPagamentoIndividual(mov)}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--success)]/30 bg-[var(--success-soft)]/70 px-2.5 py-1 text-xs font-medium text-[var(--success)] transition hover:bg-[var(--success-soft)]"
                          >
                            <Wallet className="h-3.5 w-3.5" />
                            Pagar
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setEstornoAlvoId(alvoCorrigirId);
                          setMotivoEstorno('');
                          setErro(null);
                          setPainelAtivo('ESTORNO');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line-soft)] px-2.5 py-1 text-xs font-medium text-[var(--muted)] hover:border-[var(--warn)]/40 hover:text-[var(--warn)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Corrigir
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}
