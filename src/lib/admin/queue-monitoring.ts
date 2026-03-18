import "server-only";

import type { Queue } from "bullmq";

import { enrichmentQueue } from "@/lib/queue/enrichment-queue";
import { exportQueue } from "@/lib/queue/export-queue";
import { getSearchQueue } from "@/lib/queue/search-queue";
import { visualExportQueue } from "@/lib/queue/visual-export-queue";

export type AdminQueueMetric = {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  isPaused: boolean;
};

type QueueMetricCache = {
  expiresAt: number;
  value: AdminQueueMetric[] | null;
  pending: Promise<AdminQueueMetric[]> | null;
};

const ADMIN_QUEUE_METRICS_CACHE_TTL_MS = Math.max(
  1_000,
  Number(process.env.ADMIN_QUEUE_METRICS_CACHE_TTL_MS || 5_000)
);

const globalForAdminQueueMetrics = global as typeof globalThis & {
  __adminQueueMetricCache?: QueueMetricCache;
};

function getQueueMetricCache(): QueueMetricCache {
  if (!globalForAdminQueueMetrics.__adminQueueMetricCache) {
    globalForAdminQueueMetrics.__adminQueueMetricCache = {
      expiresAt: 0,
      value: null,
      pending: null,
    };
  }

  return globalForAdminQueueMetrics.__adminQueueMetricCache;
}

function getAdminQueues(): Queue[] {
  return [getSearchQueue(), enrichmentQueue, exportQueue, visualExportQueue];
}

async function readSingleQueueMetric(queue: Queue): Promise<AdminQueueMetric> {
  const [waiting, active, completed, failed, delayed, isPaused] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount(),
    queue.isPaused(),
  ]);

  return {
    name: queue.name,
    waiting,
    active,
    completed,
    failed,
    delayed,
    isPaused,
  };
}

export async function readAdminQueueMetrics() {
  const cache = getQueueMetricCache();
  const now = Date.now();

  if (cache.value && cache.expiresAt > now) {
    return cache.value;
  }

  if (cache.pending) {
    return cache.pending;
  }

  cache.pending = Promise.all(getAdminQueues().map((queue) => readSingleQueueMetric(queue)))
    .then((metrics) => {
      cache.value = metrics;
      cache.expiresAt = Date.now() + ADMIN_QUEUE_METRICS_CACHE_TTL_MS;
      return metrics;
    })
    .finally(() => {
      cache.pending = null;
    });

  return cache.pending;
}
