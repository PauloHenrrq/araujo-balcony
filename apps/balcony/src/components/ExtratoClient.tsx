'use client';

import {
  ArrowDownLeft,
  ChevronDown,
  ChevronRight,
  NotebookPen,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatarCentavosParaBRL } from '@/core/money';
import {
  formatarCabecalhoDiaBR,
  formatarHoraBR,
  formatarTituloMesBR,
  obterChaveDiaBR,
} from '@/lib/date';
import type { ItemExtratoGeral } from '@/lib/supabase/queries';

interface ExtratoClientProps {
  itens: ItemExtratoGeral[];
  truncado?: boolean;
  referenciaIso: string;
}

type FiltroPeriodo = 'TODOS' | 'HOJE' | '7_DIAS' | 'MES_ATUAL' | `MES:${string}`;
type FiltroTipo =
  | 'TUDO'
  | 'ENTRADAS'
  | 'FIADO'
  | 'PIX'
  | 'DEBITO'
  | 'CREDITO'
  | 'DINHEIRO';

const OPCOES_TIPO: Array<{ value: FiltroTipo; label: string }> = [
  { value: 'TUDO', label: 'Tudo' },
  { value: 'ENTRADAS', label: 'Recebidos' },
  { value: 'FIADO', label: 'Fiado' },
  { value: 'PIX', label: 'Pix' },
  { value: 'DEBITO', label: 'Débito' },
  { value: 'CREDITO', label: 'Crédito' },
  { value: 'DINHEIRO', label: 'Dinheiro' },
];

interface ResumoExtrato {
  totalEntradas: number;
  totalFiado: number;
  totalPix: number;
  totalDebito: number;
  totalCredito: number;
  totalDinheiro: number;
}

