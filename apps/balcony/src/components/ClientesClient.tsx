'use client';

import {
  AlertTriangle,
  ChevronRight,
  Search,
  SquarePen,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { formatarCentavosParaBRL } from '@/core/money';
import type { ClienteComSaldo } from '@/lib/supabase/queries';

interface ClientesClientProps {
  clientes: ClienteComSaldo[];
}

export function ClientesClient({ clientes }: ClientesClientProps) {
  const [busca, setBusca] = useState('');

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

  return (
    <div className="space-y-3.5 pb-20">
      {/* Resumo total centralizado + contador separado */}
      <section className="flex flex-col items-center rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] px-4 py-5 text-center shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
          Total em aberto
        </p>
        <p className="mt-1 font-display text-3xl font-bold tabular-nums text-[var(--ink)]">
          {formatarCentavosParaBRL(totalEmAberto)}
        </p>
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--line-soft)] bg-[var(--bg)] px-3 py-1 text-xs font-semibold text-[var(--ink)]">
          <Users className="h-3.5 w-3.5 text-[var(--accent)]" />
          <span className="tabular-nums">
            {clientes.length} {clientes.length === 1 ? 'cliente' : 'clientes'}
          </span>
        </div>
      </section>

      {/* Busca sticky com limpar em 1 toque */}
      <div className="sticky top-[57px] z-10 bg-[var(--bg)] py-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted)]" />
          <input
            type="text"
            enterKeyHint="done"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por apelido ou nome..."
            className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] py-3 pl-10 pr-10 text-sm text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:outline-none"
          />
          {busca && (
            <button
              type="button"
              onClick={() => setBusca('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-2.5 rounded-lg p-1 text-[var(--muted)] hover:bg-[var(--card)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Lista de clientes */}
      <section className="space-y-2">
        {filtrados.length === 0 ? (
          <div className="rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--muted)]">
            Nenhum cliente encontrado.
          </div>
        ) : (
          filtrados.map((cliente) => {
            const devedor = cliente.saldoCentavos > 0;
            const credito = cliente.saldoCentavos < 0;
            const cadastroIncompleto =
              !cliente.nomeReal?.trim() &&
              !cliente.whatsapp?.trim() &&
              !cliente.semWhatsapp;
            return (
              <Link
                key={cliente.clienteId}
                href={`/clientes/${cliente.clienteId}`}
                className="flex min-h-[64px] items-center justify-between rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] px-4 py-3 shadow-sm transition hover:border-[var(--line)]"
              >
                <div className="min-w-0 pr-3">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate font-semibold text-[var(--ink)]">
                      {cliente.apelidoBalcao}
                    </p>
                    {cadastroIncompleto && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--warn)]/35 bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warn)]">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Incompleto
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-[var(--muted)]">
                    {cliente.nomeReal ||
                      (cliente.semWhatsapp
                        ? 'Sem WhatsApp'
                        : cadastroIncompleto
                          ? 'Faltam nome completo / WhatsApp'
                          : 'Cliente fixo')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="text-right">
                    <span
                      className={`block font-mono text-sm font-bold tabular-nums ${
                        devedor
                          ? 'text-[var(--accent)]'
                          : credito
                            ? 'text-[var(--success)]'
                            : 'text-[var(--muted)]'
                      }`}
                    >
                      {formatarCentavosParaBRL(Math.abs(cliente.saldoCentavos))}
                    </span>
                    <span className="text-[11px] font-medium text-[var(--muted)]">
                      {devedor ? 'Devedor' : credito ? 'Crédito a favor' : 'Quitado'}
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--control)]" />
                </div>
              </Link>
            );
          })
        )}
      </section>

      {/* Botão flutuante (balão) para abrir a aba de Novo Cliente */}
      <Link
        href="/clientes/novo"
        aria-label="Novo cliente"
        title="Novo cliente"
        className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] right-4 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-lg transition hover:bg-[var(--accent-deep)] active:scale-95 md:bottom-6 md:right-6"
      >
        <SquarePen className="h-6 w-6" />
      </Link>
    </div>
  );
}
