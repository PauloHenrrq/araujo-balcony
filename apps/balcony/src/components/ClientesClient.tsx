'use client';

import { ChevronRight, Plus, Search, UserPlus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { criarClienteAction } from '@/app/actions';
import { formatarCentavosParaBRL } from '@/core/money';
import type { ClienteComSaldo } from '@/lib/supabase/queries';

interface ClientesClientProps {
  clientes: ClienteComSaldo[];
  abrirFormularioInicial?: boolean;
}

export function ClientesClient({
  clientes,
  abrirFormularioInicial = false,
}: ClientesClientProps) {
  const router = useRouter();
  const [busca, setBusca] = useState('');
  const [mostrarForm, setMostrarForm] = useState(abrirFormularioInicial);
  const [apelido, setApelido] = useState('');
  const [nomeReal, setNomeReal] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [semWhatsapp, setSemWhatsapp] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const totalEmAberto = useMemo(
    () => clientes.reduce((acc, c) => acc + Math.max(0, c.saldoCentavos), 0),
    [clientes],
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return clientes;
    return clientes.filter(
      (c) =>
        c.apelidoBalcao.toLowerCase().includes(termo) ||
        (c.nomeReal && c.nomeReal.toLowerCase().includes(termo)),
    );
  }, [clientes, busca]);

  function handleCriarCliente(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    startTransition(async () => {
      const res = await criarClienteAction({
        apelidoBalcao: apelido,
        nomeReal,
        whatsapp,
        semWhatsapp,
        observacoes,
      });

      if (!res.ok) {
        setErro(res.error ?? 'Erro ao cadastrar cliente.');
        return;
      }

      setApelido('');
      setNomeReal('');
      setWhatsapp('');
      setSemWhatsapp(false);
      setObservacoes('');
      setMostrarForm(false);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Resumo total de fiado na rua */}
      <section className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            Total em aberto ({clientes.length} clientes)
          </p>
          <p className="mt-1 font-display text-2xl font-bold text-white">
            {formatarCentavosParaBRL(totalEmAberto)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErro(null);
            setMostrarForm((prev) => !prev);
          }}
          className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)]"
        >
          {mostrarForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {mostrarForm ? 'Fechar' : 'Novo'}
        </button>
      </section>

      {/* Formulário rápido de novo cliente */}
      {mostrarForm && (
        <form
          onSubmit={handleCriarCliente}
          className="space-y-3 rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserPlus className="h-4 w-4 text-[var(--accent)]" />
            <span>Cadastrar Cliente Fixo</span>
          </div>

          <div>
            <label
              htmlFor="apelido"
              className="mb-1 block text-xs text-[var(--foreground-muted)]"
            >
              Apelido no balcão * (único)
            </label>
            <input
              id="apelido"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={apelido}
              onChange={(e) => setApelido(e.target.value)}
              placeholder="Ex.: Fabiana Social, Fabiana Cab"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="nome-real"
              className="mb-1 block text-xs text-[var(--foreground-muted)]"
            >
              Nome real (opcional)
            </label>
            <input
              id="nome-real"
              type="text"
              maxLength={120}
              value={nomeReal}
              onChange={(e) => setNomeReal(e.target.value)}
              placeholder="Nome completo"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-zinc-200">
            <input
              type="checkbox"
              checked={semWhatsapp}
              onChange={(e) => setSemWhatsapp(e.target.checked)}
              className="h-5 w-5 accent-[var(--accent)]"
            />
            <span>Cliente sem WhatsApp (conferência apenas na tela)</span>
          </label>

          {!semWhatsapp && (
            <div>
              <label
                htmlFor="whatsapp"
                className="mb-1 block text-xs text-[var(--foreground-muted)]"
              >
                WhatsApp com DDD (opcional)
              </label>
              <input
                id="whatsapp"
                type="tel"
                inputMode="tel"
                maxLength={25}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="obs"
              className="mb-1 block text-xs text-[var(--foreground-muted)]"
            >
              Observação (opcional)
            </label>
            <input
              id="obs"
              type="text"
              maxLength={280}
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Referência ou combinado"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {erro && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-3.5 py-2.5 text-xs text-[var(--accent-light)]"
            >
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[var(--accent-deep)] disabled:opacity-50"
          >
            {isPending ? 'Salvando...' : 'Salvar Cliente'}
          </button>
        </form>
      )}

      {/* Busca instantânea */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
        <input
          type="text"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por apelido ou nome..."
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] py-3 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
        />
      </div>

      {/* Lista de clientes */}
      <section className="space-y-2">
        {filtrados.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--foreground-muted)]">
            Nenhum cliente encontrado.
          </div>
        ) : (
          filtrados.map((cliente) => (
            <Link
              key={cliente.clienteId}
              href={`/clientes/${cliente.clienteId}`}
              className="flex min-h-[64px] items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 transition hover:border-white/20"
            >
              <div className="min-w-0 pr-3">
                <p className="truncate font-medium text-white">
                  {cliente.apelidoBalcao}
                </p>
                <p className="truncate text-xs text-[var(--foreground-muted)]">
                  {cliente.nomeReal || (cliente.semWhatsapp ? 'Sem WhatsApp (conferência na tela)' : 'Cliente fixo')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-sm font-semibold ${
                    cliente.saldoCentavos > 0 ? 'text-[var(--accent-light)]' : 'text-emerald-400'
                  }`}
                >
                  {formatarCentavosParaBRL(cliente.saldoCentavos)}
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-500" />
              </div>
            </Link>
          ))
        )}
      </section>
    </div>
  );
}
