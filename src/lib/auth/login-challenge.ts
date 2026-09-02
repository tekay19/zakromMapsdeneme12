import { timingSafeEqual } from "crypto";

import { redis } from "@/lib/redis";
import { generateToken, hashToken } from "@/lib/auth/tokens";

/**
 * A login challenge binds the password step of the login flow to the OTP step.
 *
 * `/api/auth/login` issues a challenge only after the password was verified;
 * the credentials provider refuses to accept an OTP unless a valid challenge for
 * that user is presented. This makes the second factor unreachable without the
 * first one — regardless of which endpoint (custom route or the native NextAuth
 * callback) the OTP arrives through — and caps the number of OTP guesses per
 * password-verified login.
 */

export const LOGIN_CHALLENGE_MAX_ATTEMPTS = 5;
export const LOGIN_CHALLENGE_TTL_MS = 10 * 60 * 1000;

type StoredChallenge = {
    tokenHash: string;
    attempts: number;
};

function challengeKey(userId: string) {
    return `login:challenge:${userId}`;
}

async function readChallenge(userId: string): Promise<StoredChallenge | null> {
    const raw = await redis.get(challengeKey(userId));
    if (!raw) return null;

    try {
        const parsed = JSON.parse(raw) as Partial<StoredChallenge>;
        if (typeof parsed.tokenHash !== "string") return null;
        return { tokenHash: parsed.tokenHash, attempts: Number(parsed.attempts) || 0 };
    } catch {
        return null;
    }
}

export async function issueLoginChallenge(userId: string): Promise<string> {
    const { token, tokenHash } = generateToken();
    const stored: StoredChallenge = { tokenHash, attempts: 0 };
    await redis.set(challengeKey(userId), JSON.stringify(stored), "PX", LOGIN_CHALLENGE_TTL_MS);
    return token;
}

export async function verifyLoginChallenge(userId: string, token: unknown): Promise<boolean> {
    if (typeof token !== "string" || token.length === 0) return false;

    try {
        const stored = await readChallenge(userId);
        if (!stored) return false;
        if (stored.attempts >= LOGIN_CHALLENGE_MAX_ATTEMPTS) return false;

        const expected = Buffer.from(stored.tokenHash, "hex");
        const actual = Buffer.from(hashToken(token), "hex");
        return expected.length === actual.length && timingSafeEqual(expected, actual);
    } catch {
        // Fail closed: without the challenge store we cannot prove the password step happened.
        return false;
    }
}

export async function recordLoginChallengeFailure(userId: string): Promise<void> {
    try {
        const stored = await readChallenge(userId);
        if (!stored) return;

        const attempts = stored.attempts + 1;
        if (attempts >= LOGIN_CHALLENGE_MAX_ATTEMPTS) {
            await redis.del(challengeKey(userId));
            return;
        }

        await redis.set(
            challengeKey(userId),
            JSON.stringify({ ...stored, attempts } satisfies StoredChallenge),
            "KEEPTTL"
        );
    } catch {
        // Best effort; verification already fails closed when the store is unreachable.
    }
}

export async function consumeLoginChallenge(userId: string): Promise<void> {
    try {
        await redis.del(challengeKey(userId));
    } catch {
        // The challenge expires on its own; nothing else to do.
    }
}
