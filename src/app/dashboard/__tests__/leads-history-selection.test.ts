import { describe, expect, it } from "@jest/globals";
import {
  resolveAutoSelectedHistoryId,
  resolveHistoryResultsBodyState,
  resolveHistoryResultsEmptyMessage,
} from "@/app/dashboard/leads/history-view-state";

describe("leads history selection state", () => {
  it("auto-selects first history item when no selection exists", () => {
    const selected = resolveAutoSelectedHistoryId({
      historyLoading: false,
      selectedHistoryId: null,
      filteredHistory: [{ id: "h1" }, { id: "h2" }],
    });
    expect(selected).toBe("h1");
  });

  it("returns 'Select a search.' when nothing is selected", () => {
    const state = resolveHistoryResultsBodyState({
      loading: false,
      error: null,
      selectedHistoryId: null,
      resultCount: 0,
    });
    expect(state).toBe("no_selection");
    expect(resolveHistoryResultsEmptyMessage(state)).toBe("Select a search.");
  });

  it("returns 'No results were found for this search.' when selected search has no results", () => {
    const state = resolveHistoryResultsBodyState({
      loading: false,
      error: null,
      selectedHistoryId: "h1",
      resultCount: 0,
    });
    expect(state).toBe("empty");
    expect(resolveHistoryResultsEmptyMessage(state)).toBe("No results were found for this search.");
  });
});
