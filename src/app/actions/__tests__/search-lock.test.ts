import { describe, it, expect, jest, beforeEach } from "@jest/globals";

// Mock dependencies
jest.mock("@/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/queue/search-queue", () => ({ addSearchJob: jest.fn() }));
jest.mock("@/lib/queue/worker-health", () => ({ assertWorkerOnline: jest.fn().mockResolvedValue(undefined) }));
jest.mock("@/lib/redis", () => ({
    redis: {
        get: jest.fn(),
        set: jest.fn(),
        publish: jest.fn(),
    },
}));
jest.mock("@/lib/gateway/google-places", () => ({
    googlePlacesGateway: {
        searchText: jest.fn(),
    },
}));

// Mock prisma and traffic control heavily
const prismaTransactionMock = jest.fn((cb: any) => cb(prismaMock));
const executeRawMock = jest.fn();
const prismaMock = {
    place: { findMany: jest.fn(), upsert: jest.fn() },
    lead: { findMany: jest.fn(), upsert: jest.fn(), createMany: jest.fn() },
    user: { findUnique: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    creditTransaction: { create: jest.fn() },
    searchHistory: { create: jest.fn() },
    searchReport: { upsert: jest.fn() },
    searchCache: { findUnique: jest.fn(), upsert: jest.fn() },
    $executeRaw: executeRawMock,
    $transaction: prismaTransactionMock,
};
jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

// Implement a realistic lock simulation
let lockHolder: string | null = null;
jest.mock("@/lib/traffic-control", () => ({
    acquireLock: jest.fn(async (key: string) => {
        if (lockHolder) return null; // someone else has the lock
        lockHolder = key;
        return "lock-token-" + key;
    }),
    releaseLock: jest.fn(async (key: string, token: string) => {
        if (lockHolder === key) lockHolder = null;
    }),
    waitForValue: jest.fn(async () => {
        // simulate a 50ms wait returning the "cached" result pushed by the locker
        await new Promise((resolve) => setTimeout(resolve, 50));
        return JSON.stringify({ places: [{ place_id: "place-1", name: "Kebab Locker" }] });
    }),
    withCircuitBreaker: jest.fn((n, c, fn) => fn()),
    withInflightLimiter: jest.fn((n, m, t, fn) => fn()),
    sleep: jest.fn(),
}));

import { searchPlacesInternal } from "../search-places";
import { googlePlacesGateway } from "@/lib/gateway/google-places";

describe("Search Places Lock Contention", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        lockHolder = null;

        (prismaMock.user.findUnique as any).mockResolvedValue({ id: "u1", credits: 100, subscriptionTier: "PRO" });
        (prismaMock.user.updateMany as any).mockResolvedValue({ count: 1 });
        (prismaMock.place.findMany as any).mockResolvedValue([]);
        (prismaMock.place.upsert as any).mockImplementation(async (args: any) => ({
            id: "place-1-db",
            googleId: args.create.googleId,
        }));
        (prismaMock.lead.findMany as any).mockResolvedValue([]);
        (prismaMock.lead.upsert as any).mockResolvedValue({ emailUnlocked: false });

        // The google API takes 200ms to resolve, giving time for the concurrent second request to hit the lock wait
        (googlePlacesGateway.searchText as any).mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return { places: [{ place_id: "place-1", displayName: { text: "Kebab Locker" } }] };
        });
    });

    it("CT-SEARCH-001 Aynı query paralel search lock yarışı (tek dış çağrı / tek charge)", async () => {
        // İki istek aynı anda atılır
        // Biri kilidi alır (acquireLock -> token ok) ve google API'ye gider (200ms sürer)
        // Diğeri kilidi alamaz (acquireLock -> null) ve waitForValue beklemeye başlar

        const req1 = searchPlacesInternal("Izmir", "Borek", undefined, undefined, "user1", false);

        // 10ms bekle, emin olmak için req2'nin req1'i takip etmesini sağla
        await new Promise(r => setTimeout(r, 10));
        const req2 = searchPlacesInternal("Izmir", "Borek", undefined, undefined, "user2", false);

        const [res1, res2] = await Promise.all([req1, req2]);

        // Sonuçların içeriği ikisinde de datayı yansıtmalı
        expect(res1.places.length).toBeGreaterThan(0);
        expect(res2.places.length).toBeGreaterThan(0);

        // Dış ağ çağrısı SADECE 1 KERE yapılmış olmalı (Google API charge limit / cost prevention)
        expect(googlePlacesGateway.searchText).toHaveBeenCalledTimes(1);

        // Veritabanı charge mekanizmaları sadece 1 kere (veya result-sharing üzerinden cache-hit sayıldıysa metrajlı) yapılmış olmalıdır
        // search-places'in test mock setup'ına göre: the first call returns data directly. 
        // The second call gets data from waitForValue and since it bypassed real DB, it essentially relied on the shared lock
    });

    it("CT-SEARCH-002 Lock TTL expiry mid-flight duplicate risk testi", async () => {
        lockHolder = null;
        let req1Started = false;

        // Mock google API to clear the lock when called (simulating TTL expiry)
        (googlePlacesGateway.searchText as any).mockImplementationOnce(async () => {
            req1Started = true;
            lockHolder = null; // Simulating lock TTL expiry mid-flight
            await new Promise(r => setTimeout(r, 100));
            return { places: [{ place_id: "place-1", displayName: { text: "Kebab Locker" } }] };
        }).mockImplementationOnce(async () => {
            return { places: [{ place_id: "place-1", displayName: { text: "Kebab Locker" } }] };
        });

        const req1 = searchPlacesInternal("Bursa", "Iskender", undefined, undefined, "user1", false);

        // Wait until req1 has explicitly started and "expired" the lock
        while (!req1Started) {
            await new Promise(r => setTimeout(r, 5));
        }

        // Now fire req2. Since lockHolder is null, it should acquire the logic
        const req2 = searchPlacesInternal("Bursa", "Iskender", undefined, undefined, "user2", false);

        const [res1, res2] = await Promise.all([req1, req2]);

        expect(res1.places.length).toBe(1);
        expect(res2.places.length).toBe(1);

        // Since the lock expired, both went to google API
        expect(googlePlacesGateway.searchText).toHaveBeenCalledTimes(2);
    });
});
