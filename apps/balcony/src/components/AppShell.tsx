'use client';

import { Calculator, FileJson, LogOut, ReceiptText, Store, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode } from 'react';
import { logoutAction } from '@/app/login/actions';

interface AppShellProps {
  operadorNome: string;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Balcão', icon: Calculator },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/extrato', label: 'Extrato', icon: ReceiptText },
  { href: '/importar', label: 'Importar', icon: FileJson },
];

export function AppShell({ operadorNome, children }: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="sticky top-0 z-20 border-b border-[var(--line-soft)] bg-[var(--surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-bold leading-tight text-[var(--ink)]">
                Balcão
              </h1>
              <p className="text-xs text-[var(--muted)]">
                Turno: {operadorNome}
              </p>
            </div>
          </div>

          {/* Navegação no topo para Notebook / Desktop */}
          <nav
            aria-label="Navegação superior"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const ativo =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                    ativo
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--muted)] hover:bg-[var(--card)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <form action={logoutAction}>
            <button
              type="submit"
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--card)]"
            >
              <LogOut className="h-4 w-4 text-[var(--muted)]" />
              Sair
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-3.5 pb-[calc(64px+env(safe-area-inset-bottom))] pt-3 md:max-w-4xl md:px-4 md:pb-8 md:pt-5">
        {children}
      </main>

      {/* Bottom Nav fixa para mobile (sempre visível) */}
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line-soft)] bg-[var(--surface)]/95 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1 px-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const ativo =
              item.href === '/'
                ? pathname === '/'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition ${
                  ativo
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--muted)] hover:bg-[var(--card)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
