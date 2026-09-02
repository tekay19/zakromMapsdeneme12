import { beforeEach, describe, expect, it, jest } from "@jest/globals";

type Command = ["set" | "hset" | "hincrby" | "expire", any[]];

const kv = new Map<string, string>();
const hashes = new Map<string, Record<string, string>>();

function getHash(key: string) {
  const current = hashes.get(key) || {};
  hashes.set(key, current);
  return current;
}

function applySet(args: any[]) {
  const [key, value] = args;
  kv.set(String(key), String(value));
}

function applyHset(args: any[]) {
  const [key, ...rest] = args;
  const hash = getHash(String(key));
  for (let i = 0; i < rest.length; i += 2) {
    const field = String(rest[i]);
    const value = String(rest[i + 1]);
    hash[field] = value;
  }
}

function applyHincrby(args: any[]) {
  const [key, field, increment] = args;
  const hash = getHash(String(key));
  const current = Number(hash[String(field)] || "0");
  hash[String(field)] = String(current + Number(increment));
}

jest.mock("@/lib/redis", () => ({
  redis: {
    set: jest.fn(async (...args: any[]) => {
      applySet(args);
      return "OK";
    }),
    get: jest.fn(async (key: string) => kv.get(key) || null),
    hset: jest.fn(async (...args: any[]) => {
      applyHset(args);
      return 1;
    }),
    hincrby: jest.fn(async (...args: any[]) => {
      applyHincrby(args);
      return 1;
    }),
    hgetall: jest.fn(async (key: string) => hashes.get(key) || {}),
    expire: jest.fn(async () => 1),
    publish: jest.fn(async () => 0),
    multi: jest.fn(() => {
      const commands: Command[] = [];
      const chain: any = {
        set: (...args: any[]) => {
          commands.push(["set", args]);
          return chain;
        },
        hset: (...args: any[]) => {
          commands.push(["hset", args]);
          return chain;
        },
        hincrby: (...args: any[]) => {
          commands.push(["hincrby", args]);
          return chain;
        },
        expire: (...args: any[]) => {
          commands.push(["expire", args]);
          return chain;
        },
        exec: async () => {
          for (const [type, args] of commands) {
            if (type === "set") applySet(args);
            if (type === "hset") applyHset(args);
            if (type === "hincrby") applyHincrby(args);
          }
          return [];
        },
      };
      return chain;
    }),
  },
}));

import { redis } from "@/lib/redis";
import { getCreditCost } from "@/lib/constants/pricing";
import {
  initEnrichmentProgress,
  markEnrichmentProgress,
  readEnrichmentProgress,
  setEnrichmentFailed,
  issueTargetRefund,
} from "@/lib/queue/enrichment-progress";

describe("enrichment progress accounting", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    kv.clear();
    hashes.clear();
  });

  it("tracks COMPLETED/FAILED/SKIPPED and closes the job when total is reached", async () => {
    await initEnrichmentProgress("job-1", "user-1", 3, 5, 9, 3600);

    await markEnrichmentProgress("job-1", "COMPLETED", true, 3600);
    await markEnrichmentProgress("job-1", "FAILED", false, 3600);
    await markEnrichmentProgress("job-1", "SKIPPED", false, 3600);

    const progress = await readEnrichmentProgress("job-1");
    expect(progress).toEqual(
      expect.objectContaining({
        totalTargets: 3,
        processed: 3,
        completed: 1,
        failed: 1,
        skipped: 1,
        withEmail: 1,
        unlocked: 5,
        cost: 9,
      })
    );
    expect(progress?.startedAtMs).toBeGreaterThan(0);
    expect(progress?.updatedAtMs).toBeGreaterThanOrEqual(progress?.startedAtMs || 0);

    await expect((redis.get as any)("job:job-1:status")).resolves.toBe("completed");
  });

  it("marks job as failed and stores error message", async () => {
    await initEnrichmentProgress("job-2", "user-1", 1, 1, 3, 3600);
    await setEnrichmentFailed("job-2", "boom", 3600);

    await expect((redis.get as any)("job:job-2:status")).resolves.toBe("failed");
    await expect((redis.get as any)("job:job-2:error")).resolves.toBe("boom");
  });

  it("publishes SSE progress events on each markEnrichmentProgress call", async () => {
    await initEnrichmentProgress("job-3", "user-1", 2, 3, 6, 3600);

    await markEnrichmentProgress("job-3", "COMPLETED", true, 3600);

    expect(redis.publish).toHaveBeenCalledWith(
      "enrich:progress:job-3",
      expect.stringContaining("enrichment_progress")
    );
  });

  it("publishes enrichment_complete when all targets are processed", async () => {
    await initEnrichmentProgress("job-4", "user-1", 1, 1, 3, 3600);

    await markEnrichmentProgress("job-4", "COMPLETED", true, 3600);

    expect(redis.publish).toHaveBeenCalledWith(
      "enrich:progress:job-4",
      expect.stringContaining("enrichment_complete")
    );
  });

  it("issueTargetRefund records the unlock cost for a specific place", async () => {
    await initEnrichmentProgress("job-5", "user-1", 1, 1, 5, 3600);

    const refund = await issueTargetRefund("job-5", "place-1");

    expect(refund).toBe(true);
    expect(kv.get("job:job-5:refunded:place-1")).toBe(String(getCreditCost("UNLOCK_CONTACT")));
  });

  it("issueTargetRefund prevents double refund", async () => {
    await initEnrichmentProgress("job-6", "user-1", 1, 1, 5, 3600);

    const first = await issueTargetRefund("job-6", "place-2");
    const second = await issueTargetRefund("job-6", "place-2");

    expect(first).toBe(true);
    expect(second).toBe(false);
  });
});
