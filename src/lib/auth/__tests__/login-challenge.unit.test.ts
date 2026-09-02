import { beforeEach, describe, expect, it, jest } from "@jest/globals";

const store = new Map<string, string>();

const redisMock = {
  set: jest.fn(async (key: string, value: string) => {
    store.set(key, value);
    return "OK";
  }),
  get: jest.fn(async (key: string) => store.get(key) ?? null),
  del: jest.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
};

jest.mock("@/lib/redis", () => ({
  redis: redisMock,
}));

async function loadModule() {
  return import("../login-challenge");
}

describe("login challenge (unit)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
    store.clear();
  });

  it("issues a challenge that verifies for the same user", async () => {
    const { issueLoginChallenge, verifyLoginChallenge } = await loadModule();

    const token = await issueLoginChallenge("user-1");

    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThanOrEqual(32);
    await expect(verifyLoginChallenge("user-1", token)).resolves.toBe(true);
  });

  it("rejects a wrong token, a token for another user and a missing challenge", async () => {
    const { issueLoginChallenge, verifyLoginChallenge } = await loadModule();

    const token = await issueLoginChallenge("user-1");

    await expect(verifyLoginChallenge("user-1", "not-the-token")).resolves.toBe(false);
    await expect(verifyLoginChallenge("user-2", token)).resolves.toBe(false);
    await expect(verifyLoginChallenge("user-1", "")).resolves.toBe(false);
  });

  it("invalidates the challenge after the maximum number of failed attempts", async () => {
    const {
      issueLoginChallenge,
      verifyLoginChallenge,
      recordLoginChallengeFailure,
      LOGIN_CHALLENGE_MAX_ATTEMPTS,
    } = await loadModule();

    const token = await issueLoginChallenge("user-1");

    for (let i = 0; i < LOGIN_CHALLENGE_MAX_ATTEMPTS - 1; i += 1) {
      await recordLoginChallengeFailure("user-1");
      await expect(verifyLoginChallenge("user-1", token)).resolves.toBe(true);
    }

    await recordLoginChallengeFailure("user-1");
    await expect(verifyLoginChallenge("user-1", token)).resolves.toBe(false);
  });

  it("consuming a challenge makes it unusable", async () => {
    const { issueLoginChallenge, verifyLoginChallenge, consumeLoginChallenge } = await loadModule();

    const token = await issueLoginChallenge("user-1");
    await consumeLoginChallenge("user-1");

    await expect(verifyLoginChallenge("user-1", token)).resolves.toBe(false);
  });

  it("fails closed when redis is unavailable", async () => {
    const { verifyLoginChallenge } = await loadModule();
    redisMock.get.mockRejectedValueOnce(new Error("redis down"));

    await expect(verifyLoginChallenge("user-1", "anything")).resolves.toBe(false);
  });
});
