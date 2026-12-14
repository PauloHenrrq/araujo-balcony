'use client';

import {
  CheckCircle2,
  CreditCard,
  Delete,
  MessageCircle,
  NotebookPen,
  Pencil,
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
  formatarCentavosVisor,
  normalizarOperadorCalc,
  type OperadorCalc,
  parseReaisParaCentavos,
  resolverParcialAoOperar,
  simboloOperadorCalc,
} from '@/core/money';
import type { ClienteComSaldo } from '@/lib/supabase/queries';
import type { MetodoDigital } from '@/types/balcony';

interface BalcaoClientProps {
  clientes: ClienteComSaldo[];
  taxaCreditoPct: number;
}

export function BalcaoClient({ clientes, taxaCreditoPct }: BalcaoClientProps) {
  const [tokens, setTokens] = useState<string[]>([]);
  const [visor, setVisor] = useState<string>('0');
  const [substituirVisor, setSubstituirVisor] = useState<boolean>(true);
  const [ultimoFoiIgual, setUltimoFoiIgual] = useState<boolean>(false);
  const [prefixoFitinha, setPrefixoFitinha] = useState<string>('');
  const [ultimaFitinha, setUltimaFitinha] = useState<string>('');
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

  const operadorPendente: OperadorCalc | null = useMemo(() => {
    if (!substituirVisor || ultimoFoiIgual || tokens.length === 0) return null;
    return normalizarOperadorCalc(tokens[tokens.length - 1]);
  }, [tokens, substituirVisor, ultimoFoiIgual]);

  const totalItens = useMemo(() => {
    if (ultimaFitinha) {
      return ultimaFitinha.split(/\s+[+−×÷=]\s+/).length;
    }
    const qtdPrefixo = prefixoFitinha
      ? prefixoFitinha.split(/\s+[+−×÷=]\s+/).length
      : 0;
    return qtdPrefixo + Math.ceil(tokens.length / 2) + (substituirVisor ? 0 : 1);
  }, [tokens, substituirVisor, prefixoFitinha, ultimaFitinha]);

  const confirmandoLimpar = confirmarLimpar && totalItens > 3;

  const formatarTokensParaExibicao = useCallback((lista: string[]) => {
    return lista
      .map((t) => {
        const op = normalizarOperadorCalc(t);
        return op ? simboloOperadorCalc(op) : t;
      })
      .join(' ');
  }, []);

  const expressaoCompleta = useMemo(() => {
    if (ultimoFoiIgual && ultimaFitinha) {
      return ultimaFitinha;
    }
    if (tokens.length === 0 && substituirVisor && visor === '0') {
      return '';
    }
    const lista = substituirVisor ? tokens : [...tokens, visor];
    const atual = formatarTokensParaExibicao(lista);
    if (prefixoFitinha && atual) return `${prefixoFitinha} ${atual}`;
    return prefixoFitinha || atual;
  }, [
    tokens,
    visor,
    substituirVisor,
    ultimoFoiIgual,
    prefixoFitinha,
    ultimaFitinha,
    formatarTokensParaExibicao,
  ]);

  const expressaoAvaliavel = useMemo(() => {
    if (ultimoFoiIgual) {
      return visor;
    }
    if (tokens.length === 0 && substituirVisor && visor === '0') {
      return '';
    }
    const lista = substituirVisor
      ? normalizarOperadorCalc(tokens[tokens.length - 1] ?? '')
        ? tokens.slice(0, -1)
        : tokens
      : [...tokens, visor];
    return lista.join(' ');
  }, [tokens, visor, substituirVisor, ultimoFoiIgual]);

  // Mantém a fitinha acompanhando automaticamente o último número à direita
  useEffect(() => {
    const el = fitinhaRef.current;
    if (el) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [expressaoCompleta]);

  const calculoAtual = useMemo(() => {
    if (!expressaoAvaliavel) {
      return { totalCentavos: 0, fitinha: '', valido: false };
    }
    try {
      const res = avaliarFitinhaCalculadora(expressaoAvaliavel);
      return {
        totalCentavos: res.totalCentavos,
        fitinha: expressaoCompleta || res.fitinhaNormalizada,
        valido: res.totalCentavos > 0,
      };
    } catch {
      return { totalCentavos: 0, fitinha: expressaoCompleta, valido: false };
    }
  }, [expressaoAvaliavel, expressaoCompleta]);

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

  const adicionarDigito = useCallback(
    (digito: string) => {
      setErro(null);
      setSucesso(null);
      setConfirmarLimpar(false);

      if (ultimoFoiIgual) {
        setTokens([]);
        setPrefixoFitinha('');
        setUltimaFitinha('');
        setUltimoFoiIgual(false);
        setSubstituirVisor(false);
        setVisor(digito === ',' ? '0,' : digito);
        return;
      }

      if (substituirVisor) {
        setSubstituirVisor(false);
        setVisor(digito === ',' ? '0,' : digito);
        return;
      }

      setVisor((prev) => {
        if (digito === ',') {
          return prev.includes(',') ? prev : `${prev},`;
        }
        if (prev === '0') return digito;
        const partes = prev.split(',');
        if (partes[1] !== undefined && partes[1].length >= 2) return prev;
        if (prev.length >= 10) return prev;
        return `${prev}${digito}`;
      });
    },
    [substituirVisor, ultimoFoiIgual],
  );

  const aplicarOperador = useCallback(
    (op: OperadorCalc) => {
      setErro(null);
      setSucesso(null);
      setConfirmarLimpar(false);

      if (ultimoFoiIgual) {
        if (visor.startsWith('-')) {
          setErro('Não é possível continuar uma conta a partir de valor negativo.');
          return;
        }
        const fitinhaSemResultado = ultimaFitinha
          ? ultimaFitinha.replace(/\s*=\s*[^=]+$/, ' =')
          : '';
        setPrefixoFitinha(fitinhaSemResultado);
        setTokens([visor, op]);
        setUltimaFitinha('');
        setUltimoFoiIgual(false);
        setSubstituirVisor(true);
        return;
      }

      // Se acabou de apertar um sinal e apertou outro (ou o mesmo) sem digitar número
      if (substituirVisor && tokens.length > 0 && normalizarOperadorCalc(tokens[tokens.length - 1])) {
        const base = tokens.slice(0, -1);
        const ultimoNum = base[base.length - 1] ?? visor;
        const baseSemUltimo = base.slice(0, -1);
        try {
          const parcial = resolverParcialAoOperar(baseSemUltimo, ultimoNum, op);
          setVisor(formatarCentavosVisor(parcial));
        } catch {
          // mantém visor atual
        }
        setTokens([...base, op]);
        return;
      }

      // Primeiro número ainda em 0 sem nada digitado
      if (tokens.length === 0 && substituirVisor) {
        try {
          if (parseReaisParaCentavos(visor) <= 0) return;
        } catch {
          return;
        }
      }

      try {
        const parcial = resolverParcialAoOperar(tokens, visor, op);
        setTokens((prev) => [...prev, visor, op]);
        setVisor(formatarCentavosVisor(parcial));
        setSubstituirVisor(true);
      } catch (e: unknown) {
        setErro(e instanceof Error ? e.message : 'Operação inválida.');
      }
    },
    [tokens, visor, substituirVisor, ultimoFoiIgual, ultimaFitinha],
  );

  const calcularIgual = useCallback(() => {
    setErro(null);
    setConfirmarLimpar(false);

    if (ultimoFoiIgual) return;
    const lista = substituirVisor
      ? normalizarOperadorCalc(tokens[tokens.length - 1] ?? '')
        ? tokens.slice(0, -1)
        : tokens
      : [...tokens, visor];

    if (lista.length === 0) return;

    try {
      const res = avaliarFitinhaCalculadora(lista.join(' '));
      const resultadoVisor = formatarCentavosVisor(res.totalCentavos);
      const segmento = formatarTokensParaExibicao(lista);
      const novaFitinha = prefixoFitinha
        ? `${prefixoFitinha} ${segmento} = ${resultadoVisor}`
        : `${segmento} = ${resultadoVisor}`;
      setUltimaFitinha(novaFitinha);
      setPrefixoFitinha('');
      setTokens([]);
      setVisor(resultadoVisor);
      setSubstituirVisor(true);
      setUltimoFoiIgual(true);
    } catch (e: unknown) {
      setErro(e instanceof Error ? e.message : 'Não foi possível calcular.');
    }
  }, [
    tokens,
    visor,
    substituirVisor,
    ultimoFoiIgual,
    prefixoFitinha,
    formatarTokensParaExibicao,
  ]);

  const apagarUltimo = useCallback(() => {
    setErro(null);
    setConfirmarLimpar(false);

    if (ultimoFoiIgual) {
      setUltimaFitinha('');
      setPrefixoFitinha('');
      setUltimoFoiIgual(false);
      setVisor('0');
      setSubstituirVisor(true);
      return;
    }

    if (!substituirVisor) {
      if (visor.length > 1) {
        setVisor((prev) => prev.slice(0, -1));
      } else {
        setVisor('0');
        setSubstituirVisor(true);
      }
      return;
    }

    if (tokens.length === 2 && prefixoFitinha) {
      const resultadoAnterior = tokens[0];
      setUltimaFitinha(`${prefixoFitinha} ${resultadoAnterior}`);
      setPrefixoFitinha('');
      setTokens([]);
      setVisor(resultadoAnterior);
      setSubstituirVisor(true);
      setUltimoFoiIgual(true);
      return;
    }

    if (tokens.length >= 2) {
      const anterior = tokens[tokens.length - 2];
      setTokens((prev) => prev.slice(0, -2));
      setVisor(anterior);
      setSubstituirVisor(false);
    }
  }, [tokens, visor, substituirVisor, ultimoFoiIgual, prefixoFitinha]);

  const limparTudo = useCallback(() => {
    setTokens([]);
    setVisor('0');
    setSubstituirVisor(true);
    setUltimoFoiIgual(false);
    setPrefixoFitinha('');
    setUltimaFitinha('');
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
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        aplicarOperador(e.key);
      } else if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        aplicarOperador('*');
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        calcularIgual();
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
    const historico = totalItens > 1 ? calculoAtual.fitinha : undefined;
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
    const historico = totalItens > 1 ? calculoAtual.fitinha : undefined;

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
    const historico = totalItens > 1 ? calculoAtual.fitinha : undefined;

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

      {/* Valor superior centralizado e 35% maior no Mobile durante Fiado ou Venda Direta */}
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

          {/* Visor principal estilo calculadora (somente display, sem <input>) */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] px-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  {operadorPendente ? 'Parcial' : 'Total'}
                </span>
                {operadorPendente && (
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent)]">
                    {simboloOperadorCalc(operadorPendente)}
                  </span>
                )}
              </div>
              <span className="block truncate font-display text-3xl font-bold leading-tight tabular-nums text-[var(--ink)]">
                R$ {visor}
              </span>
            </div>

            {calculoAtual.valido && tokens.length > 0 && !ultimoFoiIgual && (
              <div className="shrink-0 text-right">
                <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Total final
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--muted)]">
                  {formatarCentavosParaBRL(calculoAtual.totalCentavos)}
                </span>
              </div>
            )}
          </div>

          {/* Linha da Fitinha logo abaixo do visor, acompanhando o último número à direita */}
          <div
            ref={fitinhaRef}
            className="mt-1.5 h-[24px] overflow-x-auto whitespace-nowrap px-0.5 font-mono text-[13.2px] leading-[24px] text-[var(--muted)]"
          >
            {expressaoCompleta || 'Use o teclado abaixo para calcular'}
          </div>

          {/* Teclado 4x5 estilo calculadora */}
          <div className="mt-2.5 grid grid-cols-4 gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={handleLimparClick}
              aria-label={
                confirmandoLimpar
                  ? 'Confirmar limpeza de todos os itens'
                  : 'Limpar calculadora'
              }
              className={`min-h-[46px] rounded-xl text-xs font-semibold uppercase transition active:scale-95 disabled:opacity-50 ${
                confirmandoLimpar
                  ? 'bg-[var(--accent)] text-[var(--on-accent)] ring-2 ring-[var(--accent)]/30'
                  : 'bg-[var(--elev)] text-[var(--muted)]'
              }`}
            >
              {confirmandoLimpar ? 'Limpar?' : 'Limpar'}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={apagarUltimo}
              aria-label="Apagar"
              className="flex min-h-[46px] items-center justify-center rounded-xl bg-[var(--elev)] text-[var(--ink)] active:scale-95 disabled:opacity-50"
            >
              <Delete className="h-5 w-5" />
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => aplicarOperador('/')}
              aria-label="Dividir"
              className={`min-h-[46px] rounded-xl border font-mono text-xl font-bold transition active:scale-95 disabled:opacity-50 ${
                operadorPendente === '/'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border-[var(--line-soft)] bg-[var(--elev)] text-[var(--ink)]'
              }`}
            >
              ÷
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => aplicarOperador('*')}
              aria-label="Multiplicar"
              className={`min-h-[46px] rounded-xl border font-mono text-xl font-bold transition active:scale-95 disabled:opacity-50 ${
                operadorPendente === '*'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border-[var(--line-soft)] bg-[var(--elev)] text-[var(--ink)]'
              }`}
            >
              ×
            </button>

            {['7', '8', '9'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[46px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={isPending}
              onClick={() => aplicarOperador('-')}
              aria-label="Subtrair"
              className={`min-h-[46px] rounded-xl border font-mono text-xl font-bold transition active:scale-95 disabled:opacity-50 ${
                operadorPendente === '-'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border-[var(--line-soft)] bg-[var(--elev)] text-[var(--ink)]'
              }`}
            >
              −
            </button>

            {['4', '5', '6'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[46px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}
            <div className="col-start-4 row-start-3 row-span-3 flex flex-col gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => aplicarOperador('+')}
                aria-label="Somar"
                className={`flex flex-1 items-center justify-center rounded-xl border font-mono text-2xl font-bold transition active:scale-95 disabled:opacity-50 ${
                  operadorPendente === '+'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
                    : 'border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                +
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={calcularIgual}
                aria-label="Calcular total"
                className="flex flex-1 items-center justify-center rounded-xl bg-[var(--accent)] font-mono text-2xl font-bold text-[var(--on-accent)] transition active:scale-95 disabled:opacity-40"
              >
                =
              </button>
            </div>

            {['1', '2', '3'].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isPending}
                onClick={() => adicionarDigito(n)}
                className="min-h-[46px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
              >
                {n}
              </button>
            ))}

            <button
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito('0')}
              className="col-span-2 min-h-[46px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
            >
              0
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito(',')}
              className="min-h-[46px] rounded-xl border border-[var(--line-soft)] bg-[var(--card)] font-mono text-lg font-semibold text-[var(--ink)] active:scale-95 disabled:opacity-50"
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
              Venda Direta
            </button>
          </div>

          <p className="mt-2.5 hidden text-center font-mono text-[11px] text-[var(--muted)] md:block">
            Atalhos: 0–9 digitar · + − × ÷ operar · Enter/= calcular · Backspace apagar · Esc limpar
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
                <strong>Anotar Fiado</strong> ou <strong>Venda Direta</strong>.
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
                Venda Direta (sem fiado)
              </h2>

              <div className="grid grid-cols-2 gap-2">
                {METODOS_DIGITAIS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetodoDigital(m.id)}
                    className={`min-h-[50px] rounded-xl border px-3 py-2.5 text-sm font-semibold transition active:scale-95 ${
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
                  {isPending ? 'Registrando...' : 'Confirmar Venda Direta'}
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
