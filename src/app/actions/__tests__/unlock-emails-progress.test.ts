import { beforeEach, describe, expect, it, jest } from "@jest/globals";

jest.mock("@/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: jest.fn(async () => ({ ip: "127.0.0.1", userAgent: "jest" })),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

jest.mock("@/lib/queue/enrichment-queue", () => ({
  addEnrichmentJob: jest.fn(async () => "enrich:job"),
}));

jest.mock("@/lib/queue/enrichment-progress", () => ({
  initEnrichmentProgress: jest.fn(async () => undefined),
  setEnrichmentFailed: jest.fn(async () => undefined),
}));

jest.mock("@/lib/queue/worker-health", () => ({
  assertWorkerOnline: jest.fn(async () => undefined),
}));

jest.mock("@/lib/redis", () => ({
  redis: {
    set: jest.fn(async () => "OK"),
  },
}));

jest.mock("@/lib/prisma", () => {
  const tx = {
    user: {
      findUnique: jest.fn(),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    creditTransaction: { create: jest.fn(async () => null) },
    lead: {
      findMany: jest.fn(),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    place: { updateMany: jest.fn(async () => ({ count: 0 })) },
    $executeRaw: jest.fn(async () => undefined),
  };

  const prisma = {
    ...tx,
    $transaction: jest.fn(async (cb: any) => cb(tx)),
  };

  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { addEnrichmentJob } from "@/lib/queue/enrichment-queue";
import { initEnrichmentProgress } from "@/lib/queue/enrichment-progress";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { unlockEmails } from "../unlock-emails";

describe("unlockEmails progress integration", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValue({ credits: 100, subscriptionTier: "PRO" });
  });

  it("IT-UNLOCK-005 Zaten unlocked / completed email=var -> Free fallback", async () => {
    (prisma.lead.findMany as any).mockResolvedValue([
      {
        id: "lead-1",
        emailUnlocked: false,
        place: {
          id: "place-1",
          googleId: "gid-1",
          name: "Cafe",
          address: "Address",
          website: "https://example.com",
          emails: ["hello@example.com"],
          scrapeStatus: "COMPLETED",
        },
      },
    ]);

    const res = await unlockEmails(["gid-1"]);

    expect(res.ok).toBe(true);
    expect(res.unlocked).toBe(1);
    // Smart credit: already-crawled place with emails = free unlock, no crawl cost
    expect(res.cost).toBe(0);
    expect(res.skippedFree).toBe(1);
    expect(res.enqueued).toBe(0);
    expect(typeof res.jobId).toBe("string");

    expect(initEnrichmentProgress).toHaveBeenCalledWith(
      res.jobId,
      "user-1",
      0,
      1,
      0,
      { targetPlaceIds: [] }
    );
    expect(assertWorkerOnline).toHaveBeenCalled();
    expect(redis.set).toHaveBeenCalledWith(`job:${res.jobId}:status`, "completed", "EX", 3600);
    expect(addEnrichmentJob).not.toHaveBeenCalled();
  });

  it("IT-UNLOCK-001 Mixed free/paid unlock transaction atomicity", async () => {
    (prisma.lead.findMany as any).mockResolvedValue([
      {
        id: "lead-1",
        emailUnlocked: false,
        place: {
          id: "place-1", googleId: "gid-1", name: "Place A",
          address: "Addr", website: "https://a.com",
          emails: ["a@a.com"], scrapeStatus: "COMPLETED",
        },
      },
      {
        id: "lead-2",
        emailUnlocked: false,
        place: {
          id: "place-2", googleId: "gid-2", name: "Place B",
          address: "Addr", website: "https://b.com",
          emails: [], scrapeStatus: "PENDING",
        },
      },
      {
        id: "lead-3",
        emailUnlocked: false,
        place: {
          id: "place-3", googleId: "gid-3", name: "Place C",
          address: "Addr", website: null,
          emails: [], scrapeStatus: "PENDING",
        },
      },
    ]);

    const res = await unlockEmails(["gid-1", "gid-2", "gid-3"]);

    expect(res.ok).toBe(true);
    expect(res.unlocked).toBe(3);
    // Place A: COMPLETED + hasEmails = free.
    // Place B: paid crawl.
    // Place C: no website = free unlock, but still enqueued for maps-details fallback.
    expect(res.cost).toBe(3);
    expect(res.skippedFree).toBe(2);
    expect(res.enqueued).toBe(2);
    expect(addEnrichmentJob).toHaveBeenCalledTimes(2);
  });

  it("IT-UNLOCK-002 Yetersiz kredi durumunda no-mutation", async () => {
    (auth as any).mockResolvedValueOnce({ user: { id: "user-1" } });
    (prisma.user.findUnique as any).mockResolvedValueOnce({
      id: "user-1",
      credits: 1, // Insufficient for 1 unlock (costs 3 in PRO/BUSINESS)
      subscriptionTier: "PRO",
    });

    (prisma.lead.findMany as any).mockResolvedValue([
      {
        id: "lead-1",
        emailUnlocked: false,
        place: {
          id: "place-1", googleId: "gid-1", name: "Place A",
          address: "Addr", website: "https://a.com",
          emails: [], scrapeStatus: "PENDING",
        },
      }
    ]);

    const res = await unlockEmails(["gid-1"]);

    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Yetersiz/i);

    // Check that mutations were skipped
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
    expect(prisma.lead.updateMany).not.toHaveBeenCalled();
    expect(addEnrichmentJob).not.toHaveBeenCalled();
  });

  it("IT-UNLOCK-004 Stale queued record free retry doğruluğu (completed no-email case)", async () => {
    (prisma.lead.findMany as any).mockResolvedValue([
      {
        id: "lead-1",
        emailUnlocked: false,
        place: {
          id: "place-1",
          googleId: "gid-1",
          name: "Retry Place",
          address: "Address",
          website: "https://retry.example.com",
          emails: [],
          scrapeStatus: "COMPLETED",
        },
      },
    ]);

    const res = await unlockEmails(["gid-1"]);

    expect(res.ok).toBe(true);
    expect(res.cost).toBe(0);
    expect(res.skippedFree).toBe(1);
    expect(res.enqueued).toBe(1);
    expect(addEnrichmentJob).toHaveBeenCalledTimes(1);
  });

  it("IT-UNLOCK-004 Stale queued record free retry doğruluğu (queued stale case)", async () => {
    const staleDate = new Date(Date.now() - 20 * 60 * 1000);
    (prisma.lead.findMany as any).mockResolvedValue([
      {
        id: "lead-1",
        emailUnlocked: false,
        place: {
          id: "place-1",
          googleId: "gid-stale",
          name: "Stale Queue Place",
          address: "Address",
          website: "https://stale.example.com",
          emails: [],
          scrapeStatus: "QUEUED",
          scrapeLastAttemptAt: staleDate,
          updatedAt: staleDate,
        },
      },
    ]);

    const res = await unlockEmails(["gid-stale"]);

    expect(res.ok).toBe(true);
    expect(res.cost).toBe(0);
    expect(res.skippedFree).toBe(1);
    expect(res.enqueued).toBe(1);
    expect(addEnrichmentJob).toHaveBeenCalledTimes(1);
  });

  it("IT-UNLOCK-006 No enrichment targets (empty list or all already unlocked)", async () => {
    (prisma.lead.findMany as any).mockResolvedValue([]);

    const res = await unlockEmails(["gid-not-found"]);

    expect(res.ok).toBe(true);
    expect(res.unlocked).toBe(0);
    expect(res.cost).toBe(0);
    expect(res.enqueued).toBe(0);
    expect(addEnrichmentJob).not.toHaveBeenCalled();
    // No charge transaction should have occurred
    expect(prisma.creditTransaction.create).not.toHaveBeenCalled();
  });
});
