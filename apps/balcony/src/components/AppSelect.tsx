'use client';

import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface AppSelectOption<T extends string> {
  value: T;
  label: string;
}

interface AppSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<AppSelectOption<T>>;
  ariaLabel: string;
  icon?: ReactNode;
  prefix?: string;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  className?: string;
}

export function AppSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  icon,
  prefix,
  align = 'left',
  size = 'md',
  className = '',
}: AppSelectProps<T>) {
  const [aberto, setAberto] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selecionada = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!aberto) return;

    function handlePointerDown(e: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setAberto(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAberto(false);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [aberto]);

  const tamanhoClasses =
    size === 'sm'
      ? 'min-h-[38px] px-3 py-1.5 text-xs'
      : 'min-h-[44px] px-3.5 py-2 text-sm';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={ariaLabel}
        onClick={() => setAberto((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-[var(--surface)] font-semibold text-[var(--ink)] transition active:scale-[0.99] ${tamanhoClasses} ${
          aberto
            ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]/25'
            : 'border-[var(--line)] hover:border-[var(--ink)]/40'
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {icon && <span className="shrink-0 text-[var(--muted)]">{icon}</span>}
          <span className="truncate">
            {prefix ? (
              <>
                <span className="font-medium text-[var(--muted)]">{prefix}</span>
                {selecionada?.label}
              </>
            ) : (
              selecionada?.label
            )}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
            aberto ? 'rotate-180 text-[var(--accent)]' : ''
          }`}
        />
      </button>

      {aberto && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute top-[calc(100%+6px)] z-40 min-w-[180px] max-h-64 overflow-y-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1.5 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0 right-0'
          }`}
        >
          {options.map((opt) => {
            const ativo = opt.value === value;
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={ativo}
                  onClick={() => {
                    onChange(opt.value);
                    setAberto(false);
                  }}
                  className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition sm:text-sm ${
                    ativo
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink)] hover:bg-[var(--card)]'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {ativo && <Check className="h-4 w-4 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
