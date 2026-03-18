import { headers } from "next/headers";
import { getClientIpFromHeaders } from "@/lib/security/anti-bot";

function resolveHeaders(input?: Request | Headers) {
    if (input instanceof Request) return input.headers;
    if (input && typeof (input as Headers).get === "function") return input as Headers;
    const headerStore = headers();
    return headerStore as unknown as Headers;
}

export function getClientId(input?: Request | Headers) {
    const headerStore = resolveHeaders(input);
    if (typeof headerStore.get !== "function") return "unknown";
    return getClientIpFromHeaders(headerStore) ?? "unknown";
}

export function getUserAgent(input?: Request | Headers) {
    const headerStore = resolveHeaders(input);
    if (typeof headerStore.get !== "function") return "unknown";
    return headerStore.get("user-agent") ?? "unknown";
}

export function getAppUrl() {
    return process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";
}
