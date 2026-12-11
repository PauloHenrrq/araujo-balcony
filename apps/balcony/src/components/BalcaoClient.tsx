'use client';

import {
  CheckCircle2,
  CreditCard,
  Delete,
  MessageCircle,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  lancarFiadoAction,
  lancarFiadoNovoClienteRapidoAction,
  registrarVendaDiretaAction,
} from '@/app/actions';
import { normalizarTextoBusca, pontuarBuscaCliente } from '@/core/busca';
import { calcularValorComTaxaCredito } from '@/core/credito';
import { labelMetodo, METODOS_DIGITAIS } from '@/core/metodos';
import {
  avaliarFitinhaCalculadora,
  formatarCentavosParaBRL,
  formatarCentavosParaInput,
  parseReaisParaCentavos,
} from '@/core/money';
import type { ClienteComSaldo } from '@/lib/supabase/queries';
import type { MetodoDigital } from '@/types/balcony';

interface BalcaoClientProps {
  clientes: ClienteComSaldo[];
  taxaCreditoPct: number;
}

export function BalcaoClient({ clientes, taxaCreditoPct }: BalcaoClientProps) {
  const [itens, setItens] = useState<string[]>([]);
  const [entradaAtual, setEntradaAtual] = useState<string>('');
  const [modoAcao, setModoAcao] = useState<'NENHUM' | 'FIADO' | 'VENDA_DIGITAL'>('NENHUM');
  const [buscaCliente, setBuscaCliente] = useState('');
  const [clienteSelecionadoId, setClienteSelecionadoId] = useState<string>('');
  const [retiradoPor, setRetiradoPor] = useState('');
  const [metodoDigital, setMetodoDigital] = useState<MetodoDigital>('PIX');
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<{
    mensagem: string;
    whatsappLink?: string | null;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmarLimpar, setConfirmarLimpar] = useState(false);
  const fitinhaRef = useRef<HTMLDivElement | null>(null);

  const totalItens = itens.length + (entradaAtual.trim() ? 1 : 0);
  const confirmandoLimpar = confirmarLimpar && totalItens > 3;

  const expressaoCompleta = useMemo(() => {
    const todas = [...itens, ...(entradaAtual.trim() ? [entradaAtual.trim()] : [])];
    return todas.join(' + ');
  }, [itens, entradaAtual]);

  // Mantém a fitinha acompanhando automaticamente o último número à direita
  useEffect(() => {
    const el = fitinhaRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [expressaoCompleta]);

  const calculoAtual = useMemo(() => {
    if (!expressaoCompleta) {
      return { totalCentavos: 0, fitinha: '', valido: false };
    }
    try {
      const res = avaliarFitinhaCalculadora(expressaoCompleta);
      return {
        totalCentavos: res.totalCentavos,
        fitinha: res.fitinhaNormalizada,
        valido: res.totalCentavos > 0,
      };
    } catch {
      return { totalCentavos: 0, fitinha: expressaoCompleta, valido: false };
    }
  }, [expressaoCompleta]);

  const previewCredito = useMemo(() => {
    if (!calculoAtual.valido) return null;
    try {
      return calcularValorComTaxaCredito(calculoAtual.totalCentavos, taxaCreditoPct);
    } catch {
      return null;
    }
  }, [calculoAtual, taxaCreditoPct]);

  const clientesOrdenados = useMemo(() => {
    return [...clientes].sort((a, b) => {
      const diffReg = (b.totalRegistrosFiado ?? 0) - (a.totalRegistrosFiado ?? 0);
      if (diffReg !== 0) return diffReg;
      const diffSaldo = b.saldoCentavos - a.saldoCentavos;
      if (diffSaldo !== 0) return diffSaldo;
      return a.apelidoBalcao.localeCompare(b.apelidoBalcao, 'pt-BR');
    });
  }, [clientes]);

  const clientesFiltrados = useMemo(() => {
    const termo = buscaCliente.trim();
    if (!termo) {
      const comFiado = clientesOrdenados.filter(
        (c) => (c.totalRegistrosFiado ?? 0) > 0,
      );
      return (comFiado.length > 0 ? comFiado : clientesOrdenados).slice(0, 8);
    }
    return clientesOrdenados
      .map((cliente) => ({
        cliente,
        score: pontuarBuscaCliente(termo, cliente.apelidoBalcao, cliente.nomeReal),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.cliente);
  }, [clientesOrdenados, buscaCliente]);

  const adicionarDigito = useCallback((digito: string) => {
    setErro(null);
    setSucesso(null);
    setConfirmarLimpar(false);
    setEntradaAtual((prev) => {
      if (digito === ',' && prev.includes(',')) return prev;
      if (digito === ',' && prev === '') return '0,';
      return `${prev}${digito}`;
    });
  }, []);

  const entradaAtualCentavos = useMemo(() => {
    if (!entradaAtual.trim()) return 0;
    try {
      return parseReaisParaCentavos(entradaAtual);
    } catch {
      return 0;
    }
  }, [entradaAtual]);

  const somarItem = useCallback(() => {
    setErro(null);
    setConfirmarLimpar(false);
    if (!entradaAtual.trim()) return;
    try {
      const centavos = parseReaisParaCentavos(entradaAtual);
      if (centavos <= 0) {
        setErro('Cada item somado deve ser maior que zero.');
        return;
      }
      setItens((prev) => [...prev, entradaAtual.trim()]);
      setEntradaAtual('');
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : 'Valor inválido.');
    }
  }, [entradaAtual]);

  const apagarUltimo = useCallback(() => {
    setErro(null);
    setConfirmarLimpar(false);
    if (entradaAtual.length > 0) {
      setEntradaAtual((prev) => prev.slice(0, -1));
      return;
    }
    if (itens.length > 0) {
      const ultimo = itens[itens.length - 1];
      setItens((prev) => prev.slice(0, -1));
      setEntradaAtual(ultimo);
    }
  }, [entradaAtual, itens]);

  const limparTudo = useCallback(() => {
    setItens([]);
    setEntradaAtual('');
    setErro(null);
    setConfirmarLimpar(false);
    setModoAcao('NENHUM');
    setRetiradoPor('');
    setClienteSelecionadoId('');
  }, []);

  const handleLimparClick = useCallback(() => {
    if (totalItens > 3 && !confirmandoLimpar) {
      setConfirmarLimpar(true);
      return;
    }
    limparTudo();
  }, [totalItens, confirmandoLimpar, limparTudo]);

  useEffect(() => {
    if (!confirmandoLimpar) return;
    const timer = setTimeout(() => setConfirmarLimpar(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmandoLimpar]);

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    keyHandlerRef.current = (e: KeyboardEvent) => {
      if (isPending) return;
      const active = document.activeElement as HTMLElement | null;
      const emInputTexto =
        active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA');

      if (emInputTexto) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        adicionarDigito(e.key);
      } else if (e.key === ',' || e.key === '.') {
        e.preventDefault();
        adicionarDigito(',');
      } else if (e.key === '+' || e.key === 'Enter') {
        if (entradaAtualCentavos > 0) {
          e.preventDefault();
          somarItem();
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        apagarUltimo();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleLimparClick();
      }
    };
  });

  // Registra o listener global apenas uma vez durante todo o ciclo de vida do componente
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      keyHandlerRef.current(e);
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  function abrirDestino(destino: 'FIADO' | 'VENDA_DIGITAL') {
    setErro(null);
    const proximo = modoAcao === destino ? 'NENHUM' : destino;
    setModoAcao(proximo);
    if (proximo !== 'NENHUM') {
      setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30);
    }
  }

  const termoBuscaLimpo = buscaCliente.trim();
  const modoNovoCliente =
    !clienteSelecionadoId &&
    termoBuscaLimpo.length >= 2 &&
    !clientes.some(
      (c) => normalizarTextoBusca(c.apelidoBalcao) === normalizarTextoBusca(termoBuscaLimpo),
    );

  function confirmarFiadoNovoClienteRapido() {
    if (!calculoAtual.valido) {
      setErro('Digite um valor válido antes de anotar no fiado.');
      return;
    }
    if (!modoNovoCliente) return;

    const apelidoNovo = termoBuscaLimpo;
    const totalRegistrado = calculoAtual.totalCentavos;
    const historico = itens.length > 0 ? calculoAtual.fitinha : undefined;
    setErro(null);
    startTransition(async () => {
      try {
        const res = await lancarFiadoNovoClienteRapidoAction({
          apelidoBalcao: apelidoNovo,
          valorTexto: formatarCentavosParaInput(totalRegistrado),
          historicoCalculadora: historico,
          retiradoPor,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao criar cliente e registrar fiado.');
          return;
        }

        limparTudo();
        setBuscaCliente('');
        setSucesso({
          mensagem: `Fiado de ${formatarCentavosParaBRL(totalRegistrado)} registrado para ${apelidoNovo} (cadastro incompleto).`,
        });
      } catch {
        setErro('Falha de conexão ao salvar. Confira o extrato antes de repetir.');
      }
    });
  }

  function confirmarFiado() {
    if (!calculoAtual.valido) {
      setErro('Digite um valor válido antes de anotar no fiado.');
      return;
    }
    if (!clienteSelecionadoId) {
      setErro('Selecione um cliente para anotar o fiado.');
      return;
    }

    const cliente = clientes.find((c) => c.clienteId === clienteSelecionadoId);
    const totalRegistrado = calculoAtual.totalCentavos;
    const valorReais = formatarCentavosParaInput(totalRegistrado);
    const historico = itens.length > 0 ? calculoAtual.fitinha : undefined;

    startTransition(async () => {
      try {
        const res = await lancarFiadoAction({
          clienteId: clienteSelecionadoId,
          valorTexto: valorReais,
          historicoCalculadora: historico,
          retiradoPor,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao registrar fiado.');
          return;
        }

        limparTudo();
        setSucesso({
          mensagem: `Fiado de ${formatarCentavosParaBRL(totalRegistrado)} anotado para ${cliente?.apelidoBalcao ?? 'cliente'}. Saldo atual: ${formatarCentavosParaBRL(res.novoSaldoCentavos ?? 0)}.`,
          whatsappLink: res.whatsappLink,
        });
      } catch {
        setErro('Falha de conexão ao salvar. Confira o extrato antes de repetir.');
      }
    });
  }

  function confirmarVendaDigital() {
    if (!calculoAtual.valido) {
      setErro('Digite um valor válido antes de registrar a venda.');
      return;
    }
    const totalRegistrado = calculoAtual.totalCentavos;
    const valorReais = formatarCentavosParaInput(totalRegistrado);
    const historico = itens.length > 0 ? calculoAtual.fitinha : undefined;

    startTransition(async () => {
      try {
        const res = await registrarVendaDiretaAction({
          metodo: metodoDigital,
          valorTexto: valorReais,
          historicoCalculadora: historico,
        });

        if (!res.ok) {
          setErro(res.error ?? 'Erro ao registrar venda digital.');
          return;
        }

        const bruto = formatarCentavosParaBRL(res.valorBrutoCentavos ?? totalRegistrado);
        const detalhe =
          metodoDigital === 'CREDITO'
            ? ` (passar ${bruto} na maquininha com +${taxaCreditoPct}%)`
            : '';
        limparTudo();
        setSucesso({
          mensagem: `Venda ${labelMetodo(metodoDigital)} registrada: ${bruto}${detalhe}.`,
        });
      } catch {
        setErro('Falha de conexão ao salvar. Confira o extrato antes de repetir.');
      }
    });
  }

  return (
    <div
      className={`flex flex-1 flex-col gap-3 pb-[10px] md:block md:space-y-4 md:pb-0 ${
        modoAcao === 'NENHUM' ? 'justify-end' : 'justify-start'
      }`}
    >
      {sucesso && (
        <div
          role="status"
          className="space-y-2.5 rounded-2xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-3.5 text-sm text-[var(--success)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <p className="font-medium">{sucesso.mensagem}</p>
            </div>
            <button
              type="button"
              onClick={() => setSucesso(null)}
              aria-label="Fechar aviso"
              className="rounded-lg p-1 hover:bg-black/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {sucesso.whatsappLink && (
            <a
              href={sucesso.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--success)] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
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

      {/* Valor superior centralizado e 35% maior no Mobile durante Fiado ou Venda Digital */}
      {modoAcao !== 'NENHUM' && (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] px-4 py-5 text-center shadow-sm md:hidden">
          <span className="font-display text-[40.5px] font-bold leading-none tabular-nums text-[var(--ink)]">
            {formatarCentavosParaBRL(calculoAtual.totalCentavos)}
          </span>
        </section>
      )}

      {/* Grid: no mobile fica ancorada no rodapé em todos os modos; no Notebook 2 colunas */}
      <div
        className={`${
          modoAcao !== 'NENHUM' ? 'mt-auto md:mt-0' : ''
        } md:grid md:grid-cols-2 md:items-start md:gap-5`}
      >
        {/* Coluna 1 — Visor somente leitura (zero <input>, nunca abre teclado do sistema) + Teclado 4x4 */}
        <section
          className={`${
            modoAcao !== 'NENHUM' ? 'hidden md:block' : 'block'
          } select-none rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 shadow-sm`}
        >
          {/* Cabeçalho do Visor: Fitinha */}
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              Fitinha do Balcão
            </span>
          </div>

          {/* Linha da Fitinha arrastável que acompanha automaticamente o último número à direita */}
          <div
            ref={fitinhaRef}
            className="h-[26px] overflow-x-auto whitespace-nowrap font-mono text-[13.2px] leading-[26px] text-[var(--muted)]"
          >
            {expressaoCompleta || 'Use o teclado abaixo para somar'}
          </div>

          {/* Total + Item Atual (somente display, sem <input>) */}
          <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] px-3 py-2.5">
            <div>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Total
              </span>
              <span className="font-display text-3xl font-bold leading-none tabular-nums text-[var(--ink)]">
                {formatarCentavosParaBRL(calculoAtual.totalCentavos)}
              </span>
            </div>

            <div className="text-right">
              <span className="block text-[8.5px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                Item atual
              </span>
              <span className="font-mono text-[15.3px] font-semibold tabular-nums text-[var(--ink)]">
                {entradaAtual || '0,00'}
              </span>
            </div>
          </div>

          {/* Teclado 4x4 exclusivo */}
          <div className="mt-3 grid grid-cols-4 gap-2">
            {['7', '8', '9'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[48px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending}
              onClick={apagarUltimo}
              aria-label="Apagar"
              className="flex min-h-[48px] items-center justify-center rounded-xl bg-[var(--elev)] text-[var(--ink)] active:scale-95 disabled:opacity-50"
            >
              <Delete className="h-5 w-5" />
            </button>

            {['4', '5', '6'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[48px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending}
              onClick={handleLimparClick}
              aria-label={
                confirmandoLimpar
                  ? 'Confirmar limpeza de todos os itens'
                  : 'Limpar calculadora'
              }
              className={`min-h-[48px] rounded-xl text-xs font-semibold uppercase transition active:scale-95 disabled:opacity-50 ${
                confirmandoLimpar
                  ? 'bg-[var(--accent)] text-[var(--on-accent)] ring-2 ring-[var(--accent)]/30'
                  : 'bg-[var(--elev)] text-[var(--muted)]'
              }`}
            >
              {confirmandoLimpar ? 'Limpar?' : 'Limpar'}
            </button>

            {['1', '2', '3'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[48px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending || entradaAtualCentavos <= 0}
              onClick={somarItem}
              aria-label="Somar próximo item"
              className="row-span-2 flex min-h-[104px] flex-col items-center justify-center gap-0.5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent)] active:scale-95 disabled:opacity-40"
            >
              <Plus className="h-6 w-6" />
              <span className="text-xs font-semibold">Item</span>
            </button>

            <button
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito('0')}
              className="col-span-2 min-h-[48px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito(',')}
              className="min-h-[48px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
            >
              ,
            </button>
          </div>

          {/* Botões de Encaminhamento */}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!calculoAtual.valido || isPending}
              onClick={() => abrirDestino('FIADO')}
              className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-3 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] disabled:opacity-40"
            >
              <NotebookPen className="h-4 w-4" />
              Anotar Fiado
            </button>
            <button
              type="button"
              disabled={!calculoAtual.valido || isPending}
              onClick={() => abrirDestino('VENDA_DIGITAL')}
              className="flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--elev)] px-3 py-3 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--card)] disabled:opacity-40"
            >
              <CreditCard className="h-4 w-4" />
              Venda Digital
            </button>
          </div>

          <p className="mt-2.5 hidden text-center font-mono text-[11px] text-[var(--muted)] md:block">
            Atalhos: 0–9 digitar · Enter/+ somar item · Backspace apagar · Esc limpar
          </p>
        </section>

        {/* Coluna 2 — Destino no Desktop, ou Passo 2 no Mobile */}
        <div>
          {modoAcao === 'NENHUM' && (
            <section className="hidden rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)]/60 p-8 text-center md:block">
              <p className="font-display text-base font-semibold text-[var(--ink)]">
                Pronto para lançar
              </p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                Digite o valor na calculadora à esquerda e clique em{' '}
                <strong>Anotar Fiado</strong> ou <strong>Venda Digital</strong>.
              </p>
            </section>
          )}

          {modoAcao === 'FIADO' && (
            <section className="space-y-2.5 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[var(--ink)]">
                  Anotar no fiado
                </h2>
                <Link
                  href="/clientes/novo"
                  className="text-xs font-semibold text-[var(--accent)] underline"
                >
                  + Novo cliente
                </Link>
              </div>

              {/* Grade compacta de fiados priorizados por quantidade de registros */}
              <div className="max-h-40 overflow-y-auto">
                {clientesFiltrados.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--muted)]">
                    Nenhum cliente encontrado. Cadastre em + Novo cliente.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5">
                    {clientesFiltrados.map((cliente) => {
                      const selecionado = cliente.clienteId === clienteSelecionadoId;
                      return (
                        <button
                          key={cliente.clienteId}
                          type="button"
                          onClick={() => setClienteSelecionadoId(cliente.clienteId)}
                          className={`flex min-h-[46px] flex-col justify-between rounded-xl border px-2.5 py-1.5 text-left transition active:scale-95 ${
                            selecionado
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                              : 'border-[var(--line-soft)] bg-[var(--card)] hover:bg-[var(--elev)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-semibold text-[var(--ink)]">
                              {cliente.apelidoBalcao}
                            </span>
                            {(cliente.totalRegistrosFiado ?? 0) > 0 && (
                              <span className="shrink-0 font-mono text-[10px] text-[var(--muted)]">
                                {cliente.totalRegistrosFiado}x
                              </span>
                            )}
                          </div>
                          <span
                            className={`font-mono text-[11px] font-bold tabular-nums ${
                              cliente.saldoCentavos > 0
                                ? 'text-[var(--accent)]'
                                : 'text-[var(--success)]'
                            }`}
                          >
                            {formatarCentavosParaBRL(Math.abs(cliente.saldoCentavos))}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Busca principal posicionada na zona do polegar */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--ink)]/70" />
                <input
                  type="text"
                  enterKeyHint="done"
                  maxLength={80}
                  value={buscaCliente}
                  onChange={(e) => {
                    setBuscaCliente(e.target.value);
                    if (clienteSelecionadoId) {
                      setClienteSelecionadoId('');
                    }
                  }}
                  placeholder="Buscar apelido (ex.: Eneldina)"
                  className={`w-full rounded-xl border bg-[var(--surface)] py-3 pl-10 text-sm font-medium text-[var(--ink)] shadow-xs placeholder:text-[var(--muted)] focus:outline-none ${
                    modoNovoCliente
                      ? 'border-[var(--warn)] pr-24 ring-1 ring-[var(--warn)]/30 focus:border-[var(--warn)]'
                      : 'border-[var(--line)] pr-9 focus:border-[var(--accent)]'
                  }`}
                />
                {(modoNovoCliente || buscaCliente) && (
                  <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
                    {modoNovoCliente && (
                      <span className="rounded-md border border-[var(--warn)]/40 bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--warn)]">
                        Novo
                      </span>
                    )}
                    {buscaCliente && (
                      <button
                        type="button"
                        onClick={() => {
                          setBuscaCliente('');
                          setClienteSelecionadoId('');
                        }}
                        aria-label="Limpar busca"
                        className="rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--card)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Campo secundário discreto */}
              <div>
                <input
                  id="retirado-por"
                  type="text"
                  enterKeyHint="done"
                  maxLength={120}
                  value={retiradoPor}
                  onChange={(e) => setRetiradoPor(e.target.value)}
                  placeholder="Quem retirou? (opcional)"
                  className="w-full rounded-lg border border-dashed border-[var(--line-soft)] bg-transparent px-3 py-1.5 text-xs text-[var(--muted)] placeholder:text-[var(--muted)]/65 focus:border-solid focus:border-[var(--line)] focus:bg-[var(--bg)] focus:text-[var(--ink)] focus:outline-none"
                />
              </div>

              <div className="space-y-2 pt-0.5">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setModoAcao('NENHUM')}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--elev)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition active:scale-95 disabled:opacity-50 md:hidden"
                >
                  <Pencil className="h-4 w-4" />
                  Editar Valor
                </button>

                <button
                  type="button"
                  disabled={(!clienteSelecionadoId && !modoNovoCliente) || isPending}
                  onClick={
                    modoNovoCliente ? confirmarFiadoNovoClienteRapido : confirmarFiado
                  }
                  className={`flex min-h-[50px] w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-95 disabled:opacity-50 ${
                    modoNovoCliente
                      ? 'bg-[var(--warn)] text-white hover:opacity-90'
                      : 'bg-[var(--accent)] text-[var(--on-accent)] hover:bg-[var(--accent-deep)]'
                  }`}
                >
                  {isPending
                    ? 'Registrando...'
                    : modoNovoCliente
                      ? `Criar "${termoBuscaLimpo}" e Lançar Fiado`
                      : 'Confirmar Lançamento de Fiado'}
                </button>
              </div>
            </section>
          )}

          {modoAcao === 'VENDA_DIGITAL' && (
            <section className="space-y-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-3.5 shadow-sm">
              <h2 className="font-display text-base font-bold text-[var(--ink)]">
                Venda Direta Digital (sem fiado)
              </h2>

              <div className="grid grid-cols-2 gap-2">
                {METODOS_DIGITAIS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetodoDigital(m.id)}
                    className={`${
                      m.id === 'PIX' ? 'col-span-2' : ''
                    } min-h-[50px] rounded-xl border px-3 py-2.5 text-sm font-semibold transition active:scale-95 ${
                      metodoDigital === m.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-[var(--line-soft)] bg-[var(--card)] text-[var(--ink)] hover:bg-[var(--elev)]'
                    }`}
                  >
                    {m.label}
                    {m.id === 'CREDITO' ? ` (+${taxaCreditoPct}%)` : ''}
                  </button>
                ))}
              </div>

              {metodoDigital === 'CREDITO' && previewCredito && (
                <div className="rounded-xl border border-[var(--warn)]/30 bg-[var(--warn-soft)] p-3 text-xs text-[var(--warn)]">
                  <p>
                    Valor base:{' '}
                    <strong className="font-mono">
                      {formatarCentavosParaBRL(previewCredito.valorBaseCentavos)}
                    </strong>
                  </p>
                  <p>
                    Acréscimo (+{previewCredito.taxaAplicadaPct}%):{' '}
                    <strong className="font-mono">
                      {formatarCentavosParaBRL(previewCredito.acrescimoCentavos)}
                    </strong>
                  </p>
                  <p className="mt-1 text-sm font-bold">
                    Passar na maquininha:{' '}
                    <span className="font-mono">
                      {formatarCentavosParaBRL(previewCredito.valorMaquininhaCentavos)}
                    </span>
                  </p>
                </div>
              )}

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setModoAcao('NENHUM')}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--elev)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition active:scale-95 disabled:opacity-50 md:hidden"
                >
                  <Pencil className="h-4 w-4" />
                  Editar Valor
                </button>

                <button
                  type="button"
                  disabled={isPending}
                  onClick={confirmarVendaDigital}
                  className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] active:scale-95 disabled:opacity-50"
                >
                  {isPending ? 'Registrando...' : 'Confirmar Venda Digital'}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
