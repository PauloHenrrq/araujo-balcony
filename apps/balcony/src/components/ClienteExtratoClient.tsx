'use client';

import {
  ArrowLeft,
  CheckCircle2,
  MessageCircle,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, useTransition } from 'react';
import {
  estornarMovimentoAction,
  lancarFiadoAction,
  registrarBaixaFiadoAction,
} from '@/app/actions';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { gerarLinkComprovanteWhatsApp } from '@/core/ledger';
import { formatarCentavosParaBRL, parseReaisParaCentavos } from '@/core/money';
import type { ClienteComSaldo, MovimentoDetalhado } from '@/lib/supabase/queries';
import type { MetodoPagamento, ParcelaPagamentoInput } from '@/types/balcony';

interface ClienteExtratoClientProps {
  cliente: ClienteComSaldo;
  movimentos: MovimentoDetalhado[];
  taxaCreditoPct: number;
  extratoTruncado?: boolean;
}

const METODOS: Array<{ id: MetodoPagamento; label: string }> = [
  { id: 'DINHEIRO', label: 'Dinheiro' },
  { id: 'PIX_NUBANK', label: 'Pix Nubank' },
  { id: 'PIX_PICPAY', label: 'Pix PicPay' },
  { id: 'DEBITO', label: 'Débito' },
  { id: 'CREDITO', label: 'Crédito' },
];

interface ParcelaLinhaUI {
  id: number;
  metodo: MetodoPagamento;
  valorTexto: string;
}

function formatarDataBR(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(iso));
}

