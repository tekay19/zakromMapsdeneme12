import { describe, expect, it } from "@jest/globals";

import { getAdminCapabilities, hasAdminCapability } from "@/lib/admin/access";

describe("admin access policy", () => {
  it("grants refund and audit export capabilities only to super admins", () => {
    expect(getAdminCapabilities("USER")).toEqual([]);
    expect(hasAdminCapability("USER", "manage_refunds")).toBe(false);
    expect(hasAdminCapability("USER", "export_audit_log")).toBe(false);

    expect(hasAdminCapability("SUPER_ADMIN", "manage_refunds")).toBe(true);
    expect(hasAdminCapability("SUPER_ADMIN", "export_audit_log")).toBe(true);
    expect(hasAdminCapability("SUPER_ADMIN", "manage_background_queues")).toBe(true);
  });
});
