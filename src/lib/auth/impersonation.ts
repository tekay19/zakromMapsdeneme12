import { encode, decode } from "next-auth/jwt";

export const IMPERSONATION_COOKIE_NAME = "__Secure-zakrom.impersonation";
// Fallback array in case __Secure breaks in some local setups
export const IMPERSONATION_COOKIE_ALIASES = [
    IMPERSONATION_COOKIE_NAME,
    "zakrom.impersonation"
];

export async function createImpersonationToken(adminId: string, targetUserId: string) {
    const payload = {
        sub: targetUserId,
        impersonatedBy: adminId,
        impersonationId: `imp_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour expiry
    };

    const token = await encode({
        token: payload,
        secret: process.env.AUTH_SECRET || "",
        salt: IMPERSONATION_COOKIE_NAME,
    });

    return token;
}

export async function verifyImpersonationToken(tokenStr: string) {
    try {
        const decoded = await decode({
            token: tokenStr,
            secret: process.env.AUTH_SECRET || "",
            salt: IMPERSONATION_COOKIE_NAME,
        });

        if (decoded && decoded.sub && decoded.impersonatedBy) {
            // Check token expiration
            if (decoded.exp && typeof decoded.exp === "number") {
                if (decoded.exp < Math.floor(Date.now() / 1000)) {
                    return null; // Token expired
                }
            }
            return decoded;
        }
        return null;
    } catch {
        return null;
    }
}
