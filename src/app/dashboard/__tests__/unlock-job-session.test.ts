import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import {
  clearUnlockJobSession,
  readUnlockJobSession,
  resolveInitialUnlockJobState,
  saveUnlockJobSession,
  UNLOCK_JOB_SESSION_KEY,
  UNLOCK_JOB_SESSION_TTL_MS,
} from "@/app/dashboard/unlock-job-session";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) || null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("unlock job session helpers", () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    (global as any).window = { localStorage };
  });

  afterEach(() => {
    delete (global as any).window;
  });

  it("saves and reads unlock job session", () => {
    const now = Date.now();
    saveUnlockJobSession({
      jobId: "job-1",
      placeIds: ["p-1", "p-2"],
      startedAtMs: now - 1_000,
      source: "dashboard",
      savedAtMs: now,
    });

    expect(readUnlockJobSession(now + 500)).toEqual({
      version: 1,
      jobId: "job-1",
      placeIds: ["p-1", "p-2"],
      startedAtMs: now - 1_000,
      savedAtMs: now,
      source: "dashboard",
    });
  });

  it("expires stale session by ttl", () => {
    const now = Date.now();
    saveUnlockJobSession({
      jobId: "job-2",
      placeIds: ["p-3"],
      startedAtMs: now - 1_000,
      source: "leads",
      savedAtMs: now,
    });

    expect(
      readUnlockJobSession(now + UNLOCK_JOB_SESSION_TTL_MS + 1),
    ).toBeNull();
    expect(
      (global as any).window.localStorage.getItem(UNLOCK_JOB_SESSION_KEY),
    ).toBeNull();
  });

  it("clears by job id and full clear", () => {
    const now = Date.now();
    saveUnlockJobSession({
      jobId: "job-3",
      placeIds: ["p-9"],
      startedAtMs: now - 1_000,
      source: "dashboard",
      savedAtMs: now,
    });

    clearUnlockJobSession("job-other");
    expect(readUnlockJobSession(now + 500)?.jobId).toBe("job-3");

    clearUnlockJobSession("job-3");
    expect(readUnlockJobSession(now + 500)).toBeNull();

    saveUnlockJobSession({
      jobId: "job-4",
      placeIds: ["p-10"],
      startedAtMs: now - 1_000,
      source: "dashboard",
      savedAtMs: now,
    });
    clearUnlockJobSession();
    expect(readUnlockJobSession(now + 500)).toBeNull();
  });

  it("resolves initial unlock state from saved progress", () => {
    const now = Date.now();
    saveUnlockJobSession({
      jobId: "job-5",
      placeIds: ["p-11", "p-12"],
      startedAtMs: now - 8_000,
      source: "leads",
      savedAtMs: now,
      progress: {
        totalTargets: 4,
        processed: 2,
        completed: 1,
        failed: 0,
        skipped: 0,
        withEmail: 1,
        unlocked: 1,
        cost: 3,
        startedAtMs: now - 6_000,
        updatedAtMs: now,
      },
    });

    expect(resolveInitialUnlockJobState(now + 250)).toEqual({
      jobId: "job-5",
      placeIds: ["p-11", "p-12"],
      startedAtMs: now - 6_000,
      source: "leads",
      progress: {
        totalTargets: 4,
        processed: 2,
        completed: 1,
        failed: 0,
        skipped: 0,
        withEmail: 1,
        unlocked: 1,
        cost: 3,
        startedAtMs: now - 6_000,
        updatedAtMs: now,
      },
    });
  });
});
