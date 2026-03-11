import { describe, it, expect, jest, beforeEach } from "@jest/globals";

jest.mock("@/lib/redis", () => ({
  redis: {
    get: jest.fn(),
  },
}));

import { redis } from "@/lib/redis";
import { assertWorkerOnline } from "@/lib/queue/worker-health";

describe("assertWorkerOnline", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("passes when heartbeat key exists with fresh timestamp", async () => {
    (redis.get as any).mockResolvedValue(JSON.stringify({ ts: new Date().toISOString(), pid: 1234 }));

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
  });

  it("throws a fail-fast error when heartbeat is missing", async () => {
    (redis.get as any).mockResolvedValue(null);

    await expect(assertWorkerOnline()).rejects.toThrow("Arka plan işlem servisi şu an erişilemiyor.");
  });

  it("throws when heartbeat timestamp is stale", async () => {
    const staleTs = new Date(Date.now() - 120_000).toISOString(); // 2 minutes ago
    (redis.get as any).mockResolvedValue(JSON.stringify({ ts: staleTs, pid: 1234 }));

    await expect(assertWorkerOnline()).rejects.toThrow("yanıt vermiyor");
  });

  it("passes when heartbeat is a non-JSON string (legacy format)", async () => {
    (redis.get as any).mockResolvedValue("alive");

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
  });
});
