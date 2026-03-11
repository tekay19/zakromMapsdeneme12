export default function AnalyticsLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-10 w-56 rounded-xl bg-white dark:bg-white/10" />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="h-28 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <div className="h-28 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <div className="h-28 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <div className="h-28 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
      </div>
      <div className="h-[220px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
      <div className="h-[420px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
    </div>
  );
}
