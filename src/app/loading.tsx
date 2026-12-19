export default function HomeLoading() {
  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] text-slate-100">
      <div className="border-b border-white/8 bg-[#0b0d13]/95 px-4 py-3.5 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-2xl bg-amber-400/20" />
            <div className="space-y-1.5">
              <div className="h-4 w-24 animate-pulse rounded bg-white/10" />
              <div className="h-3 w-36 animate-pulse rounded bg-white/5" />
            </div>
          </div>
          <div className="h-10 w-32 animate-pulse rounded-2xl bg-white/10" />
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-3.5 py-5 sm:px-6 lg:px-8 space-y-5">
        <div className="h-16 animate-pulse rounded-3xl border border-white/8 bg-white/[0.03]" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="flex flex-col items-center rounded-2xl border border-white/8 bg-[#161922] p-4"
            >
              <div className="mb-3 aspect-[5/4] w-full max-w-[10rem] animate-pulse rounded-2xl bg-amber-400/15" />
              <div className="h-3.5 w-24 animate-pulse rounded bg-white/10" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

