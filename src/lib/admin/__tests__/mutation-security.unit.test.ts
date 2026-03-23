import {
  hasAdminCapability,
  isPrivilegedManagedRole,
} from "@/lib/admin/access";
import {
  resolveAdminCriticalMutationAction,
  validateAdminCsrfToken,
  validateStrictAdminOrigin,
} from "@/lib/admin/mutation-security";

describe("admin mutation security", () => {
  it("allows same-origin admin mutations", () => {
    const result = validateStrictAdminOrigin({
      requestUrl: "https://zakrom.app/api/admin/users/123/credits",
      originHeader: "https://zakrom.app",
      secFetchSiteHeader: "same-origin",
    });

    expect(result).toEqual({
      ok: true,
      expectedOrigin: "https://zakrom.app",
    });
  });

  it("accepts proxied admin mutations when host headers match the public origin", () => {
    const result = validateStrictAdminOrigin({
      requestUrl: "http://localhost:3001/api/admin/users/123/credits",
      originHeader: "http://89.167.7.159",
      hostHeader: "89.167.7.159",
      xForwardedProtoHeader: "http",
      secFetchSiteHeader: "same-origin",
    });

    expect(result).toEqual({
      ok: true,
      expectedOrigin: "http://89.167.7.159",
    });
  });

  it("prefers forwarded host metadata over the internal request url", () => {
    const result = validateStrictAdminOrigin({
      requestUrl: "http://127.0.0.1:3001/api/admin/users/123/credits",
      originHeader: "https://app.zakrom.com",
      hostHeader: "127.0.0.1:3001",
      xForwardedHostHeader: "app.zakrom.com",
      xForwardedProtoHeader: "https",
      secFetchSiteHeader: "same-origin",
    });

    expect(result).toEqual({
      ok: true,
      expectedOrigin: "https://app.zakrom.com",
    });
  });

  it("rejects missing origin headers", () => {
    const result = validateStrictAdminOrigin({
      requestUrl: "https://zakrom.app/api/admin/users/123/credits",
      originHeader: null,
    });

    expect(result).toEqual({
      ok: false,
      code: "ORIGIN_REQUIRED",
      message: "Origin basligi zorunludur.",
    });
  });

  it("rejects cross-origin admin mutations", () => {
    const result = validateStrictAdminOrigin({
      requestUrl: "https://zakrom.app/api/admin/users/123/credits",
      originHeader: "https://evil.example",
      secFetchSiteHeader: "cross-site",
    });

    expect(result).toEqual({
      ok: false,
      code: "CROSS_ORIGIN_BLOCKED",
      message: "Sadece same-origin isteklerine izin verilir.",
    });
  });

  it("accepts matching csrf tokens", () => {
    expect(
      validateAdminCsrfToken({
        cookieToken: "csrf-123",
        headerToken: "csrf-123",
      })
    ).toEqual({ ok: true });
  });

  it("rejects missing or mismatched csrf tokens", () => {
    expect(
      validateAdminCsrfToken({
        cookieToken: "csrf-123",
        headerToken: "",
      })
    ).toEqual({
      ok: false,
      code: "CSRF_TOKEN_REQUIRED",
      message: "CSRF dogrulamasi basarisiz.",
    });

    expect(
      validateAdminCsrfToken({
        cookieToken: "csrf-123",
        headerToken: "csrf-999",
      })
    ).toEqual({
      ok: false,
      code: "CSRF_TOKEN_MISMATCH",
      message: "CSRF token eslesmiyor.",
    });
  });

  it("identifies critical admin mutation routes", () => {
    expect(resolveAdminCriticalMutationAction("/api/admin/users/abc/ban", "POST")).toBe("user_ban");
    expect(resolveAdminCriticalMutationAction("/api/admin/users/abc/credits", "POST")).toBe("user_credits");
    expect(resolveAdminCriticalMutationAction("/api/admin/users/abc/role", "PUT")).toBe("role_change");
    expect(resolveAdminCriticalMutationAction("/api/admin/refunds/approve", "POST")).toBe("refund_mutation");
    expect(resolveAdminCriticalMutationAction("/api/admin/backups", "POST")).toBe("database_backup_manage");
    expect(resolveAdminCriticalMutationAction("/api/admin/backups/backup-1.json/download", "POST")).toBe(
      "database_backup_manage"
    );
    expect(resolveAdminCriticalMutationAction("/api/admin/cache", "DELETE")).toBeNull();
  });

  it("resolves capabilities through the centralized policy map", () => {
    expect(hasAdminCapability("SUPER_ADMIN", "manage_user_credits")).toBe(true);
    expect(hasAdminCapability("SUPER_ADMIN", "manage_database_backups")).toBe(true);
    expect(hasAdminCapability("USER", "manage_user_credits")).toBe(false);
    expect(isPrivilegedManagedRole("SUPER_ADMIN")).toBe(true);
    expect(isPrivilegedManagedRole("USER")).toBe(false);
  });
});
