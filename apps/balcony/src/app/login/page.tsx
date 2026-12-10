'use client';

import { useActionState } from 'react';
import { Lock, Store } from 'lucide-react';
import { loginAction, type LoginState } from './actions';

const initialState: LoginState = {};

export default function LoginPage() {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);

  return (
    <main className="min-h-dvh flex overflow-y-auto bg-[var(--bg)] px-4 py-8 text-[var(--ink)]">
      <section className="my-auto mx-auto w-full max-w-sm rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--ink)]">
              Balcão
            </h1>
            <p className="text-xs text-[var(--muted)]">
              Mercadinho Araújo · Acesso restrito
            </p>
          </div>
        </div>

        <form action={formAction} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]"
            >
              E-mail do operador
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              maxLength={254}
              defaultValue={state.email ?? ''}
              autoComplete="email"
              inputMode="email"
              placeholder="operador@mercadinho.com"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-base text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[var(--muted)]"
            >
              Senha
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={6}
              maxLength={128}
              autoComplete="current-password"
              placeholder="••••••••"
              className="w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-base text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {state.error && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm font-medium text-[var(--accent-deep)]"
            >
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {isPending ? 'Entrando...' : 'Entrar no Balcão'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[var(--muted)]">
          Sessão individual por aparelho · Acesso exclusivo para operadores autorizados
        </p>
      </section>
    </main>
  );
}
