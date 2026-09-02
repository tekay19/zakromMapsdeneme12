import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const store = new Map<string, string>();

const redisMock = {
  set: jest.fn(async (key: string, value: string, ...args: any[]) => {
    if (args.includes("NX") && store.has(key)) return null;
    store.set(key, value);
    return "OK";
  }),
  del: jest.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
};

jest.mock("@/lib/redis", () => ({ redis: redisMock }));
jest.mock("@/lib/constants/pricing", () => ({ getCacheHitCreditCost: () => 25 }));

import { clearCacheHitCharge, shouldChargeCacheHit } from "../search-metering";

describe("search metering (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    store.clear();
  });

  it("charges the first cache hit and not a follow-up within the grace window", async () => {
    await expect(shouldChargeCacheHit("user-1", "cache:istanbul:kebab")).resolves.toBe(true);
    await expect(shouldChargeCacheHit("user-1", "cache:istanbul:kebab")).resolves.toBe(false);
  });

  it("clearing a charge reopens the grace window so a failed charge is retried", async () => {
    await shouldChargeCacheHit("user-1", "cache:istanbul:kebab");
    await clearCacheHitCharge("user-1", "cache:istanbul:kebab");

    await expect(shouldChargeCacheHit("user-1", "cache:istanbul:kebab")).resolves.toBe(true);
  });
});
