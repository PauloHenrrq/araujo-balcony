'use client';

import { useActionState } from 'react';
import { Lock, Store } from 'lucide-react';
import { loginAction, type LoginState } from './actions';

const initialState: LoginState = {};

export default function LoginPage() {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#0c0c0e] px-4 py-10 text-zinc-100">
      <section className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#141417] p-6 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF2A2A]/15 text-[#FF2A2A] ring-1 ring-[#FF2A2A]/30">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-white">
              Balcony
            </h1>
            <p className="text-xs text-zinc-400">
              Mercadinho Araújo · Acesso restrito
            </p>
          </div>
        </div>

        <form action={formAction} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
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
              className="w-full rounded-xl border border-white/10 bg-[#18181c] px-4 py-3 text-base text-white placeholder:text-zinc-500 focus:border-[#FF2A2A] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-400"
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
              className="w-full rounded-xl border border-white/10 bg-[#18181c] px-4 py-3 text-base text-white placeholder:text-zinc-500 focus:border-[#FF2A2A] focus:outline-none"
            />
          </div>

          {state.error && (
            <p
              role="alert"
              className="rounded-xl border border-[#FF2A2A]/30 bg-[#FF2A2A]/10 px-3.5 py-2.5 text-sm text-[#FF5555]"
            >
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF2A2A] px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-[#D41111] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" />
            {isPending ? 'Entrando...' : 'Entrar no Balcão'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-zinc-500">
          Sessão individual por aparelho · Acesso exclusivo para operadores autorizados
        </p>
      </section>
    </main>
  );
}
