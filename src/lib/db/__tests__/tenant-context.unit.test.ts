import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const prismaMock = {
  $transaction: jest.fn(),
};

jest.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

async function loadModule() {
  return import("../tenant-context");
}

describe("tenant-context helpers (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    delete process.env.SECURITY_RLS_ENABLED;
  });

  it("UT-RLS-001 isTenantRlsEnabled env=true iken true dönmeli", async () => {
    process.env.SECURITY_RLS_ENABLED = "true";
    const { isTenantRlsEnabled } = await loadModule();
    expect(isTenantRlsEnabled()).toBe(true);
  });

  it("UT-RLS-002 isTenantRlsEnabled env=false veya undefined iken false dönmeli", async () => {
    delete process.env.SECURITY_RLS_ENABLED;
    const { isTenantRlsEnabled } = await loadModule();
    expect(isTenantRlsEnabled()).toBe(false);

    process.env.SECURITY_RLS_ENABLED = "false";
    expect(isTenantRlsEnabled()).toBe(false);
  });

  it("UT-RLS-003 withTenantContext userId trim edip current_user_id set etmeli", async () => {
    process.env.SECURITY_RLS_ENABLED = "true";
    const { withTenantContext } = await loadModule();

    const tx = { $executeRaw: jest.fn(async () => undefined) } as any;
    await withTenantContext(tx, "  user-123  ");

    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.$executeRaw.mock.calls[0][1]).toBe("user-123");
  });

  it("UT-RLS-004 withTenantContext security_rls_enabled flag'ini set etmeli", async () => {
    process.env.SECURITY_RLS_ENABLED = "true";
    const { withTenantContext } = await loadModule();

    const tx = { $executeRaw: jest.fn(async () => undefined) } as any;
    await withTenantContext(tx, "user-123");

    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.$executeRaw.mock.calls[1][1]).toBe("true");
  });

  it("UT-RLS-005 withTenantContext boş userId için hata vermeli", async () => {
    const { withTenantContext } = await loadModule();
    const tx = { $executeRaw: jest.fn(async () => undefined) } as any;

    await expect(withTenantContext(tx, "   ")).rejects.toThrow("Tenant context requires a valid userId.");
  });

  it("UT-RLS-006 withTenantTransaction callback'i tenant context sonrası çalıştırmalı", async () => {
    const { withTenantTransaction } = await loadModule();
    let order: string[] = [];

    const tx = {
      $executeRaw: jest.fn(async () => { order.push("context-set"); })
    } as any;

    const customClient = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    } as any;

    const fn = jest.fn(async () => { order.push("callback"); return "ok"; });

    const result = await withTenantTransaction("user-1", fn, { client: customClient });
    expect(result).toBe("ok");
    expect(order).toEqual(["context-set", "context-set", "callback"]);
  });

  it("UT-RLS-007 withTenantTransaction custom client kullanmalı", async () => {
    const { withTenantTransaction } = await loadModule();
    const tx = { $executeRaw: jest.fn(async () => undefined) } as any;
    const customClient = { $transaction: jest.fn(async (cb: any) => cb(tx)) } as any;

    await withTenantTransaction("user-1", async () => "ok", { client: customClient });
    expect(customClient.$transaction).toHaveBeenCalledTimes(1);
  });
});

