import { beforeEach, describe, expect, it, jest } from "@jest/globals";

/** Minimal in-memory Redis covering the commands enrichment-progress uses. */
const kv = new Map<string, string>();
const sets = new Map<string, Set<string>>();
const hashes = new Map<string, Map<string, string>>();

const commands = {
  get: async (key: string) => kv.get(key) ?? null,
  set: async (key: string, value: string, ...args: any[]) => {
    if (args.includes("NX") && kv.has(key)) return null;
    kv.set(key, String(value));
    return "OK";
  },
  del: async (key: string) => (kv.delete(key) || sets.delete(key) || hashes.delete(key) ? 1 : 0),
  expire: async () => 1,
  sadd: async (key: string, ...members: string[]) => {
    const set = sets.get(key) ?? new Set<string>();
    members.forEach((member) => set.add(member));
    sets.set(key, set);
    return members.length;
  },
  srem: async (key: string, ...members: string[]) => {
    const set = sets.get(key);
    if (!set) return 0;
    return members.reduce((count, member) => count + (set.delete(member) ? 1 : 0), 0);
  },
  smembers: async (key: string) => Array.from(sets.get(key) ?? []),
  hset: async (key: string, ...fields: any[]) => {
    const hash = hashes.get(key) ?? new Map<string, string>();
    for (let i = 0; i < fields.length; i += 2) hash.set(String(fields[i]), String(fields[i + 1]));
    hashes.set(key, hash);
    return 1;
  },
  hincrby: async (key: string, field: string, by: number) => {
    const hash = hashes.get(key) ?? new Map<string, string>();
    const next = Number(hash.get(field) ?? 0) + by;
    hash.set(field, String(next));
    hashes.set(key, hash);
    return next;
  },
  hgetall: async (key: string) => Object.fromEntries(hashes.get(key) ?? []),
  publish: async () => 1,
};

function multi() {
  const queued: Array<() => Promise<unknown>> = [];
  const chain: any = {};
  for (const [name, fn] of Object.entries(commands)) {
    chain[name] = (...args: any[]) => {
      queued.push(() => (fn as any)(...args));
      return chain;
    };
  }
  chain.exec = async () => {
    const results = [];
    for (const op of queued) results.push([null, await op()]);
    return results;
  };
  return chain;
}

jest.mock("@/lib/redis", () => ({ redis: { ...commands, multi } }));
jest.mock("@/lib/constants/pricing", () => ({ getCreditCost: () => 15 }));

import {
  claimCancelledTargetRefunds,
  initEnrichmentProgress,
  isEnrichmentJobCancelled,
  issueTargetRefund,
  readPendingEnrichmentTargets,
  settleEnrichmentTarget,
} from "../enrichment-progress";

describe("enrichment progress target tracking (unit)", () => {
  beforeEach(() => {
    kv.clear();
    sets.clear();
    hashes.clear();
  });

  it("registers the enrichment targets at init and settles them one by one", async () => {
    await initEnrichmentProgress("job-1", "user-1", 3, 3, 45, { targetPlaceIds: ["p1", "p2", "p3"] });

    await expect(readPendingEnrichmentTargets("job-1")).resolves.toEqual(expect.arrayContaining(["p1", "p2", "p3"]));

    await settleEnrichmentTarget("job-1", "p2");

    await expect(readPendingEnrichmentTargets("job-1")).resolves.toEqual(expect.arrayContaining(["p1", "p3"]));
    await expect(readPendingEnrichmentTargets("job-1")).resolves.toHaveLength(2);
  });

  it("claims a refund only for targets still pending and only once per target", async () => {
    await initEnrichmentProgress("job-1", "user-1", 3, 3, 45, { targetPlaceIds: ["p1", "p2", "p3"] });
    await settleEnrichmentTarget("job-1", "p1");
    // p2 already failed and was refunded individually by the worker.
    await issueTargetRefund("job-1", "p2");

    const claimed = await claimCancelledTargetRefunds("job-1");

    expect(claimed).toEqual(["p3"]);
    // A second cancel finds nothing left to refund.
    await expect(claimCancelledTargetRefunds("job-1")).resolves.toEqual([]);
    // And the worker cannot refund p3 again after the cancel claimed it.
    await expect(issueTargetRefund("job-1", "p3")).resolves.toBe(false);
  });

  it("reports whether a job was cancelled", async () => {
    await initEnrichmentProgress("job-1", "user-1", 1, 1, 15, { targetPlaceIds: ["p1"] });
    await expect(isEnrichmentJobCancelled("job-1")).resolves.toBe(false);

    await commands.set("job:job-1:status", "cancelled");

    await expect(isEnrichmentJobCancelled("job-1")).resolves.toBe(true);
  });
});
