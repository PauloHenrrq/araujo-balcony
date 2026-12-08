'use client';

import { Calculator, FileJson, LogOut, Store, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { logoutAction } from '@/app/login/actions';

interface AppShellProps {
  operadorNome: string;
  children: ReactNode;
}

const NAV_ITEMS = [
  { href: '/', label: 'Balcão', icon: Calculator },
  { href: '/clientes', label: 'Clientes', icon: Users },
  { href: '/importar', label: 'Importar', icon: FileJson },
];

export function AppShell({ operadorNome, children }: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[var(--background)] pb-24 text-[var(--foreground)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-semibold leading-tight text-white">
                Balcony
              </h1>
              <p className="text-xs text-[var(--foreground-muted)]">
                Turno: {operadorNome}
              </p>
            </div>
          </div>

          <form action={logoutAction}>
            <button
              type="submit"
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-xs font-medium text-zinc-300 transition hover:border-[var(--accent)]/40 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
              Sair
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-md px-4 pt-4">{children}</main>

      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--surface)]/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 gap-1 px-2 py-2">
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
                className={`flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl text-xs font-medium transition ${
                  ativo
                    ? 'bg-[var(--accent)]/15 text-[var(--accent-light)]'
                    : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-card)] hover:text-white'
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
