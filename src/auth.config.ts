import type { NextAuthConfig } from "next-auth";

export default {
    providers: [],
    trustHost: true,
    session: { strategy: "jwt" }, // Optimized for high scalability (thousands of users)
    callbacks: {
        authorized({ auth, request: { nextUrl } }) {
            const isLoggedIn = !!auth?.user;
            const isProtected = /^\/(dashboard|search|analytics)(\/|$)/.test(nextUrl.pathname);

            if (isProtected) {
                if (isLoggedIn) return true;
                return false; // Redirect to unauthenticated
            }
            return true;
        },
    },
} satisfies NextAuthConfig;
