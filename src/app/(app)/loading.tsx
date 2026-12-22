export default function AppLoading() {
  return (
    <div className="space-y-0 md:space-y-6" aria-busy="true" aria-label="Memuat halaman">
      {/* Hero Skeleton */}
      <section className="rounded-b-sheet bg-hero px-4 pt-[calc(env(safe-area-inset-top)+1.25rem)] pb-12 text-white md:rounded-sheet md:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="size-10 animate-pulse rounded-full bg-white/20" />
            <div className="space-y-1.5">
              <div className="h-3 w-20 animate-pulse rounded-full bg-white/20" />
              <div className="h-4 w-32 animate-pulse rounded-full bg-white/25" />
            </div>
          </div>
          <div className="flex gap-2">
            <div className="size-10 animate-pulse rounded-full bg-white/20" />
            <div className="size-10 animate-pulse rounded-full bg-white/20" />
          </div>
        </div>

        <div className="mt-6 space-y-3">
          <div className="h-7 w-36 animate-pulse rounded-full bg-white/20" />
          <div className="h-12 w-56 animate-pulse rounded-tile bg-white/25" />
          <div className="h-40 w-full animate-pulse rounded-tile bg-white/15" />
        </div>
      </section>

      {/* Sheet Skeleton */}
      <section className="relative -mt-6 space-y-4 rounded-t-sheet bg-surface px-4 pt-6 pb-28 shadow-sheet md:mt-0 md:rounded-card md:p-6 md:shadow-card dark:md:border dark:md:border-line dark:md:shadow-none">
        <div className="h-6 w-40 animate-pulse rounded-full bg-surface-2" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-tile bg-surface-2" />
          ))}
        </div>
        <div className="space-y-2.5 pt-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-tile bg-surface-2" />
          ))}
        </div>
      </section>
    </div>
  );
}
