import { redis } from "@/lib/redis";

function parsePositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}

export const WORKER_HEARTBEAT_KEY = process.env.WORKER_HEARTBEAT_KEY || "worker:heartbeat:main";
export const WORKER_HEARTBEAT_TTL_MS = parsePositiveInt(process.env.WORKER_HEARTBEAT_TTL_MS, 15000);

export async function assertWorkerOnline() {
    const raw = await redis.get(WORKER_HEARTBEAT_KEY);
    if (!raw) {
        throw new Error("Arka plan işlem servisi şu an erişilemiyor.");
    }
    try {
        const parsed = JSON.parse(raw);
        const ts = typeof parsed.ts === "string" ? new Date(parsed.ts).getTime()
                 : typeof parsed.ts === "number" ? parsed.ts : NaN;
        if (Number.isFinite(ts)) {
            const ageMs = Date.now() - ts;
            const maxAgeMs = WORKER_HEARTBEAT_TTL_MS * 2;
            if (ageMs > maxAgeMs) {
                throw new Error(
                    `Arka plan işlem servisi yanıt vermiyor (son sinyal ${Math.round(ageMs / 1000)}s önce).`
                );
            }
        }
    } catch (e) {
        if ((e as Error).message.includes("yanıt vermiyor")) throw e;
        // Parse error — key exists, TTL safety net is sufficient
    }
}
