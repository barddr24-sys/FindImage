export default function FolderLoading() {
  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] text-slate-100">
      <div className="border-b border-white/8 bg-[#0b0d13]/95 px-3.5 py-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 sm:w-24 animate-pulse rounded-xl bg-white/8" />
            <div className="space-y-1.5">
              <div className="h-4 w-44 animate-pulse rounded bg-white/12" />
              <div className="h-3 w-28 animate-pulse rounded bg-white/6" />
            </div>
          </div>
          <div className="hidden sm:flex gap-2">
            <div className="h-9 w-28 animate-pulse rounded-xl bg-white/8" />
            <div className="h-9 w-28 animate-pulse rounded-xl bg-white/8" />
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 lg:px-8 space-y-4">
        <div className="h-14 animate-pulse rounded-2xl border border-white/8 bg-white/[0.03]" />
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-white/8 bg-[#151822] p-2.5 sm:p-3 space-y-2.5"
            >
              <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-white/[0.06]" />
              <div className="mx-auto h-3.5 w-3/4 animate-pulse rounded bg-white/10" />
              <div className="mx-auto h-2.5 w-1/2 animate-pulse rounded bg-white/5" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

