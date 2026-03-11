export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-10 w-64 rounded-xl bg-white dark:bg-white/10" />
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="h-40 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <div className="h-40 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <div className="h-40 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
      </div>
      <div className="h-[420px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
      <div className="h-[300px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
    </div>
  );
}
