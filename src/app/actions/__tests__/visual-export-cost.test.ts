import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/queue/visual-export-queue", () => ({
  addVisualExportJob: jest.fn().mockResolvedValue("visual-job-1"),
}));
jest.mock("@/lib/queue/worker-health", () => ({
  assertWorkerOnline: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@/lib/prisma", () => {
  const prisma = {
    $executeRaw: jest.fn(async () => undefined),
    user: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    creditTransaction: {
      count: jest.fn(),
      create: jest.fn(),
    },
  };
  (prisma as any).$transaction = jest.fn((cb: any) => cb(prisma));
  return { prisma };
});

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { addVisualExportJob } from "@/lib/queue/visual-export-queue";
import { assertWorkerOnline } from "@/lib/queue/worker-health";
import { startVisualExport } from "../start-visual-export";

describe("Visual Export Credit Cost", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (auth as any).mockResolvedValue({ user: { id: "u1" } });
    (prisma.creditTransaction.count as any).mockResolvedValue(0);
    (prisma.user.updateMany as any).mockResolvedValue({ count: 1 });
    (assertWorkerOnline as any).mockResolvedValue(undefined);
  });

  it("should charge the standard export cost for PNG export and enqueue job", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      subscriptionTier: "PRO",
      credits: 30,
    });

    const res = await startVisualExport({ placeIds: ["g1", "g2"], format: "png" });
    expect(res.jobId).toBe("visual-job-1");
    expect(addVisualExportJob).toHaveBeenCalled();

    const txCalls = (prisma.creditTransaction.create as any).mock.calls;
    expect(txCalls.length).toBe(1);
    expect(txCalls[0][0].data.amount).toBe(-10);
    expect(txCalls[0][0].data.type).toBe("VISUAL_EXPORT");
  });

  it("should fail when credits are insufficient", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      subscriptionTier: "PRO",
      credits: 0,
    });

    await expect(startVisualExport({ placeIds: ["g1"], format: "png" })).rejects.toThrow(
      /Yetersiz bakiye/
    );
  });

  it("should fail fast when worker is offline", async () => {
    (prisma.user.findUnique as any).mockResolvedValue({
      subscriptionTier: "PRO",
      credits: 30,
    });
    (assertWorkerOnline as any).mockRejectedValue(new Error("Arka plan işlem servisi şu an erişilemiyor."));

    await expect(startVisualExport({ placeIds: ["g1"], format: "png" })).rejects.toThrow(
      "Arka plan işlem servisi şu an erişilemiyor."
    );
    expect(addVisualExportJob).not.toHaveBeenCalled();
  });
});
