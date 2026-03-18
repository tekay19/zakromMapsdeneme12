import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/queue/export-queue", () => ({
  addExportJob: jest.fn().mockResolvedValue("export-job-1"),
}));
jest.mock("@/lib/queue/worker-health", () => ({
  assertWorkerOnline: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: jest.fn(async () => ({ ip: "127.0.0.1", userAgent: "jest" })),
}));

jest.mock("@/lib/prisma", () => {
  const tx = {
    user: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    lead: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
    creditTransaction: {
      create: jest.fn(),
    },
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
import { addExportJob } from "@/lib/queue/export-queue";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { startExport } from "../start-export";

describe("Export Is Free But Email Unlock Is Charged", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "u1" } });
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (assertWorkerOnline as any).mockResolvedValue(undefined);
  });

  it("should charge export rows plus unlockCost when includeEmails=true", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      id: "u1",
      subscriptionTier: "PRO",
      credits: 100,
    });
    // 2 rows export => 2 credits, 2 locked leads => 2 * 15 = 30 credits
    (prisma.lead.findMany as any).mockResolvedValue([{ id: "l1" }, { id: "l2" }]);

    const res = await startExport({ placeIds: ["g1", "g2"], format: "csv", includeEmails: true });
    expect(res.jobId).toBe("export-job-1");
    expect(addExportJob).toHaveBeenCalled();

    const tx = (prisma.creditTransaction.create as any).mock.calls[0][0].data;
    expect(tx.amount).toBe(-32);
    expect(tx.type).toBe("EXPORT");
    expect(tx.metadata.unlockCost).toBe(30);
    expect(tx.metadata.exportCost).toBe(2);
  });

  it("should fail fast when worker is offline", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      id: "u1",
      subscriptionTier: "PRO",
      credits: 100,
    });
    (prisma.lead.findMany as any).mockResolvedValue([]);
    (assertWorkerOnline as any).mockRejectedValue(new Error("Arka plan işlem servisi şu an erişilemiyor."));

    await expect(startExport({ placeIds: ["g1"], format: "csv", includeEmails: false })).rejects.toThrow(
      "Arka plan işlem servisi şu an erişilemiyor."
    );
    expect(addExportJob).not.toHaveBeenCalled();
  });
});
