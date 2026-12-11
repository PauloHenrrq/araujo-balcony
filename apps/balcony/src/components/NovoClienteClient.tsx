'use client';

import { ArrowLeft, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { criarClienteAction } from '@/app/actions';

export function NovoClienteClient() {
  const router = useRouter();
  const [apelido, setApelido] = useState('');
  const [nomeReal, setNomeReal] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [semWhatsapp, setSemWhatsapp] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCriarCliente(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);

    startTransition(async () => {
      try {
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

        router.push('/clientes');
      } catch {
        setErro('Falha de conexão ao cadastrar cliente.');
      }
    });
  }

  return (
    <div className="flex flex-1 flex-col gap-3 pb-[10px] md:pb-0">
      <div>
        <Link
          href="/clientes"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[var(--muted)] transition hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar
        </Link>
      </div>

      <form
        onSubmit={handleCriarCliente}
        className="flex flex-1 flex-col justify-between gap-5 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] p-4 shadow-sm sm:p-5"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold leading-tight text-[var(--ink)]">
                Novo Cliente
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Preencha o apelido do balcão e os dados de contato.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="apelido"
                className="mb-1 block text-xs font-medium text-[var(--muted)]"
              >
                Apelido no balcão{' '}
                <span className="font-bold text-[var(--accent)]">*</span>
              </label>
              <input
                id="apelido"
                type="text"
                enterKeyHint="done"
                autoFocus
                required
                minLength={2}
                maxLength={80}
                value={apelido}
                onChange={(e) => setApelido(e.target.value)}
                placeholder="Ex.: Fabiana Social, Seu Zé"
                className="min-h-[48px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="nome-real"
                className="mb-1 block text-xs font-medium text-[var(--muted)]"
              >
                Nome completo (opcional)
              </label>
              <input
                id="nome-real"
                type="text"
                enterKeyHint="done"
                maxLength={120}
                value={nomeReal}
                onChange={(e) => setNomeReal(e.target.value)}
                placeholder="Nome completo do cliente"
                className="min-h-[48px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none"
              />
            </div>

            {!semWhatsapp && (
              <div>
                <label
                  htmlFor="whatsapp"
                  className="mb-1 block text-xs font-medium text-[var(--muted)]"
                >
                  WhatsApp com DDD (opcional)
                </label>
                <input
                  id="whatsapp"
                  type="tel"
                  inputMode="tel"
                  enterKeyHint="done"
                  maxLength={25}
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="min-h-[48px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none"
                />
              </div>
            )}

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--line-soft)] bg-[var(--bg)] px-3 py-2 text-xs font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={semWhatsapp}
                onChange={(e) => setSemWhatsapp(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Cliente sem WhatsApp</span>
            </label>

            <div>
              <label
                htmlFor="obs"
                className="mb-1 block text-xs font-medium text-[var(--muted)]"
              >
                Observação (opcional)
              </label>
              <input
                id="obs"
                type="text"
                enterKeyHint="done"
                maxLength={280}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Referência ou combinado"
                className="min-h-[48px] w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--control)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {erro && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--accent-deep)]"
            >
              {erro}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="flex min-h-[50px] w-full items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-deep)] active:scale-95 disabled:opacity-50"
          >
            {isPending ? 'Salvando...' : 'Salvar Cliente'}
          </button>
        </div>
      </form>
    </div>
  );
}
