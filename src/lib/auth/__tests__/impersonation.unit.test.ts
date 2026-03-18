import { describe, expect, it, jest } from "@jest/globals";

jest.mock("next-auth/jwt", () => ({
  encode: jest.fn(),
  decode: jest.fn(),
}));

import { isImpersonationSessionValid, type ImpersonationTokenPayload } from "@/lib/auth/impersonation";

const basePayload: ImpersonationTokenPayload = {
  sub: "user_2",
  adminUserId: "admin_1",
  adminRole: "SUPER_ADMIN",
  sessionNonce: "nonce_1",
  jwtValidFrom: 1_760_000_000,
  impersonationId: "imp_1",
  iat: 1_760_000_001,
  exp: 1_760_000_900,
};

describe("impersonation session binding", () => {
  it("accepts only the originating super admin session", () => {
    expect(
      isImpersonationSessionValid(basePayload, {
        userId: "admin_1",
        role: "SUPER_ADMIN",
        sessionNonce: "nonce_1",
        jwtValidFrom: 1_760_000_000,
      })
    ).toBe(true);
  });

  it("rejects role or session changes", () => {
    expect(
      isImpersonationSessionValid(basePayload, {
        userId: "admin_1",
        role: "USER",
        sessionNonce: "nonce_1",
        jwtValidFrom: 1_760_000_000,
      })
    ).toBe(false);

    expect(
      isImpersonationSessionValid(basePayload, {
        userId: "admin_1",
        role: "SUPER_ADMIN",
        sessionNonce: "nonce_2",
        jwtValidFrom: 1_760_000_000,
      })
    ).toBe(false);
  });
});
