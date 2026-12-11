export default function Loading() {
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Header skeleton compatível com AppShell */}
      <header className="sticky top-0 z-20 border-b border-[var(--line-soft)] bg-[var(--surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 animate-pulse rounded-xl bg-[var(--card)]" />
            <div className="space-y-1.5">
              <div className="h-4 w-16 animate-pulse rounded bg-[var(--card)]" />
              <div className="h-3 w-24 animate-pulse rounded bg-[var(--card)]" />
            </div>
          </div>
          <div className="h-9 w-16 animate-pulse rounded-xl bg-[var(--card)]" />
        </div>
      </header>

      {/* Conteúdo skeleton */}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-3.5 pb-[calc(64px+env(safe-area-inset-bottom))] pt-3 md:max-w-4xl md:px-4 md:pb-8 md:pt-5">
        <div className="h-24 w-full animate-pulse rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)]" />
        <div className="h-12 w-full animate-pulse rounded-xl border border-[var(--line-soft)] bg-[var(--surface)]" />
        <div className="space-y-2.5 pt-1">
          <div className="h-16 w-full animate-pulse rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)]" />
          <div className="h-16 w-full animate-pulse rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)]" />
          <div className="h-16 w-full animate-pulse rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)]" />
        </div>
      </main>

      {/* Placeholder da Bottom Nav mobile */}
      <div className="fixed inset-x-0 bottom-0 z-30 h-[63px] border-t border-[var(--line-soft)] bg-[var(--surface)]/95 pb-[calc(6px+env(safe-area-inset-bottom))] pt-1.5 backdrop-blur md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4 gap-2 px-4 pt-1">
          <div className="mx-auto h-10 w-12 animate-pulse rounded-xl bg-[var(--card)]" />
          <div className="mx-auto h-10 w-12 animate-pulse rounded-xl bg-[var(--card)]" />
          <div className="mx-auto h-10 w-12 animate-pulse rounded-xl bg-[var(--card)]" />
          <div className="mx-auto h-10 w-12 animate-pulse rounded-xl bg-[var(--card)]" />
        </div>
      </div>
    </div>
  );
}
