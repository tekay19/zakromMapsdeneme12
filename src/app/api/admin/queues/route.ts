import { requireAdmin, adminErrorResponse } from "@/lib/auth/admin-guard";
import { Queue } from "bullmq";
import IORedis from "ioredis";

// Queue registry (similar to the ones in lib/queues)
const queues = [
    "search-tasks",
    "enrichment-tasks",
    "export-tasks",
    "visual-export-tasks",
    "webhooks"
];

let connection: IORedis | null = null;
const queueInstances: Record<string, Queue> = {};

function initQueues() {
    if (!connection) {
        connection = new IORedis(process.env.REDIS_URL || "redis://localhost:6379", {
            maxRetriesPerRequest: null,
            enableReadyCheck: false
        });

        for (const name of queues) {
            queueInstances[name] = new Queue(name, { connection });
        }
    }
}

export async function GET() {
    try {
        await requireAdmin();
        initQueues();

        const metrics = await Promise.all(
            queues.map(async (name) => {
                const q = queueInstances[name];
                const [waiting, active, completed, failed, delayed] = await Promise.all([
                    q.getWaitingCount(),
                    q.getActiveCount(),
                    q.getCompletedCount(),
                    q.getFailedCount(),
                    q.getDelayedCount()
                ]);

                return {
                    name,
                    waiting,
                    active,
                    completed,
                    failed,
                    delayed,
                    isPaused: await q.isPaused()
                };
            })
        );

        return Response.json({ queues: metrics });
    } catch (error) {
        return adminErrorResponse(error);
    }
}
