'use client';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="pt-BR">
      <body className="flex min-h-dvh items-center justify-center bg-[#f1f0ed] px-4 text-[#25211e]">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#e4e2dd] bg-[#fafaf9] p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold">Erro inesperado</h2>
          <p className="text-xs text-[#5c5754]">
            Recarregue a tela para retomar o atendimento no balcão.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[48px] w-full rounded-xl bg-[#a52a24] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Recarregar
          </button>
        </div>
      </body>
    </html>
  );
}
