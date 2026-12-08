'use client';

import {
  CheckCircle2,
  CreditCard,
  Delete,
  MessageCircle,
  NotebookPen,
  Plus,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { lancarFiadoAction, registrarVendaDiretaAction } from '@/app/actions';
import { calcularValorComTaxaCredito } from '@/core/credito';
import {
  avaliarFitinhaCalculadora,
  formatarCentavosParaBRL,
  parseReaisParaCentavos,
} from '@/core/money';
import type { ClienteComSaldo } from '@/lib/supabase/queries';
import type { MetodoDigital } from '@/types/balcony';

interface BalcaoClientProps {
  clientes: ClienteComSaldo[];
  taxaCreditoPct: number;
}

const METODOS_DIGITAIS: Array<{ id: MetodoDigital; label: string }> = [
  { id: 'PIX_NUBANK', label: 'Pix Nubank' },
  { id: 'PIX_PICPAY', label: 'Pix PicPay' },
  { id: 'DEBITO', label: 'Débito' },
  { id: 'CREDITO', label: 'Crédito' },
];

export function BalcaoClient({ clientes, taxaCreditoPct }: BalcaoClientProps) {
  const [itens, setItens] = useState<string[]>([]);
  const [entradaAtual, setEntradaAtual] = useState<string>('');
  const [modoAcao, setModoAcao] = useState<'NENHUM' | 'FIADO' | 'VENDA_DIGITAL'>('NENHUM');
  const [buscaCliente, setBuscaCliente] = useState('');
  const [clienteSelecionadoId, setClienteSelecionadoId] = useState<string>('');
  const [retiradoPor, setRetiradoPor] = useState('');
  const [metodoDigital, setMetodoDigital] = useState<MetodoDigital>('PIX_NUBANK');
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<{
    mensagem: string;
    whatsappLink?: string | null;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const expressaoCompleta = useMemo(() => {
    const todas = [...itens, ...(entradaAtual.trim() ? [entradaAtual.trim()] : [])];
    return todas.join(' + ');
  }, [itens, entradaAtual]);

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

  const clientesFiltrados = useMemo(() => {
    const termo = buscaCliente.trim().toLowerCase();
    if (!termo) return clientes.slice(0, 8);
    return clientes.filter(
      (c) =>
        c.apelidoBalcao.toLowerCase().includes(termo) ||
        (c.nomeReal && c.nomeReal.toLowerCase().includes(termo)),
    );
  }, [clientes, buscaCliente]);

  function adicionarDigito(digito: string) {
    setErro(null);
    setSucesso(null);
    if (digito === ',' && entradaAtual.includes(',')) return;
    if (digito === ',' && entradaAtual === '') {
      setEntradaAtual('0,');
      return;
    }
    setEntradaAtual((prev) => `${prev}${digito}`);
  }

  function somarItem() {
    setErro(null);
    if (!entradaAtual.trim()) return;
    try {
      const partes = entradaAtual
        .split('+')
        .map((p) => p.trim())
        .filter(Boolean);
      if (partes.length === 0) return;
      for (const parte of partes) {
        const centavos = parseReaisParaCentavos(parte);
        if (centavos <= 0) {
          setErro('Cada item somado deve ser maior que zero.');
          return;
        }
      }
      setItens((prev) => [...prev, ...partes]);
      setEntradaAtual('');
    } catch (e: any) {
      setErro(e?.message ?? 'Valor inválido.');
    }
  }

  function apagarUltimo() {
    setErro(null);
    if (entradaAtual.length > 0) {
      setEntradaAtual((prev) => prev.slice(0, -1));
      return;
    }
    if (itens.length > 0) {
      const ultimo = itens[itens.length - 1];
      setItens((prev) => prev.slice(0, -1));
      setEntradaAtual(ultimo);
    }
  }

  function limparTudo() {
    setItens([]);
    setEntradaAtual('');
    setErro(null);
    setModoAcao('NENHUM');
    setRetiradoPor('');
    setClienteSelecionadoId('');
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
    const valorReais = (calculoAtual.totalCentavos / 100).toFixed(2);
    const historico = itens.length > 0 ? calculoAtual.fitinha : undefined;

    startTransition(async () => {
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
        mensagem: `Fiado de ${formatarCentavosParaBRL(calculoAtual.totalCentavos)} anotado para ${cliente?.apelidoBalcao ?? 'cliente'}. Saldo atual: ${formatarCentavosParaBRL(res.novoSaldoCentavos ?? 0)}.`,
        whatsappLink: res.whatsappLink,
      });
    });
  }

  function confirmarVendaDigital() {
    if (!calculoAtual.valido) {
      setErro('Digite um valor válido antes de registrar a venda.');
      return;
    }
    const valorReais = (calculoAtual.totalCentavos / 100).toFixed(2);
    const historico = itens.length > 0 ? calculoAtual.fitinha : undefined;

    startTransition(async () => {
      const res = await registrarVendaDiretaAction({
        metodo: metodoDigital,
        valorTexto: valorReais,
        historicoCalculadora: historico,
      });

      if (!res.ok) {
        setErro(res.error ?? 'Erro ao registrar venda digital.');
        return;
      }

      const bruto = formatarCentavosParaBRL(res.valorBrutoCentavos ?? calculoAtual.totalCentavos);
      const detalhe =
        metodoDigital === 'CREDITO'
          ? ` (passar ${bruto} na maquininha com +${taxaCreditoPct}%)`
          : '';
      limparTudo();
      setSucesso({
        mensagem: `Venda ${metodoDigital.replace('_', ' ')} registrada: ${bruto}${detalhe}.`,
      });
    });
  }

  return (
    <div className="space-y-4">
      {sucesso && (
        <div
          role="status"
          className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <p>{sucesso.mensagem}</p>
            </div>
            <button
              type="button"
              onClick={() => setSucesso(null)}
              aria-label="Fechar aviso"
              className="rounded-lg p-1 text-emerald-300 hover:bg-emerald-500/20"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {sucesso.whatsappLink && (
            <a
              href={sucesso.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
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

      {/* Visor da Calculadora com Fitinha */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div className="mb-1 flex items-center justify-between text-xs text-[var(--foreground-muted)]">
          <span>Fitinha do Balcão</span>
          {previewCredito && (
            <span className="font-mono text-amber-400">
              Crédito (+{taxaCreditoPct}%):{' '}
              {formatarCentavosParaBRL(previewCredito.valorMaquininhaCentavos)}
            </span>
          )}
        </div>

        <p className="min-h-[20px] break-all font-mono text-xs text-zinc-400">
          {expressaoCompleta || 'Digite valores ou some itens com +'}
        </p>

        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="font-display text-3xl font-bold tracking-tight text-white">
            {formatarCentavosParaBRL(calculoAtual.totalCentavos)}
          </span>
          <input
            aria-label="Digitar valor direto"
            type="text"
            inputMode="decimal"
            disabled={isPending}
            value={entradaAtual}
            onChange={(e) => {
              setErro(null);
              setEntradaAtual(e.target.value);
            }}
            placeholder="0,00"
            className="w-28 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-right font-mono text-base text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
          />
        </div>

        {/* Teclado numérico mobile-first (>= 52px por tecla) */}
        <div className="mt-4 grid grid-cols-4 gap-2">
          {['7', '8', '9'].map((n) => (
            <button
              key={n}
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito(n)}
              className="min-h-[52px] rounded-xl bg-[var(--surface-card)] font-mono text-lg font-semibold text-white active:scale-95 disabled:opacity-50"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={isPending}
            onClick={apagarUltimo}
            aria-label="Apagar"
            className="flex min-h-[52px] items-center justify-center rounded-xl bg-[var(--surface-elevated)] text-zinc-200 active:scale-95 disabled:opacity-50"
          >
            <Delete className="h-5 w-5" />
          </button>

          {['4', '5', '6'].map((n) => (
            <button
              key={n}
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito(n)}
              className="min-h-[52px] rounded-xl bg-[var(--surface-card)] font-mono text-lg font-semibold text-white active:scale-95 disabled:opacity-50"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={isPending}
            onClick={limparTudo}
            className="min-h-[52px] rounded-xl bg-[var(--surface-elevated)] text-sm font-semibold text-zinc-300 active:scale-95 disabled:opacity-50"
          >
            C
          </button>

          {['1', '2', '3'].map((n) => (
            <button
              key={n}
              type="button"
              disabled={isPending}
              onClick={() => adicionarDigito(n)}
              className="min-h-[52px] rounded-xl bg-[var(--surface-card)] font-mono text-lg font-semibold text-white active:scale-95 disabled:opacity-50"
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            disabled={isPending}
            onClick={somarItem}
            aria-label="Somar próximo item"
            className="row-span-2 flex min-h-[112px] flex-col items-center justify-center rounded-xl bg-[var(--accent)]/20 text-[var(--accent-light)] ring-1 ring-[var(--accent)]/40 active:scale-95 disabled:opacity-50"
          >
            <Plus className="h-6 w-6" />
            <span className="text-xs font-semibold">Item</span>
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => adicionarDigito('0')}
            className="col-span-2 min-h-[52px] rounded-xl bg-[var(--surface-card)] font-mono text-lg font-semibold text-white active:scale-95 disabled:opacity-50"
          >
            0
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => adicionarDigito(',')}
            className="min-h-[52px] rounded-xl bg-[var(--surface-card)] font-mono text-lg font-semibold text-white active:scale-95 disabled:opacity-50"
          >
            ,
          </button>
        </div>

        {/* Botões de Encaminhamento */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!calculoAtual.valido || isPending}
            onClick={() => {
              setErro(null);
              setModoAcao(modoAcao === 'FIADO' ? 'NENHUM' : 'FIADO');
            }}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)] disabled:opacity-40"
          >
            <NotebookPen className="h-4 w-4" />
            Anotar Fiado
          </button>
          <button
            type="button"
            disabled={!calculoAtual.valido || isPending}
            onClick={() => {
              setErro(null);
              setModoAcao(modoAcao === 'VENDA_DIGITAL' ? 'NENHUM' : 'VENDA_DIGITAL');
            }}
            className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-3 text-sm font-semibold text-white transition hover:border-white/25 disabled:opacity-40"
          >
            <CreditCard className="h-4 w-4" />
            Venda Digital
          </button>
        </div>
      </section>

      {/* Painel Rápido: Anotar no Fiado */}
      {modoAcao === 'FIADO' && (
        <section className="space-y-3 rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              Anotar {formatarCentavosParaBRL(calculoAtual.totalCentavos)} no Fiado
            </h2>
            <Link
              href="/clientes?novo=1"
              className="text-xs font-medium text-[var(--accent-light)] underline"
            >
              + Novo cliente
            </Link>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              value={buscaCliente}
              onChange={(e) => setBuscaCliente(e.target.value)}
              placeholder="Buscar apelido (ex.: Fabiana Social)"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] py-3 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="max-h-48 space-y-1.5 overflow-y-auto">
            {clientesFiltrados.length === 0 ? (
              <p className="py-3 text-center text-xs text-zinc-400">
                Nenhum cliente encontrado. Cadastre na aba Clientes.
              </p>
            ) : (
              clientesFiltrados.map((cliente) => {
                const selecionado = cliente.clienteId === clienteSelecionadoId;
                return (
                  <button
                    key={cliente.clienteId}
                    type="button"
                    onClick={() => setClienteSelecionadoId(cliente.clienteId)}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      selecionado
                        ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-zinc-200'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-medium">{cliente.apelidoBalcao}</p>
                      {cliente.nomeReal && (
                        <p className="text-xs text-zinc-400">{cliente.nomeReal}</p>
                      )}
                    </div>
                    <span className="font-mono text-xs text-zinc-300">
                      {formatarCentavosParaBRL(cliente.saldoCentavos)}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div>
            <label
              htmlFor="retirado-por"
              className="mb-1 block text-xs text-[var(--foreground-muted)]"
            >
              Quem retirou na loja? (opcional)
            </label>
            <input
              id="retirado-por"
              type="text"
              maxLength={120}
              value={retiradoPor}
              onChange={(e) => setRetiradoPor(e.target.value)}
              placeholder="Ex.: Filha Maria, esposa..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            disabled={!clienteSelecionadoId || isPending}
            onClick={confirmarFiado}
            className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)] disabled:opacity-50"
          >
            {isPending ? 'Registrando...' : 'Confirmar Lançamento de Fiado'}
          </button>
        </section>
      )}

      {/* Painel Rápido: Venda Direta Digital */}
      {modoAcao === 'VENDA_DIGITAL' && (
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
          <h2 className="font-display text-sm font-semibold text-white">
            Venda Direta Digital (sem fiado)
          </h2>

          <div className="grid grid-cols-2 gap-2">
            {METODOS_DIGITAIS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMetodoDigital(m.id)}
                className={`min-h-[48px] rounded-xl border px-3 py-2.5 text-sm font-medium transition ${
                  metodoDigital === m.id
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-card)] text-zinc-300'
                }`}
              >
                {m.label}
                {m.id === 'CREDITO' ? ` (+${taxaCreditoPct}%)` : ''}
              </button>
            ))}
          </div>

          {metodoDigital === 'CREDITO' && previewCredito && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <p>
                Valor base: <strong>{formatarCentavosParaBRL(previewCredito.valorBaseCentavos)}</strong>
              </p>
              <p>
                Acréscimo (+{previewCredito.taxaAplicadaPct}%):{' '}
                <strong>{formatarCentavosParaBRL(previewCredito.acrescimoCentavos)}</strong>
              </p>
              <p className="mt-1 text-sm font-bold text-amber-300">
                Passar na maquininha:{' '}
                {formatarCentavosParaBRL(previewCredito.valorMaquininhaCentavos)}
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={isPending}
            onClick={confirmarVendaDigital}
            className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)] disabled:opacity-50"
          >
            {isPending ? 'Registrando...' : 'Confirmar Venda Digital'}
          </button>
        </section>
      )}
    </div>
  );
}
