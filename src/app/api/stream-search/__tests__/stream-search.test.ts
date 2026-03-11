import { describe, it, expect, jest, beforeEach, afterEach } from "@jest/globals";
import { NextRequest } from "next/server";
import { GET } from "../route";
import { auth } from "@/auth";

const mockRedisDuplicate = {
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    on: jest.fn(),
    quit: jest.fn().mockResolvedValue(undefined),
};

const redisStore = new Map<string, string>();

jest.mock("@/lib/redis", () => {
    const mockDecr = jest.fn(async (k: string) => {
        // Can't reference external redisStore at initialization, but can at runtime
        // Since jest.mock hoists, we rely on the closure fetching the global redisStore later.
        const val = (parseInt((global as any).__redisStore?.get(k) || "0") || 0) - 1;
        (global as any).__redisStore?.set(k, String(val));
        return val;
    });

    return {
        redis: {
            get: jest.fn(async (k: string) => (global as any).__redisStore?.get(k) || null),
            set: jest.fn(async (k: string, v: string) => { (global as any).__redisStore?.set(k, v); return "OK"; }),
            incr: jest.fn(async (k: string) => {
                const val = (parseInt((global as any).__redisStore?.get(k) || "0") || 0) + 1;
                (global as any).__redisStore?.set(k, String(val));
                return val;
            }),
            decr: mockDecr,
            expire: jest.fn().mockResolvedValue(1),
            hincrby: jest.fn().mockResolvedValue(1),
            duplicate: jest.fn(() => mockRedisDuplicate),
        },
        __mockDecr: mockDecr,
    };
});

jest.mock("@/auth", () => ({
    auth: jest.fn(),
}));

function createMockRequest(jobId: string, captureAbort?: (cb: any) => void) {
    return {
        nextUrl: {
            searchParams: new URLSearchParams({ jobId })
        },
        signal: {
            addEventListener: jest.fn((evt, cb) => {
                if (evt === 'abort' && captureAbort) captureAbort(cb);
            }),
        }
    } as unknown as NextRequest;
}

describe("Stream Search (SSE) Concurrency Tests", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (global as any).__redisStore = new Map<string, string>();
        redisStore.clear();
        process.env.NODE_ENV = "test";
        process.env.SSE_GUARD_ENABLED = "true";
        process.env.SSE_MAX_CONNECTIONS_PER_USER = "3";
        process.env.SSE_IDLE_TIMEOUT_MS = "120000";
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it("CT-SSE-001 SSE connection burst ve counter leak testi", async () => {
        (auth as any).mockResolvedValue({ user: { id: "user-burst" } });
        (global as any).__redisStore.set("job:job-burst:userId", "user-burst");

        // Fire 5 requests perfectly synchronously
        const promises = Array.from({ length: 5 }).map(() => GET(createMockRequest("job-burst")));
        const results = await Promise.all(promises);

        const successes = results.filter(r => r.status === 200);
        const limitHits = results.filter(r => r.status === 429);

        expect(successes.length).toBe(3);
        expect(limitHits.length).toBe(2);

        // Redis connections counter should only reflect the 3 established!
        expect((global as any).__redisStore.get("sse:user:user-burst:connections")).toBe("3");
    });

    it("CT-SSE-002 Idle timeout + abort cleanup yarışı no counter leak", async () => {
        jest.useFakeTimers();
        (auth as any).mockResolvedValue({ user: { id: "user-leak" } });
        (global as any).__redisStore.set("job:job-leak:userId", "user-leak");

        let abortCb: any = null;
        const req = createMockRequest("job-leak", (cb) => {
            abortCb = cb;
        });

        const res = await GET(req);
        expect(res.status).toBe(200);

        // Start reading to execute the ReadableStream underlying logic
        const reader = res.body?.getReader();
        const p1 = reader?.read();

        // 1 connection tracked
        expect((global as any).__redisStore.get("sse:user:user-leak:connections")).toBe("1");

        // Simulate the race: the timeout goes off EXACTLY when the client aborts!
        // Because node executes functions to completion without pausing unless awaited,
        // we fire both concurrently via immediately advancing timers and calling the abort cb

        // Wait for async start() to finish subscribing and registering the abort listener
        while (!abortCb) {
            await Promise.resolve();
        }

        const abortPromise = abortCb();
        jest.advanceTimersByTime(120001); // Trigger idle timeout

        await abortPromise; // Wait for cleanup to do its redis.decr

        // Expect the counter to be 0 (1 decr only)
        expect((global as any).__redisStore.get("sse:user:user-leak:connections")).toBe("0");

        // Assert we literally didn't decr twice (-1)
        const { __mockDecr } = require("@/lib/redis");
        expect(__mockDecr).toHaveBeenCalledTimes(1);
    });

    it("ST-AUTH-003 Unauthenticated SSE reddi", async () => {
        (auth as any).mockResolvedValueOnce(null);
        const res = await GET(createMockRequest("sse-sec"));
        expect(res.status).toBe(401);
    });

    it("ST-RLS-002 SSE owner mismatch isolation", async () => {
        (auth as any).mockResolvedValueOnce({ user: { id: "user-attacker" } });
        (global as any).__redisStore.set("job:sse-sec:userId", "user-victim");
        const res = await GET(createMockRequest("sse-sec"));
        expect(res.status).toBe(403);
    });
});
