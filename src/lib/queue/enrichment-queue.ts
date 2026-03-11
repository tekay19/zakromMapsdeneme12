
import { Queue } from 'bullmq';
import { redisConnection } from './config';

const QUEUE_NAME = 'enrichment-jobs';

export const enrichmentQueue = new Queue(QUEUE_NAME, {
    connection: redisConnection,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: 'exponential',
            delay: 2000,
        },
        removeOnComplete: true, // Keep cleaner Redis
        removeOnFail: 5,       // Keep last 5 failures for debug
    },
});

export async function addEnrichmentJob(data: { placeId: string; website?: string; name: string; address: string; jobId?: string }) {
    // Scope dedupe by unlock job to prevent stale failed jobs from blocking re-enqueue.
    const scopedJobId = data.jobId
        ? `enrich:${data.jobId}:${data.placeId}`
        : `enrich:adhoc:${Date.now()}:${Math.random().toString(36).slice(2, 8)}:${data.placeId}`;
    const job = await enrichmentQueue.add('enrich-place', data, { jobId: scopedJobId });
    return job.id;
}
