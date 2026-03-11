import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({
  auth: jest.fn(),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    searchReport: {
      count: jest.fn(),
      findMany: jest.fn(),
    },
  };
  (prisma as any).$transaction = jest.fn(async (cb: any) => cb({
    ...prisma,
    $executeRaw: jest.fn(async () => undefined),
  }));
  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getSearchReportHistory } from "../get-search-report-history";

describe("getSearchReportHistory fallback", () => {
  const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue({ subscriptionTier: "FREE" });
  });

  it("returns empty-safe response when SearchReport table is missing", async () => {
    (prisma.searchReport.count as any).mockRejectedValue({
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    });
    (prisma.searchReport.findMany as any).mockResolvedValue([]);

    const result = await getSearchReportHistory({ limit: 20, offset: 0, query: "istanbul" });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(result.hasMore).toBe(false);
    expect(result.nextOffset).toBeNull();
    expect(result.schemaReady).toBe(false);
    expect(result.schemaWarning).toContain("migration");
    expect(warnSpy).toHaveBeenCalled();
  });

  it("maps report rows and extracts opportunity score when schema is ready", async () => {
    (prisma.searchReport.count as any).mockResolvedValue(1);
    (prisma.searchReport.findMany as any).mockResolvedValue([
      {
        id: "report-1",
        searchHistoryId: "history-1",
        status: "READY",
        reportVersion: 1,
        createdAt: new Date("2026-02-11T10:00:00.000Z"),
        errorReason: null,
        snapshot: {
          strategy: {
            opportunityScore: { score: 74 },
          },
        },
        searchHistory: {
          city: "Istanbul",
          keyword: "kafe",
        },
      },
    ]);

    const result = await getSearchReportHistory({ limit: 20, offset: 0 });

    expect(result.schemaReady).toBe(true);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].opportunityScore).toBe(74);
    expect(result.total).toBe(1);
  });
});
