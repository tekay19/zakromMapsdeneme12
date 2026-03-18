import { beforeEach, describe, expect, it, jest } from "@jest/globals";

let txMock: any;
let dbState: {
  credits: number;
  debitTransactions: any[];
  leadsUpdated: number;
  findUniqueCalls: number;
  updateManyCalls: number;
};

function createBarrier(parties: number) {
  let arrived = 0;
  let released = false;
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = () => {
      if (released) return;
      released = true;
      resolve();
    };
  });

  return {
    async wait() {
      arrived += 1;
      if (arrived >= parties) {
        release();
      }
      await promise;
    },
    get arrived() {
      return arrived;
    },
  };
}

let findUniqueBarrier = createBarrier(2);
let debitBarrier = createBarrier(2);

const authMock = jest.fn(async () => ({ user: { id: "user-1" } }));
const withTenantTransactionMock = jest.fn(async (_userId: string, fn: any) => fn(txMock));
const assertWorkerOnlineMock = jest.fn(async () => undefined);
const addEnrichmentJobMock = jest.fn(async () => "job-enrich-1");
const initEnrichmentProgressMock = jest.fn(async () => undefined);
const setEnrichmentFailedMock = jest.fn(async () => undefined);
const logAuditEventMock = jest.fn(async () => undefined);
const getRequestMetaMock = jest.fn(async () => ({ ip: "127.0.0.1", userAgent: "jest" }));
const redisMock = { set: jest.fn(async () => "OK") };
const randomUUIDMock = jest.fn();

jest.mock("crypto", () => {
  const actual = jest.requireActual("crypto");
  return {
    ...actual,
    randomUUID: (...args: any[]) => randomUUIDMock(...args),
  };
});

jest.mock("@/auth", () => ({
  auth: (...args: any[]) => authMock(...args),
}));

jest.mock("@/lib/db/tenant-context", () => ({
  withTenantTransaction: (...args: any[]) => withTenantTransactionMock(...args),
}));

jest.mock("@/lib/queue/worker-health", () => ({
  assertWorkerOnline: (...args: any[]) => assertWorkerOnlineMock(...args),
}));

jest.mock("@/lib/queue/enrichment-queue", () => ({
  addEnrichmentJob: (...args: any[]) => addEnrichmentJobMock(...args),
}));

jest.mock("@/lib/queue/enrichment-progress", () => ({
  initEnrichmentProgress: (...args: any[]) => initEnrichmentProgressMock(...args),
  setEnrichmentFailed: (...args: any[]) => setEnrichmentFailedMock(...args),
}));

jest.mock("@/lib/auth/audit", () => ({
  logAuditEvent: (...args: any[]) => logAuditEventMock(...args),
}));

jest.mock("@/lib/auth/request-meta", () => ({
  getRequestMeta: (...args: any[]) => getRequestMetaMock(...args),
}));

jest.mock("@/lib/redis", () => ({
  redis: redisMock,
}));

import { unlockEmails } from "../unlock-emails";

describe("unlockEmails duplicate charge race (deterministic concurrency)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    randomUUIDMock
      .mockReset()
      .mockReturnValueOnce("job-race-1")
      .mockReturnValueOnce("job-race-2")
      .mockReturnValue("job-race-x");

    dbState = {
      credits: 15,
      debitTransactions: [],
      leadsUpdated: 0,
      findUniqueCalls: 0,
      updateManyCalls: 0,
    };

    findUniqueBarrier = createBarrier(2);
    debitBarrier = createBarrier(2);

    txMock = {
      user: {
        findUnique: jest.fn(async () => {
          dbState.findUniqueCalls += 1;
          if (dbState.findUniqueCalls <= 2) {
            await findUniqueBarrier.wait();
          }
          return { credits: dbState.credits, subscriptionTier: "PRO" };
        }),
        updateMany: jest.fn(async ({ data }: any) => {
          dbState.updateManyCalls += 1;
          await debitBarrier.wait();
          const decrement = Number(data?.credits?.decrement || 0);
          if (dbState.credits >= decrement) {
            dbState.credits -= decrement;
            return { count: 1 };
          }
          return { count: 0 };
        }),
      },
      lead: {
        findMany: jest.fn(async () => [
          {
            id: "lead-1",
            emailUnlocked: false,
            place: {
              id: "place-1",
              googleId: "gid-1",
              name: "Race Place",
              address: "Address",
              website: "https://example.com",
              emails: [],
              scrapeStatus: "PENDING",
              scrapeLastAttemptAt: null,
              updatedAt: new Date("2026-02-26T10:00:00.000Z"),
            },
          },
        ]),
        updateMany: jest.fn(async () => {
          dbState.leadsUpdated += 1;
          return { count: 1 };
        }),
      },
      place: {
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      creditTransaction: {
        create: jest.fn(async ({ data }: any) => {
          dbState.debitTransactions.push(data);
          return { id: `tx-${dbState.debitTransactions.length}` };
        }),
      },
      $executeRaw: jest.fn(async () => undefined),
    };
  });

  it("CT-UNLOCK-001 Aynı kullanıcı duplicate unlock isteği yarışı (Duplicate charge race collision)", async () => {
    const [a, b] = await Promise.all([unlockEmails(["gid-1"]), unlockEmails(["gid-1"])]);

    const successes = [a, b].filter((r) => r.ok);
    const failures = [a, b].filter((r) => !r.ok);

    expect(findUniqueBarrier.arrived).toBe(2);
    expect(debitBarrier.arrived).toBe(2);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(successes[0].cost).toBe(15);
    expect(failures[0].error).toMatch(/Yetersiz bakiye/i);

    expect(dbState.debitTransactions).toHaveLength(1);
    expect(dbState.debitTransactions[0]).toMatchObject({
      userId: "user-1",
      amount: -15,
      type: "EMAIL_UNLOCK",
    });
    expect(dbState.credits).toBe(0);
    expect(txMock.user.updateMany).toHaveBeenCalledTimes(2);
    expect(txMock.creditTransaction.create).toHaveBeenCalledTimes(1);
    expect(txMock.lead.updateMany).toHaveBeenCalledTimes(1);
    expect(initEnrichmentProgressMock).toHaveBeenCalledTimes(1);
  });

  it("ST-RLS-003 unlockEmails foreign lead unlock etmeme (RLS isolation)", async () => {
    // Bypass concurrency barrier
    txMock.user.findUnique = jest.fn(async () => ({ credits: 10, subscriptionTier: "PRO" }));
    // If the lead ID belongs to another user, RLS or tenant filtering causes findMany to yield empty
    txMock.lead.findMany = jest.fn(async () => []);

    // Reset debit spy to count exactly for this test
    txMock.creditTransaction.create.mockClear();

    const res = await unlockEmails(["foreign-gid"]);

    expect(res.ok).toBe(true);
    expect(res.unlocked).toBe(0);
    expect(res.cost).toBe(0);
    expect(txMock.creditTransaction.create).not.toHaveBeenCalled();
  });
});