function ExtratoResumoCard({ resumo }: { resumo: ResumoExtrato }) {
  const [mostrarCanais, setMostrarCanais] = useState(false);

  return (
    <section
      onClick={() => setMostrarCanais((v) => !v)}
      className="cursor-pointer rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 text-left shadow-sm transition active:scale-[0.995]"
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Entradas recebidas
          </p>
          <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[var(--success)]">
            +{formatarCentavosParaBRL(resumo.totalEntradas)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
            Fiado anotado
          </p>
          <p className="mt-0.5 font-display text-xl font-bold tabular-nums text-[var(--accent)]">
            {formatarCentavosParaBRL(resumo.totalFiado)}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setMostrarCanais((v) => !v);
        }}
        aria-expanded={mostrarCanais}
        className="mt-2.5 flex w-full items-center justify-center gap-1 border-t border-[var(--line-soft)] pt-2 text-[11px] font-semibold text-[var(--muted)]"
      >
        <span>{mostrarCanais ? 'Ocultar' : 'Formas de pagamento'}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-200 ease-out ${
            mostrarCanais ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          mostrarCanais
            ? 'grid-rows-[1fr] opacity-100'
            : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="grid grid-cols-2 gap-1.5 pt-2.5 text-[11px] sm:grid-cols-4">
            <div className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <span className="block text-[var(--muted)]">Pix</span>
              <strong className="font-mono tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(resumo.totalPix)}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <span className="block text-[var(--muted)]">Débito</span>
              <strong className="font-mono tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(resumo.totalDebito)}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <span className="block text-[var(--muted)]">Crédito</span>
              <strong className="font-mono tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(resumo.totalCredito)}
              </strong>
            </div>
            <div className="rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <span className="block text-[var(--muted)]">Dinheiro</span>
              <strong className="font-mono tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(resumo.totalDinheiro)}
              </strong>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface ExtratoFiltrosDrawerProps {
  aberto: boolean;
  periodoInicial: FiltroPeriodo;
  tipoInicial: FiltroTipo;
  mesesDisponiveis: string[];
  onFechar: () => void;
  onAplicar: (periodo: FiltroPeriodo, tipo: FiltroTipo) => void;
  onLimpar: () => void;
}

function ExtratoFiltrosDrawer({
  aberto,
  periodoInicial,
  tipoInicial,
  mesesDisponiveis,
  onFechar,
  onAplicar,
  onLimpar,
}: ExtratoFiltrosDrawerProps) {
  const [rascunhoPeriodo, setRascunhoPeriodo] = useState<FiltroPeriodo>(periodoInicial);
  const [rascunhoTipo, setRascunhoTipo] = useState<FiltroTipo>(tipoInicial);

  useEffect(() => {
    if (!aberto) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onFechar();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [aberto, onFechar]);

  return (
    <div
      aria-hidden={!aberto}
      className={`fixed inset-0 z-50 flex justify-end transition-opacity duration-200 ${
        aberto
          ? 'pointer-events-auto opacity-100'
          : 'pointer-events-none opacity-0'
      }`}
    >
      <div
        onClick={onFechar}
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Filtros do extrato"
        className={`relative z-10 flex h-full w-full max-w-[320px] flex-col justify-between bg-[var(--surface)] shadow-2xl transition-transform duration-200 ease-out ${
          aberto ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[var(--line-soft)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[var(--accent)]" />
            <h2 className="font-display text-base font-bold text-[var(--ink)]">
              Filtros do Extrato
            </h2>
          </div>
          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar filtros"
            className="rounded-lg p-1.5 text-[var(--muted)] hover:bg-[var(--card)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Período
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'TODOS', label: 'Tudo' },
                  { id: 'HOJE', label: 'Hoje' },
                  { id: '7_DIAS', label: 'Últimos 7 dias' },
                  { id: 'MES_ATUAL', label: 'Este mês' },
                ] as Array<{ id: FiltroPeriodo; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRascunhoPeriodo(opt.id)}
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    rascunhoPeriodo === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--line-soft)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--card)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {mesesDisponiveis.length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {mesesDisponiveis.map((mesKey) => {
                  const id: FiltroPeriodo = `MES:${mesKey}`;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRascunhoPeriodo(id)}
                      className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-semibold capitalize transition ${
                        rascunhoPeriodo === id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--line-soft)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--card)]'
                      }`}
                    >
                      {formatarTituloMesBR(mesKey)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Tipo e Forma de Pagamento
            </p>
            <div className="grid grid-cols-2 gap-2">
              {OPCOES_TIPO.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRascunhoTipo(opt.value)}
                  className={`min-h-[42px] rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    rascunhoTipo === opt.value
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--line-soft)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--card)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-2 border-t border-[var(--line-soft)] p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onLimpar}
            className="min-h-[48px] flex-1 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm font-semibold text-[var(--ink)] transition active:scale-95"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={() => onAplicar(rascunhoPeriodo, rascunhoTipo)}
            className="min-h-[48px] flex-[2] rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] active:scale-95"
          >
            Aplicar
          </button>
        </div>
      </aside>
    </div>
  );
}

export function ExtratoClient({
  itens,
  truncado = false,
  referenciaIso,
}: ExtratoClientProps) {
  const [periodo, setPeriodo] = useState<FiltroPeriodo>('TODOS');
  const [tipo, setTipo] = useState<FiltroTipo>('TUDO');
  const [painelFiltrosAberto, setPainelFiltrosAberto] = useState(false);

  const { hojeKey, ontemKey, seteDiasKey, mesAtualKey } = useMemo(() => {
    const agoraMs = new Date(referenciaIso).getTime();
    const ontem = new Date(agoraMs - 24 * 60 * 60 * 1000);
    const seteDias = new Date(agoraMs - 6 * 24 * 60 * 60 * 1000);
    const hKey = obterChaveDiaBR(referenciaIso);
    return {
      hojeKey: hKey,
      ontemKey: obterChaveDiaBR(ontem.toISOString()),
      seteDiasKey: obterChaveDiaBR(seteDias.toISOString()),
      mesAtualKey: hKey.slice(0, 7),
    };
  }, [referenciaIso]);

  // Pré-computa diaKey, mesKey e hora uma única vez evitando múltiplos Intl.DateTimeFormat
  const itensIndexados = useMemo(
    () =>
      itens.map((item) => {
        const diaKey = obterChaveDiaBR(item.createdAt);
        return {
          item,
          diaKey,
          mesKey: diaKey.slice(0, 7),
          horaFormatada: formatarHoraBR(item.createdAt),
        };
      }),
    [itens],
  );

  const mesesDisponiveis = useMemo(() => {
    const set = new Set<string>();
    for (const entry of itensIndexados) {
      if (entry.mesKey !== mesAtualKey) set.add(entry.mesKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [itensIndexados, mesAtualKey]);

  const filtrosAtivosCount =
    (periodo !== 'TODOS' ? 1 : 0) + (tipo !== 'TUDO' ? 1 : 0);

  const itensFiltrados = useMemo(() => {
    return itensIndexados.filter(({ item, diaKey, mesKey }) => {
      if (periodo === 'HOJE' && diaKey !== hojeKey) return false;
      if (periodo === '7_DIAS' && diaKey < seteDiasKey) return false;
      if (periodo === 'MES_ATUAL' && mesKey !== mesAtualKey) return false;
      if (periodo.startsWith('MES:') && mesKey !== periodo.slice(4)) return false;

      if (tipo === 'TUDO') return true;
      if (tipo === 'ENTRADAS') {
        return item.origem === 'VENDA_DIGITAL' || item.origem === 'FIADO_PAGAMENTO';
      }
      if (tipo === 'FIADO') {
        return (
          item.origem === 'FIADO_COMPRA' || item.origem === 'FIADO_SALDO_INICIAL'
        );
      }

      return item.pagamentos.some((p) => p.metodo === tipo);
    });
  }, [itensIndexados, periodo, tipo, hojeKey, seteDiasKey, mesAtualKey]);

  const resumo = useMemo<ResumoExtrato>(() => {
    let totalEntradas = 0;
    let totalFiado = 0;
    let totalPix = 0;
    let totalDebito = 0;
    let totalCredito = 0;
    let totalDinheiro = 0;

    const filtroPorMetodo =
      tipo === 'PIX' || tipo === 'DEBITO' || tipo === 'CREDITO' || tipo === 'DINHEIRO';

    for (const { item } of itensFiltrados) {
      if (item.estornado) continue;

      if (item.origem === 'VENDA_DIGITAL' || item.origem === 'FIADO_PAGAMENTO') {
        if (filtroPorMetodo) {
          for (const p of item.pagamentos) {
            if (p.metodo !== tipo) continue;
            totalEntradas += p.valorMaquininhaCentavos;
            if (p.metodo === 'PIX') totalPix += p.valorMaquininhaCentavos;
            else if (p.metodo === 'DEBITO') totalDebito += p.valorMaquininhaCentavos;
            else if (p.metodo === 'CREDITO') totalCredito += p.valorMaquininhaCentavos;
            else if (p.metodo === 'DINHEIRO') totalDinheiro += p.valorMaquininhaCentavos;
          }
        } else {
          totalEntradas += item.valorCentavos;
          for (const p of item.pagamentos) {
            if (p.metodo === 'PIX') totalPix += p.valorMaquininhaCentavos;
            else if (p.metodo === 'DEBITO') totalDebito += p.valorMaquininhaCentavos;
            else if (p.metodo === 'CREDITO') totalCredito += p.valorMaquininhaCentavos;
            else if (p.metodo === 'DINHEIRO') totalDinheiro += p.valorMaquininhaCentavos;
          }
        }
      } else if (
        item.origem === 'FIADO_COMPRA' ||
        item.origem === 'FIADO_SALDO_INICIAL'
      ) {
        totalFiado += item.valorCentavos;
      }
    }

    return {
      totalEntradas,
      totalFiado,
      totalPix,
      totalDebito,
      totalCredito,
      totalDinheiro,
    };
  }, [itensFiltrados, tipo]);

  const gruposPorDia = useMemo(() => {
    const mapa = new Map<
      string,
      {
        diaKey: string;
        titulo: string;
        entries: typeof itensFiltrados;
      }
    >();

    for (const entry of itensFiltrados) {
      let grupo = mapa.get(entry.diaKey);
      if (!grupo) {
        grupo = {
          diaKey: entry.diaKey,
          titulo: formatarCabecalhoDiaBR(entry.diaKey, hojeKey, ontemKey),
          entries: [],
        };
        mapa.set(entry.diaKey, grupo);
      }

      grupo.entries.push(entry);
    }

    return Array.from(mapa.values());
  }, [itensFiltrados, hojeKey, ontemKey]);

  return (
    <div className="space-y-3.5 pb-6">
      <ExtratoResumoCard resumo={resumo} />

      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
            Movimentações ({itensFiltrados.length})
          </span>
          {truncado && (
            <span className="block text-[10px] font-medium text-[var(--warn)]">
              Exibindo os 500 registros mais recentes
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPainelFiltrosAberto(true)}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
            filtrosAtivosCount > 0
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--ink)]/40'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filtros</span>
          {filtrosAtivosCount > 0 && (
            <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--on-accent)]">
              {filtrosAtivosCount}
            </span>
          )}
        </button>
      </div>

      {gruposPorDia.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--muted)]">
          Nenhuma movimentação encontrada para este filtro.
        </div>
      ) : (
        <div className="space-y-4">
          {gruposPorDia.map((grupo) => (
            <section key={grupo.diaKey} className="space-y-1.5">
              <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
                {grupo.titulo}
              </h2>

              <div className="divide-y divide-[var(--line-soft)] overflow-hidden rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] shadow-sm">
                {grupo.entries.map(({ item, horaFormatada }) => {
                  const ehEntrada =
                    item.origem === 'VENDA_DIGITAL' ||
                    item.origem === 'FIADO_PAGAMENTO';
                  const ehEstorno = item.origem === 'FIADO_ESTORNO';

                  const conteudo = (
                    <div
                      className={`flex items-center gap-3 px-3.5 py-3 transition ${
                        item.clienteId ? 'hover:bg-[var(--bg)]/70' : ''
                      } ${item.estornado ? 'opacity-60' : ''}`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          ehEstorno
                            ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                            : ehEntrada
                              ? 'bg-[var(--success-soft)] text-[var(--success)]'
                              : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        }`}
                      >
                        {ehEstorno ? (
                          <RotateCcw className="h-4 w-4" />
                        ) : ehEntrada ? (
                          <ArrowDownLeft className="h-4 w-4" />
                        ) : (
                          <NotebookPen className="h-4 w-4" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-[var(--ink)]">
                            {item.titulo}
                          </p>
                          {item.estornado && (
                            <span className="shrink-0 rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--warn)]">
                              Estornado
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[var(--muted)]">
                          {item.subtitulo}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--muted)]/80">
                          {horaFormatada} · {item.operadorNome}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`font-mono text-sm font-bold tabular-nums ${
                            item.estornado
                              ? 'line-through text-[var(--control)]'
                              : ehEstorno
                                ? 'text-[var(--warn)]'
                                : ehEntrada
                                  ? 'text-[var(--success)]'
                                  : 'text-[var(--accent)]'
                          }`}
                        >
                          {ehEntrada ? '+' : ''}
                          {formatarCentavosParaBRL(Math.abs(item.valorCentavos))}
                        </span>
                        {item.clienteId && (
                          <ChevronRight className="h-4 w-4 text-[var(--control)]" />
                        )}
                      </div>
                    </div>
                  );

                  if (item.clienteId) {
                    return (
                      <Link
                        key={item.id}
                        href={`/clientes/${item.clienteId}`}
                        className="block"
                      >
                        {conteudo}
                      </Link>
                    );
                  }

                  return <div key={item.id}>{conteudo}</div>;
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {painelFiltrosAberto && (
        <ExtratoFiltrosDrawer
          aberto={painelFiltrosAberto}
          periodoInicial={periodo}
          tipoInicial={tipo}
          mesesDisponiveis={mesesDisponiveis}
          onFechar={() => setPainelFiltrosAberto(false)}
          onAplicar={(novoPeriodo, novoTipo) => {
            setPeriodo(novoPeriodo);
            setTipo(novoTipo);
            setPainelFiltrosAberto(false);
          }}
          onLimpar={() => {
            setPeriodo('TODOS');
            setTipo('TUDO');
            setPainelFiltrosAberto(false);
          }}
        />
      )}
    </div>
  );
}
