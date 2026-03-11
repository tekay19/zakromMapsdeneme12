import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const redisMock = {
  get: jest.fn(),
};

jest.mock("@/lib/redis", () => ({
  redis: redisMock,
}));

async function loadModule() {
  return import("../worker-health");
}

describe("worker-health assertWorkerOnline (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
  });

  it("UT-WORKER-001 Heartbeat key yoksa assertWorkerOnline hata vermeli", async () => {
    redisMock.get.mockResolvedValue(null);
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).rejects.toThrow("Arka plan işlem servisi şu an erişilemiyor.");
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });

  it("UT-WORKER-002 Geçerli ISO timestamp threshold içinde ise pass etmeli", async () => {
    redisMock.get.mockResolvedValue(JSON.stringify({ ts: new Date(Date.now() - 1_000).toISOString(), pid: 123 }));
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });

  it("UT-WORKER-003 Numeric timestamp parse edilip threshold içinde pass etmeli", async () => {
    redisMock.get.mockResolvedValue(JSON.stringify({ ts: Date.now() - 1_000, pid: 123 }));
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });

  it("UT-WORKER-004 Stale heartbeat TTL*2 üstünde ise yanıt vermiyor hatası vermeli", async () => {
    redisMock.get.mockResolvedValue(JSON.stringify({ ts: Date.now() - 31_000, pid: 123 }));
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).rejects.toThrow(/yanıt vermiyor/);
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });

  it("UT-WORKER-005 Malformed JSON varsa parse error swallow edilmeli", async () => {
    redisMock.get.mockResolvedValue("{invalid");
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });
  it("UT-WORKER-006 ts alanı olmayan JSON varsa conservative pass etmeli", async () => {
    redisMock.get.mockResolvedValue(JSON.stringify({ pid: 123 }));
    const { assertWorkerOnline } = await loadModule();

    await expect(assertWorkerOnline()).resolves.toBeUndefined();
    expect(redisMock.get).toHaveBeenCalledTimes(1);
  });

  it("CT-WORKER-001 Heartbeat refresh/read timing false-negative testi", async () => {
    // Simulate a concurrent stream of reads while the worker is actively writing its heartbeat
    let currentTs = Date.now();
    redisMock.get.mockImplementation(async () => {
      return JSON.stringify({ ts: currentTs, pid: 123 });
    });

    const { assertWorkerOnline } = await loadModule();

    // Test 100 concurrent health checks while the timestamp is simulating continuous updates
    const ops = Array.from({ length: 100 }).map(async (_, i) => {
      // Interleave "writes" from the worker
      if (i % 5 === 0) currentTs = Date.now();
      await assertWorkerOnline();
    });

    await expect(Promise.all(ops)).resolves.toBeDefined();
    // Verify it handled high parallel throughput
    expect(redisMock.get).toHaveBeenCalledTimes(100);
  });
});
