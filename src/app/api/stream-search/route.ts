
import { redis } from '@/lib/redis';
import { NextRequest } from 'next/server';
import { auth } from "@/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parsePositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}

function sseMetricsKey() {
    const day = new Date().toISOString().slice(0, 10);
    return `sse:metrics:${day}`;
}

async function recordSseMetric(field: string, value = 1) {
    try {
        const key = sseMetricsKey();
        await redis.hincrby(key, field, value);
        await redis.expire(key, 60 * 60 * 24 * 45);
    } catch {
        // non-blocking
    }
}

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const jobId = searchParams.get('jobId');

    if (!jobId) {
        return new Response('Job ID is required', { status: 400 });
    }

    const session = await auth();
    if (!session?.user?.id) {
        return new Response("Unauthorized", { status: 401 });
    }
    const owner = await redis.get(`job:${jobId}:userId`);
    if (owner && owner !== session.user.id) {
        return new Response("Forbidden", { status: 403 });
    }
    // If the owner key is missing, be strict in production.
    if (!owner && process.env.NODE_ENV === "production") {
        return new Response("Not found", { status: 404 });
    }

    const sseGuardEnabled = process.env.SSE_GUARD_ENABLED !== "false";
    const maxConnectionsPerUser = parsePositiveInt(process.env.SSE_MAX_CONNECTIONS_PER_USER, 3);
    const idleTimeoutMs = parsePositiveInt(process.env.SSE_IDLE_TIMEOUT_MS, 600000);
    const connectionTtlSec = Math.max(60, parsePositiveInt(process.env.SSE_CONNECTION_TTL_SEC, 600));
    const connectionKey = `sse:user:${session.user.id}:connections`;

    let countedConnection = false;
    if (sseGuardEnabled) {
        const current = await redis.incr(connectionKey);
        countedConnection = true;
        if (current === 1) {
            await redis.expire(connectionKey, connectionTtlSec).catch(() => { });
        }
        if (current > maxConnectionsPerUser) {
            await redis.decr(connectionKey).catch(() => { });
            await recordSseMetric("sse.blocked", 1);
            return new Response("Too many SSE connections", {
                status: 429,
                headers: { "Retry-After": "15" },
            });
        }
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
        async start(controller) {
            const subscriber = redis.duplicate();
            let cleanedUp = false;
            let idleTimer: ReturnType<typeof setTimeout> | null = null;

            // Subscribe to both place-level updates AND enrichment progress events
            await subscriber.subscribe(
                `search:updates:${jobId}`,
                `enrich:progress:${jobId}`
            );

            const cleanup = async () => {
                if (cleanedUp) return;
                cleanedUp = true;
                if (idleTimer) clearTimeout(idleTimer);
                try {
                    await subscriber.unsubscribe(
                        `search:updates:${jobId}`,
                        `enrich:progress:${jobId}`
                    );
                } catch { }
                subscriber.quit().catch(() => { });
                if (countedConnection) {
                    await redis.decr(connectionKey).catch(() => { });
                }
                await recordSseMetric("sse.closed", 1);
            };

            const resetIdleTimer = () => {
                if (!sseGuardEnabled) return;
                if (idleTimer) clearTimeout(idleTimer);
                idleTimer = setTimeout(async () => {
                    await recordSseMetric("sse.idle_timeout", 1);
                    try {
                        controller.enqueue(encoder.encode("event: timeout\ndata: {\"type\":\"idle_timeout\"}\n\n"));
                    } catch { }
                    try {
                        controller.close();
                    } catch { }
                    await cleanup();
                }, idleTimeoutMs);
            };

            const onMessage = (channel: string, message: string) => {
                if (channel === `search:updates:${jobId}`) {
                    // Place-level enrichment result (emails, socials, etc.)
                    const data = `event: place_update\ndata: ${message}\n\n`;
                    controller.enqueue(encoder.encode(data));
                    resetIdleTimer();
                } else if (channel === `enrich:progress:${jobId}`) {
                    // Aggregate progress event (processed/total, ETA data, refund)
                    const data = `event: enrichment_progress\ndata: ${message}\n\n`;
                    controller.enqueue(encoder.encode(data));
                    resetIdleTimer();
                }
            };

            subscriber.on('message', onMessage);
            subscriber.on('error', () => {
                void recordSseMetric("sse.fail", 1);
            });

            // Send initial ping
            controller.enqueue(encoder.encode(': connected\n\n'));
            await recordSseMetric("sse.open", 1);
            resetIdleTimer();

            // Heartbeat every 15s to keep connection alive through proxies
            const heartbeat = setInterval(() => {
                try {
                    controller.enqueue(encoder.encode(': heartbeat\n\n'));
                    resetIdleTimer(); // Keep idle timer alive as long as heartbeat runs
                } catch {
                    clearInterval(heartbeat);
                }
            }, 15_000);

            // Clean up on close
            request.signal.addEventListener('abort', async () => {
                clearInterval(heartbeat);
                await cleanup();
            });
        }
    });

    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no',
        },
    });
}