export function ClienteExtratoClient({
  cliente,
  movimentos,
  taxaCreditoPct,
  extratoTruncado = false,
}: ClienteExtratoClientProps) {
  const router = useRouter();
  const nextParcelaId = useRef(2);
  const [painelAtivo, setPainelAtivo] = useState<'NENHUM' | 'BAIXA' | 'COMPRA'>('NENHUM');
  const [parcelasUI, setParcelasUI] = useState<ParcelaLinhaUI[]>([
    { id: 1, metodo: 'DINHEIRO', valorTexto: '' },
  ]);
  const [valorCompra, setValorCompra] = useState('');
  const [retiradoPor, setRetiradoPor] = useState('');
  const [estornoAlvoId, setEstornoAlvoId] = useState<string | null>(null);
  const [motivoEstorno, setMotivoEstorno] = useState('');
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
        }
      } catch {
        temErro = true;
      }
    }

    return {
      totalAbatido,
      totalAcrescimo,
      totalMaquininhaCredito,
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
      dataFormatada: new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'America/Sao_Paulo',
      }).format(new Date()),
    });
  }, [cliente]);

  function adicionarParcela() {
    const id = nextParcelaId.current++;
    setParcelasUI((prev) => [...prev, { id, metodo: 'PIX_NUBANK', valorTexto: '' }]);
  }

  function removerParcela(id: number) {
    setParcelasUI((prev) => (prev.length > 1 ? prev.filter((p) => p.id !== id) : prev));
  }

  function preencherQuitacaoTotal() {
    const totalFormatado = (cliente.saldoCentavos / 100).toFixed(2).replace('.', ',');
    setParcelasUI([{ id: 1, metodo: parcelasUI[0]?.metodo ?? 'DINHEIRO', valorTexto: totalFormatado }]);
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
      const res = await registrarBaixaFiadoAction({
        clienteId: cliente.clienteId,
        parcelas,
      });

      if (!res.ok) {
        setErro(res.error ?? 'Erro ao registrar baixa.');
        return;
      }

      setPainelAtivo('NENHUM');
      setParcelasUI([{ id: 1, metodo: 'DINHEIRO', valorTexto: '' }]);
      setSucesso({
        mensagem: `Baixa registrada: ${formatarCentavosParaBRL(res.totalAbatidoCentavos ?? 0)} abatidos. Saldo restante: ${formatarCentavosParaBRL(res.saldoRestanteCentavos ?? 0)}.`,
        whatsappLink: res.whatsappLink,
      });
      router.refresh();
    });
  }

  function handleConfirmarCompra(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSucesso(null);

    startTransition(async () => {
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
      router.refresh();
    });
  }

  function handleConfirmarEstorno(movimentoId: string) {
    setErro(null);
    setSucesso(null);

    startTransition(async () => {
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
      setSucesso({
        mensagem: 'Lançamento estornado com registro auditado no Ledger.',
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <Link
        href="/clientes"
        className="inline-flex min-h-[44px] items-center gap-1.5 text-sm text-[var(--foreground-muted)] hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Voltar para Clientes
      </Link>

      {/* Cabeçalho do Cliente & Saldo */}
      <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {cliente.apelidoBalcao}
            </h2>
            {cliente.nomeReal && (
              <p className="text-xs text-[var(--foreground-muted)]">
                {cliente.nomeReal}
              </p>
            )}
            <p className="mt-1 text-xs text-zinc-400">
              {cliente.semWhatsapp
                ? 'Sem WhatsApp (conferência presencial na tela)'
                : cliente.whatsapp || 'WhatsApp não informado'}
            </p>
          </div>

          <div className="text-right">
            <p className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
              {cliente.saldoCentavos < 0 ? 'Crédito a favor' : 'Saldo devedor'}
            </p>
            <p
              className={`font-display text-2xl font-bold ${
                cliente.saldoCentavos > 0 ? 'text-[var(--accent-light)]' : 'text-emerald-400'
              }`}
            >
              {formatarCentavosParaBRL(Math.abs(cliente.saldoCentavos))}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={cliente.saldoCentavos <= 0}
            onClick={() => {
              setErro(null);
              setPainelAtivo(painelAtivo === 'BAIXA' ? 'NENHUM' : 'BAIXA');
            }}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
          >
            <Wallet className="h-4 w-4" />
            Receber / Baixa
          </button>

          <button
            type="button"
            onClick={() => {
              setErro(null);
              setPainelAtivo(painelAtivo === 'COMPRA' ? 'NENHUM' : 'COMPRA');
            }}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)]"
          >
            <Plus className="h-4 w-4" />
            Lançar Fiado
          </button>
        </div>

        {!cliente.semWhatsapp && linkResumoSaldo && (
          <a
            href={linkResumoSaldo}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300"
          >
            <MessageCircle className="h-4 w-4" />
            Enviar Saldo Atual no WhatsApp
          </a>
        )}
      </section>

      {sucesso && (
        <div
          role="status"
          className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <p>{sucesso.mensagem}</p>
          </div>
          {sucesso.whatsappLink && (
            <a
              href={sucesso.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"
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
          className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-4 py-3 text-sm text-[var(--accent-light)]"
        >
          {erro}
        </p>
      )}

      {/* Formulário: Baixa Total, Parcial ou Mista */}
      {painelAtivo === 'BAIXA' && (
        <form
          onSubmit={handleConfirmarBaixa}
          className="space-y-3 rounded-2xl border border-emerald-500/30 bg-[var(--surface)] p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Registrar Pagamento (Total, Parcial ou Misto)
            </h3>
            <button
              type="button"
              onClick={preencherQuitacaoTotal}
              className="text-xs font-medium text-emerald-400 underline"
            >
              Quitar tudo
            </button>
          </div>

          <div className="space-y-2.5">
            {parcelasUI.map((linha) => (
              <div
                key={linha.id}
                className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5"
              >
                <select
                  aria-label="Forma de pagamento"
                  value={linha.metodo}
                  onChange={(e) =>
                    setParcelasUI((prev) =>
                      prev.map((p) =>
                        p.id === linha.id
                          ? { ...p, metodo: e.target.value as MetodoPagamento }
                          : p,
                      ),
                    )
                  }
                  className="min-h-[44px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-2.5 text-sm text-white"
                >
                  {METODOS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                      {m.id === 'CREDITO' ? ` (+${taxaCreditoPct}%)` : ''}
                    </option>
                  ))}
                </select>

                <input
                  aria-label="Valor a abater da dívida"
                  type="text"
                  inputMode="decimal"
                  value={linha.valorTexto}
                  onChange={(e) =>
                    setParcelasUI((prev) =>
                      prev.map((p) =>
                        p.id === linha.id ? { ...p, valorTexto: e.target.value } : p,
                      ),
                    )
                  }
                  placeholder="0,00"
                  className="min-h-[44px] w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] px-3 text-right font-mono text-sm text-white"
                />

                {parcelasUI.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removerParcela(linha.id)}
                    aria-label="Remover parcela"
                    className="flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={adicionarParcela}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 text-xs font-medium text-zinc-300 hover:border-white/40 hover:text-white"
          >
            <Plus className="h-4 w-4" />
            Adicionar outra forma (ex.: Dinheiro + Pix/Crédito)
          </button>

          {/* Resumo ao vivo da baixa */}
          <div className="space-y-1 rounded-xl bg-[var(--surface-card)] p-3 text-xs text-zinc-300">
            <div className="flex justify-between">
              <span>Abatido da dívida:</span>
              <strong className="font-mono text-white">
                {formatarCentavosParaBRL(resumoBaixaPreview.totalAbatido)}
              </strong>
            </div>
            {resumoBaixaPreview.totalMaquininhaCredito > 0 && (
              <div className="flex justify-between text-amber-300">
                <span>Passar no Crédito (+{taxaCreditoPct}%):</span>
                <strong className="font-mono">
                  {formatarCentavosParaBRL(resumoBaixaPreview.totalMaquininhaCredito)}
                </strong>
              </div>
            )}
            <div className="flex justify-between border-t border-white/10 pt-1.5">
              <span>Saldo restante:</span>
              <strong
                className={`font-mono ${
                  resumoBaixaPreview.excedeDivida ? 'text-[var(--accent-light)]' : 'text-emerald-400'
                }`}
              >
                {resumoBaixaPreview.excedeDivida
                  ? 'Excede a dívida!'
                  : formatarCentavosParaBRL(resumoBaixaPreview.saldoRestante)}
              </strong>
            </div>
          </div>

          <button
            type="submit"
            disabled={
              isPending ||
              resumoBaixaPreview.totalAbatido <= 0 ||
              resumoBaixaPreview.excedeDivida ||
              resumoBaixaPreview.temErro
            }
            className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-40"
          >
            {isPending ? 'Registrando...' : 'Confirmar Pagamento'}
          </button>
        </form>
      )}

      {/* Formulário: Lançamento Direto de Fiado */}
      {painelAtivo === 'COMPRA' && (
        <form
          onSubmit={handleConfirmarCompra}
          className="space-y-3 rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-4"
        >
          <h3 className="font-display text-sm font-semibold text-white">
            Novo Fiado para {cliente.apelidoBalcao}
          </h3>
          <div>
            <label htmlFor="valor-compra" className="mb-1 block text-xs text-zinc-400">
              Valor (R$) *
            </label>
            <input
              id="valor-compra"
              type="text"
              inputMode="decimal"
              required
              value={valorCompra}
              onChange={(e) => setValorCompra(e.target.value)}
              placeholder="Ex.: 25,50"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 font-mono text-base text-white"
            />
          </div>
          <div>
            <label htmlFor="retirado-cliente" className="mb-1 block text-xs text-zinc-400">
              Quem retirou na loja? (opcional)
            </label>
            <input
              id="retirado-cliente"
              type="text"
              maxLength={120}
              value={retiradoPor}
              onChange={(e) => setRetiradoPor(e.target.value)}
              placeholder="Ex.: Filha Maria"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white"
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {isPending ? 'Salvando...' : 'Confirmar Fiado'}
          </button>
        </form>
      )}

      {/* Extrato Cronológico Imutável */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)]">
            Histórico do Ledger ({movimentos.length})
          </h3>
          {extratoTruncado && (
            <span className="text-[11px] text-amber-300">
              Exibindo os 200 mais recentes
            </span>
          )}
        </div>

        {movimentos.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 text-center text-sm text-zinc-400">
            Nenhuma movimentação registrada ainda.
          </div>
        ) : (
          movimentos.map((mov) => {
            const podeEstornar = mov.tipo !== 'ESTORNO' && !mov.estornado;
            const positivo = mov.valorCentavos > 0;

            return (
              <article
                key={mov.id}
                className={`space-y-2 rounded-2xl border p-4 ${
                  mov.estornado
                    ? 'border-white/5 bg-[var(--surface)]/50 opacity-65'
                    : 'border-[var(--border-subtle)] bg-[var(--surface)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                        {mov.tipo.replace('_', ' ')}
                      </span>
                      {mov.estornado && (
                        <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-300">
                          Estornado
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {formatarDataBR(mov.createdAt)} · {mov.operadorNome}
                    </p>
                  </div>

                  <span
                    className={`font-mono text-base font-bold ${
                      mov.estornado
                        ? 'line-through text-zinc-500'
                        : positivo
                          ? 'text-[var(--accent-light)]'
                          : 'text-emerald-400'
                    }`}
                  >
                    {positivo ? '+' : ''}
                    {formatarCentavosParaBRL(mov.valorCentavos)}
                  </span>
                </div>

                {mov.historicoCalculadora && (
                  <p className="rounded-lg bg-[var(--surface-card)] px-2.5 py-1.5 font-mono text-xs text-zinc-400">
                    Fitinha: {mov.historicoCalculadora}
                  </p>
                )}

                {mov.retiradoPor && (
                  <p className="text-xs text-zinc-300">
                    Retirado por: <strong>{mov.retiradoPor}</strong>
                  </p>
                )}

                {mov.motivoEstorno && (
                  <p className="text-xs text-amber-300">
                    Motivo do estorno: {mov.motivoEstorno}
                  </p>
                )}

                {mov.pagamentos.length > 0 && (
                  <div className="space-y-1 rounded-lg bg-[var(--surface-card)] p-2.5 text-xs text-zinc-300">
                    {mov.pagamentos.map((p, idx) => (
                      <div key={idx} className="flex justify-between">
                        <span>{p.metodo.replace('_', ' ')}</span>
                        <span className="font-mono">
                          {formatarCentavosParaBRL(p.valorAbatidoCentavos)}
                          {p.acrescimoCreditoCentavos > 0
                            ? ` (maq. ${formatarCentavosParaBRL(p.valorMaquininhaCentavos)})`
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {podeEstornar && estornoAlvoId !== mov.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setEstornoAlvoId(mov.id);
                      setMotivoEstorno('');
                      setErro(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-zinc-400 hover:text-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Corrigir / Lançamento Errado
                  </button>
                )}

                {estornoAlvoId === mov.id && (
                  <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <label
                      htmlFor={`motivo-${mov.id}`}
                      className="block text-xs font-medium text-amber-200"
                    >
                      Motivo obrigatório do estorno:
                    </label>
                    <input
                      id={`motivo-${mov.id}`}
                      type="text"
                      maxLength={280}
                      value={motivoEstorno}
                      onChange={(e) => setMotivoEstorno(e.target.value)}
                      placeholder="Ex.: Valor digitado errado, cliente errado"
                      className="w-full rounded-lg border border-white/15 bg-[var(--surface)] px-3 py-2 text-sm text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isPending || motivoEstorno.trim().length < 3}
                        onClick={() => handleConfirmarEstorno(mov.id)}
                        className="min-h-[44px] flex-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                      >
                        Confirmar Estorno
                      </button>
                      <button
                        type="button"
                        onClick={() => setEstornoAlvoId(null)}
                        className="min-h-[44px] rounded-lg border border-white/15 px-3 py-2 text-xs text-zinc-300"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
