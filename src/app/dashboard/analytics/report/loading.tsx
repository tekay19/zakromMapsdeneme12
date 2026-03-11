export default function AnalyticsReportLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-10 w-72 rounded-xl bg-white dark:bg-white/10" />
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <aside className="xl:col-span-4 h-[70vh] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        <section className="xl:col-span-8 space-y-4">
          <div className="h-40 rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
          <div className="h-[460px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
          <div className="h-[320px] rounded-2xl bg-white dark:bg-white/10 border border-border/40 dark:border-border/10" />
        </section>
      </div>
    </div>
  );
}
