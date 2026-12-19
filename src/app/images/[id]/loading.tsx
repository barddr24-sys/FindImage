export default function ImageLoading() {
  return (
    <div className="min-h-[100dvh] bg-[#0b0d13] text-slate-100">
      <div className="border-b border-white/8 px-4 py-3.5 sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="h-10 w-28 animate-pulse rounded-xl bg-white/8" />
          <div className="h-10 w-36 animate-pulse rounded-xl bg-emerald-500/20" />
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_24rem]">
          <div className="h-[58dvh] animate-pulse rounded-3xl border border-white/8 bg-white/[0.04]" />
          <div className="h-80 animate-pulse rounded-3xl border border-white/8 bg-white/[0.04]" />
        </div>
      </main>
    </div>
  );
}

