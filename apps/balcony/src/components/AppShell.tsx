'use client';

import { Calculator, FileJson, LogOut, ReceiptText, Store, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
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
  const mainRef = useRef<HTMLElement>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  // Compensa a altura do teclado virtual (quando interactiveWidget=overlays-content)
  // mantendo a bottom-nav fixa e rolando o campo focado para a área visível.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    let scrollTimerId: number | undefined;
    let focusOutTimerId: number | undefined;

    const rolarCampoVisivel = (alvo: EventTarget | null) => {
      if (
        !(alvo instanceof HTMLInputElement || alvo instanceof HTMLTextAreaElement) ||
        alvo.type === 'checkbox' ||
        alvo.type === 'radio'
      ) {
        return;
      }
      window.clearTimeout(scrollTimerId);
      scrollTimerId = window.setTimeout(() => {
        alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
    };

    const atualizarAlturaTeclado = () => {
      if (!vv) return;
      const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKeyboardOffset(diff > 100 ? diff : 0);
      if (diff > 100 && mainRef.current?.contains(document.activeElement)) {
        rolarCampoVisivel(document.activeElement);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      if (mainRef.current?.contains(e.target as Node)) {
        rolarCampoVisivel(e.target);
      }
    };

    const onFocusOut = () => {
      window.clearTimeout(focusOutTimerId);
      focusOutTimerId = window.setTimeout(() => {
        if (!mainRef.current?.contains(document.activeElement)) {
          setKeyboardOffset(0);
        }
      }, 120);
    };

    vv?.addEventListener('resize', atualizarAlturaTeclado);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      window.clearTimeout(scrollTimerId);
      window.clearTimeout(focusOutTimerId);
      vv?.removeEventListener('resize', atualizarAlturaTeclado);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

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
                  prefetch
                  className={`flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition active:scale-95 ${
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

      <main
        ref={mainRef}
        onKeyDownCapture={(e) => {
          if (
            e.key === 'Enter' &&
            e.target instanceof HTMLInputElement &&
            !e.target.form &&
            e.target.type !== 'checkbox' &&
            e.target.type !== 'radio' &&
            e.target.type !== 'submit'
          ) {
            e.preventDefault();
            e.target.blur();
          }
        }}
        style={
          keyboardOffset > 0
            ? { paddingBottom: `${keyboardOffset + 24}px` }
            : undefined
        }
        className="mx-auto flex w-full max-w-md flex-1 flex-col px-3.5 pb-[calc(64px+env(safe-area-inset-bottom))] pt-3 md:max-w-4xl md:px-4 md:pb-8 md:pt-5"
      >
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
                prefetch
                className={`flex h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-medium transition active:scale-95 ${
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
