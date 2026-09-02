import { beforeEach, describe, expect, it, jest } from "@jest/globals";

let currentUser: any = null;

const prismaMock = {
  user: {
    findUnique: jest.fn(async () => (currentUser ? { ...currentUser } : null)),
  },
};

const verifyPasswordMock = jest.fn(async () => true);
const rateLimitMock = jest.fn(async () => ({ allowed: true, retryAfter: 60 }));
const verifyEmailOtpMock = jest.fn(async () => true);
const verifyTotpMock = jest.fn(() => true);
const verifyRecoveryCodeMock = jest.fn(async () => false);
const verifyLoginChallengeMock = jest.fn(async () => true);
const recordLoginChallengeFailureMock = jest.fn(async () => undefined);
const consumeLoginChallengeMock = jest.fn(async () => undefined);

jest.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
jest.mock("@/lib/auth/password", () => ({
  verifyPassword: (...args: any[]) => verifyPasswordMock(...args),
}));
jest.mock("@/lib/auth/rate-limit", () => ({
  rateLimit: (...args: any[]) => rateLimitMock(...args),
}));
jest.mock("@/lib/auth/email-otp", () => ({
  verifyEmailOtp: (...args: any[]) => verifyEmailOtpMock(...args),
}));
jest.mock("@/lib/auth/totp", () => ({
  verifyTotp: (...args: any[]) => verifyTotpMock(...args),
}));
jest.mock("@/lib/auth/encryption", () => ({
  decryptSecret: jest.fn(() => "totp-secret"),
}));
jest.mock("@/lib/auth/recovery-code", () => ({
  verifyRecoveryCode: (...args: any[]) => verifyRecoveryCodeMock(...args),
}));
jest.mock("@/lib/auth/login-challenge", () => ({
  verifyLoginChallenge: (...args: any[]) => verifyLoginChallengeMock(...args),
  recordLoginChallengeFailure: (...args: any[]) => recordLoginChallengeFailureMock(...args),
  consumeLoginChallenge: (...args: any[]) => consumeLoginChallengeMock(...args),
}));

import { authorizeCredentials } from "../authorize-credentials";

describe("authorizeCredentials (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.REQUIRE_2FA;
    delete process.env.REQUIRE_EMAIL_VERIFICATION;

    rateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 60 });
    verifyPasswordMock.mockResolvedValue(true);
    verifyEmailOtpMock.mockResolvedValue(true);
    verifyLoginChallengeMock.mockResolvedValue(true);

    currentUser = {
      id: "user-1",
      email: "user@example.com",
      name: "User",
      image: null,
      passwordHash: "hashed",
      emailVerified: new Date("2026-01-01T00:00:00.000Z"),
      twoFactorEmailEnabled: true,
      twoFactorTotpEnabled: false,
      totpSecretEnc: null,
      twoFactorEnabled: true,
      role: "USER",
      lockUntil: null,
    };
  });

  describe("OTP step", () => {
    it("rejects an OTP when no login challenge is presented, even if the OTP is valid", async () => {
      const result = await authorizeCredentials({
        email: "user@example.com",
        otp: "123456",
        otpMethod: "email",
      });

      expect(result).toBeNull();
      expect(verifyEmailOtpMock).not.toHaveBeenCalled();
    });

    it("rejects an OTP when the login challenge is invalid", async () => {
      verifyLoginChallengeMock.mockResolvedValueOnce(false);

      const result = await authorizeCredentials({
        email: "user@example.com",
        otp: "123456",
        otpMethod: "email",
        challenge: "bad-challenge",
      });

      expect(result).toBeNull();
      expect(verifyLoginChallengeMock).toHaveBeenCalledWith("user-1", "bad-challenge");
      expect(verifyEmailOtpMock).not.toHaveBeenCalled();
    });

    it("accepts a valid OTP with a valid challenge and consumes the challenge", async () => {
      const result = await authorizeCredentials({
        email: "user@example.com",
        otp: "123456",
        otpMethod: "email",
        challenge: "good-challenge",
      });

      expect(result).toEqual({ id: "user-1", email: "user@example.com", name: "User", image: null });
      expect(consumeLoginChallengeMock).toHaveBeenCalledWith("user-1");
    });

    it("records a challenge failure when the OTP is wrong", async () => {
      verifyEmailOtpMock.mockResolvedValueOnce(false);

      const result = await authorizeCredentials({
        email: "user@example.com",
        otp: "000000",
        otpMethod: "email",
        challenge: "good-challenge",
      });

      expect(result).toBeNull();
      expect(recordLoginChallengeFailureMock).toHaveBeenCalledWith("user-1");
      expect(consumeLoginChallengeMock).not.toHaveBeenCalled();
    });

    it("records a challenge failure when a TOTP code is wrong", async () => {
      currentUser.twoFactorTotpEnabled = true;
      currentUser.totpSecretEnc = "enc";
      verifyTotpMock.mockReturnValueOnce(false);

      const result = await authorizeCredentials({
        email: "user@example.com",
        otp: "000000",
        otpMethod: "totp",
        challenge: "good-challenge",
      });

      expect(result).toBeNull();
      expect(recordLoginChallengeFailureMock).toHaveBeenCalledWith("user-1");
    });
  });

  describe("password step", () => {
    beforeEach(() => {
      currentUser.twoFactorEmailEnabled = false;
      currentUser.twoFactorEnabled = false;
    });

    it("signs in a user without 2FA using a valid password", async () => {
      const result = await authorizeCredentials({ email: "user@example.com", password: "secret" });

      expect(result).toEqual({ id: "user-1", email: "user@example.com", name: "User", image: null });
    });

    it("rejects a locked account even with a valid password", async () => {
      currentUser.lockUntil = new Date(Date.now() + 60_000);

      const result = await authorizeCredentials({ email: "user@example.com", password: "secret" });

      expect(result).toBeNull();
      expect(verifyPasswordMock).not.toHaveBeenCalled();
    });

    it("rejects password attempts once the per-account rate limit is exhausted", async () => {
      rateLimitMock.mockResolvedValueOnce({ allowed: false, retryAfter: 30 });

      const result = await authorizeCredentials({ email: "user@example.com", password: "secret" });

      expect(result).toBeNull();
      expect(verifyPasswordMock).not.toHaveBeenCalled();
    });

    it("never completes a password-only sign-in for an account that requires 2FA", async () => {
      currentUser.twoFactorEmailEnabled = true;

      const result = await authorizeCredentials({ email: "user@example.com", password: "secret" });

      expect(result).toBeNull();
    });
  });
});
