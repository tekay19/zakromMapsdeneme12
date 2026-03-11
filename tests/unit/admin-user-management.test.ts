jest.mock("server-only", () => ({}));

import { parseAdminCreateUserInput } from "@/lib/admin/user-management";

describe("parseAdminCreateUserInput", () => {
  const previousSuperAdmins = process.env.SUPER_ADMIN_EMAILS;

  beforeEach(() => {
    process.env.SUPER_ADMIN_EMAILS = "boss@example.com";
  });

  afterAll(() => {
    process.env.SUPER_ADMIN_EMAILS = previousSuperAdmins;
  });

  it("normalizes valid input and assigns plan default credits", () => {
    const result = parseAdminCreateUserInput(
      {
        name: "  Demo User  ",
        email: " Demo@Example.com ",
        password: "Password123!",
        subscriptionTier: "PRO",
      },
      "SUPER_ADMIN"
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.data).toMatchObject({
      name: "Demo User",
      email: "demo@example.com",
      subscriptionTier: "PRO",
      credits: 2500,
      role: "USER",
    });
  });

  it("rejects weak passwords", () => {
    const result = parseAdminCreateUserInput(
      {
        email: "demo@example.com",
        password: "weakpass",
      },
      "SUPER_ADMIN"
    );

    expect(result).toEqual({
      ok: false,
      message: "Sifre en az 10 karakter olmali; buyuk harf, kucuk harf, rakam ve sembol icermelidir.",
    });
  });

  it("blocks super admin assignment for emails outside the allowlist", () => {
    const result = parseAdminCreateUserInput(
      {
        email: "not-allowed@example.com",
        password: "Password123!",
        role: "SUPER_ADMIN",
      },
      "SUPER_ADMIN"
    );

    expect(result).toEqual({
      ok: false,
      message: "Bu e-posta SUPER_ADMIN olamaz. SUPER_ADMIN_EMAILS listesine ekleyin.",
    });
  });
});
