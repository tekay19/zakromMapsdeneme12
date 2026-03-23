export type HistoryLikeItem = { id?: string | null };

export function resolveAutoSelectedHistoryId(args: {
  historyLoading: boolean;
  selectedHistoryId: string | null;
  filteredHistory: HistoryLikeItem[];
}) {
  if (args.historyLoading) return null;
  if (args.selectedHistoryId) return null;
  const first = (args.filteredHistory || []).find((item) => typeof item?.id === "string" && item.id.trim());
  return first?.id || null;
}

export type HistoryResultsBodyState = "loading" | "error" | "no_selection" | "empty" | "has_results";

export function resolveHistoryResultsBodyState(args: {
  loading: boolean;
  error: string | null;
  selectedHistoryId: string | null;
  resultCount: number;
}): HistoryResultsBodyState {
  if (args.loading) return "loading";
  if (args.error) return "error";
  if (args.resultCount > 0) return "has_results";
  if (!args.selectedHistoryId) return "no_selection";
  return "empty";
}

export function resolveHistoryResultsEmptyMessage(state: HistoryResultsBodyState) {
  if (state === "no_selection") return "Select a search.";
  if (state === "empty") return "No results were found for this search.";
  return null;
}

export function resolveHistoryResultsCountLabel(args: {
  loading: boolean;
  selectedHistoryId: string | null;
  resultCount: number;
}) {
  if (args.loading) return "loading";
  if (!args.selectedHistoryId) return "—";
  return `${Math.max(0, args.resultCount)} results`;
}


