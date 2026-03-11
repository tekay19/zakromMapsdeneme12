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
  assertWorkerOnline: jest.fn(),
}));

jest.mock("@/lib/redis", () => ({
  redis: {
    set: jest.fn(async () => "OK"),
  },
}));

jest.mock("@/lib/prisma", () => {
  const tx = {
    user: { updateMany: jest.fn(async () => ({ count: 1 })) },
    creditTransaction: { create: jest.fn(async () => null) },
    lead: { updateMany: jest.fn(async () => ({ count: 1 })) },
  };

  const prisma = {
    user: { findUnique: jest.fn() },
    lead: { findMany: jest.fn() },
    place: { updateMany: jest.fn(async () => ({ count: 0 })) },
    $transaction: jest.fn(async (cb: any) => cb(tx)),
  };

  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { addEnrichmentJob } from "@/lib/queue/enrichment-queue";
import { unlockEmails } from "../unlock-emails";

describe("unlockEmails worker health guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "user-1" } });
    (assertWorkerOnline as any).mockRejectedValue(new Error("Arka plan işlem servisi şu an erişilemiyor."));
  });

  it("IT-UNLOCK-003 Worker offline check failing before charge", async () => {
    const res = await unlockEmails(["gid-1"]);

    expect(res.ok).toBe(false);
    expect(res.error).toContain("Arka plan işlem servisi şu an erişilemiyor");

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(addEnrichmentJob).not.toHaveBeenCalled();
  });
});
