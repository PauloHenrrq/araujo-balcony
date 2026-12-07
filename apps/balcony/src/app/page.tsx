import { LogOut, ShieldCheck, Store } from 'lucide-react';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { logoutAction } from './login/actions';
import { createClient } from '@/lib/supabase/server';

async function BalconyShell() {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    redirect('/login');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: operador } = await supabase
    .from('operadores')
    .select('nome, ativo')
    .eq('id', user.id)
    .maybeSingle();

  if (!operador || !operador.ativo) {
    redirect('/login');
  }

  return (
    <div className="mx-auto max-w-md space-y-6">
      <header className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#141417] px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF2A2A]/15 text-[#FF2A2A]">
            <Store className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-base font-semibold text-white">
              Balcony
            </h1>
            <p className="text-xs text-zinc-400">Turno: {operador.nome}</p>
          </div>
        </div>

        <form action={logoutAction}>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#18181c] px-3 py-2 text-xs text-zinc-300 transition hover:border-[#FF2A2A]/40 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </form>
      </header>

      <section className="rounded-2xl border border-white/10 bg-[#141417] p-5">
        <div className="mb-3 flex items-center gap-2 text-emerald-400">
          <ShieldCheck className="h-4 w-4" />
          <span className="text-xs font-medium uppercase tracking-wider">
            Fase 1 — Fundação Ativa
          </span>
        </div>
        <p className="text-sm leading-relaxed text-zinc-300">
          Autenticação fechada, Ledger imutável e núcleo financeiro testado estão prontos.
          Na Fase 2 entram a Calculadora de Balcão, Busca de Clientes, Baixa Mista e
          Importador JSON.
        </p>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#0c0c0e] px-4 py-6 text-zinc-100">
      <Suspense
        fallback={
          <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#141417] p-5 text-sm text-zinc-400">
            Carregando balcão...
          </div>
        }
      >
        <BalconyShell />
      </Suspense>
    </main>
  );
}
