import { describe, it, expect, jest } from "@jest/globals";
import { DashboardDataCache } from "@/components/dashboard/dashboard-data-cache";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("DashboardDataCache", () => {
  it("dedupes concurrent requests for the same key", async () => {
    const cache = new DashboardDataCache(45000);
    const fetcher = jest.fn(async () => {
      await sleep(20);
      return { value: "ok" };
    });

    const [a, b, c] = await Promise.all([
      cache.get("creditSummary", fetcher),
      cache.get("creditSummary", fetcher),
      cache.get("creditSummary", fetcher),
    ]);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ value: "ok" });
    expect(b).toEqual({ value: "ok" });
    expect(c).toEqual({ value: "ok" });
  });

  it("serves cached value within ttl and refetches after ttl", async () => {
    const cache = new DashboardDataCache(30);
    let seq = 0;
    const fetcher = jest.fn(async () => {
      seq += 1;
      return { seq };
    });

    const first = await cache.get("analyticsSummary", fetcher);
    const second = await cache.get("analyticsSummary", fetcher);
    await sleep(40);
    const third = await cache.get("analyticsSummary", fetcher);

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(1);
    expect(third.seq).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("invalidates selected keys and forces a new fetch", async () => {
    const cache = new DashboardDataCache(45000);
    let seq = 0;
    const fetcher = jest.fn(async () => {
      seq += 1;
      return { seq };
    });

    const first = await cache.get("leads", fetcher);
    cache.invalidate(["leads"]);
    const second = await cache.get("leads", fetcher);

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("handles report history/detail keys with selective invalidation", async () => {
    const cache = new DashboardDataCache(45000);
    let historySeq = 0;
    let detailSeq = 0;

    const fetchHistory = jest.fn(async () => ({ seq: ++historySeq }));
    const fetchDetail = jest.fn(async () => ({ seq: ++detailSeq }));

    await cache.get("searchReportHistory:12:0:istanbul", fetchHistory);
    await cache.get("searchReportDetail:report-1", fetchDetail);
    await cache.get("searchReportHistory:12:0:istanbul", fetchHistory);
    await cache.get("searchReportDetail:report-1", fetchDetail);

    expect(fetchHistory).toHaveBeenCalledTimes(1);
    expect(fetchDetail).toHaveBeenCalledTimes(1);

    cache.invalidate(["searchReportHistory:12:0:istanbul"]);
    await cache.get("searchReportHistory:12:0:istanbul", fetchHistory);
    await cache.get("searchReportDetail:report-1", fetchDetail);

    expect(fetchHistory).toHaveBeenCalledTimes(2);
    expect(fetchDetail).toHaveBeenCalledTimes(1);
  });
});
