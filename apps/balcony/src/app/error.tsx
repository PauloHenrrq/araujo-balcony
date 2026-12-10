'use client';

import { AlertTriangle, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Balcony Error Boundary]', error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] px-4 py-8 text-[var(--ink)]">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-6 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--warn-soft)] text-[var(--warn)]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[var(--ink)]">
            Falha ao carregar os dados
          </h2>
          <p className="text-xs text-[var(--muted)]">
            Verifique a conexão com a internet e tente novamente. Nenhum valor financeiro foi alterado.
          </p>
        </div>
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
            Tentar novamente
          </button>
          <Link
            href="/"
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-xs font-semibold text-[var(--ink)]"
          >
            Voltar para o Balcão
          </Link>
        </div>
      </div>
    </div>
  );
}
