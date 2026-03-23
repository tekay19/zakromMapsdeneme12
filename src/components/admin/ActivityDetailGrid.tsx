import {
  type AdminDetailItem,
  hasAdminRawData,
  stringifyAdminRawData,
} from "@/lib/admin/activity-details";

type Props = {
  items: AdminDetailItem[];
  rawData?: unknown;
  rawLabel?: string;
};

export function ActivityDetailGrid({ items, rawData, rawLabel = "Ham veri" }: Props) {
  const rawJson = stringifyAdminRawData(rawData);

  if (items.length === 0 && !rawJson) {
    return null;
  }

  return (
    <div className="space-y-3">
      {items.length > 0 ? (
        <div className="grid gap-2 md:grid-cols-2">
          {items.map((item) => (
            <div
              key={`${item.label}:${item.value}`}
              className="rounded-xl border border-border/20 bg-white/70 p-3 dark:border-border/10 dark:bg-white/[0.04]"
            >
              <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-foreground/45">
                {item.label}
              </div>
              <div
                className={`mt-1 text-sm font-semibold ${
                  item.tone === "positive"
                    ? "text-green-500"
                    : item.tone === "negative"
                      ? "text-red-500"
                      : "text-foreground/80"
                }`}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {hasAdminRawData(rawData) && rawJson ? (
        <div className="rounded-xl border border-border/20 bg-foreground/[0.03] p-3 dark:border-border/10">
          <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-foreground/45">
            {rawLabel}
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap text-[11px] text-foreground/60">
            {rawJson}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
