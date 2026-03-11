import type { EmailEvidenceMap, EmailEvidenceSource } from "@/lib/scraper/providers/types";

const ALLOWED_EVIDENCE_SOURCES = new Set<EmailEvidenceSource>([
    "json_ld",
    "mailto",
    "visible_text",
    "obfuscated_text",
    "cloudflare_cfemail",
    "script_concat",
    "contact_page_bonus",
]);

export function sanitizeEmails(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const out = new Set<string>();
    for (const item of value) {
        if (typeof item !== "string") continue;
        const clean = item.trim().toLowerCase();
        if (!clean) continue;
        out.add(clean);
    }
    return Array.from(out);
}

export function sanitizeSocials(value: unknown): Record<string, string> {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out: Record<string, string> = {};
    for (const [key, val] of Object.entries(value)) {
        if (typeof val === "string" && val.trim().length > 0) {
            out[key] = val.trim();
        }
    }
    return out;
}

export function sanitizeEmailEvidence(value: unknown): EmailEvidenceMap {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const out: EmailEvidenceMap = {};

    for (const [email, sources] of Object.entries(value)) {
        if (!Array.isArray(sources)) continue;
        const normalizedSources = Array.from(
            new Set(
                sources
                    .filter((s): s is string => typeof s === "string")
                    .map((s) => s.trim().toLowerCase())
                    .filter((s): s is EmailEvidenceSource =>
                        ALLOWED_EVIDENCE_SOURCES.has(s as EmailEvidenceSource)
                    )
            )
        );
        if (normalizedSources.length > 0) out[email.toLowerCase()] = normalizedSources;
    }

    return out;
}

export function sanitizeDiagnostics(
    value: unknown
): Record<string, unknown> | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return undefined;
    return value as Record<string, unknown>;
}

export function toNumber(value: unknown, fallback = 0): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}
