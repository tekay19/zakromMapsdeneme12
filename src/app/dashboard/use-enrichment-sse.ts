import { useCallback, useEffect, useRef, useState } from "react";
import type { PlaceResult } from "@/lib/types";

export type EnrichmentProgressData = {
  totalTargets: number;
  processed: number;
  completed: number;
  failed: number;
  skipped: number;
  withEmail: number;
  unlocked: number;
  cost: number;
  startedAtMs?: number;
  updatedAtMs?: number;
};

export type EnrichmentSSEEvent =
  | { type: "enrichment_progress"; progress: EnrichmentProgressData }
  | { type: "enrichment_complete"; progress: EnrichmentProgressData }
  | { type: "enrichment_refund"; refundAmount: number; refundableCount: number; userId: string }
  | { type: "enrichment_cancelled"; refundAmount: number; refundedPlaces: number; progress: EnrichmentProgressData | null };

type PlaceUpdate = Partial<PlaceResult> & { place_id: string };

type SSECallbacks = {
  onPlaceUpdates: (updates: PlaceUpdate[]) => void;
  onProgressUpdate: (progress: EnrichmentProgressData) => void;
  onComplete: (progress: EnrichmentProgressData) => void;
  onRefund: (amount: number, count: number) => void;
  onCancelled: (refundAmount: number, refundedPlaces: number) => void;
};

function parsePositiveInt(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

export function useEnrichmentSSE(
  jobId: string | null,
  callbacks: SSECallbacks
) {
  const flushIntervalMs = parsePositiveInt(process.env.NEXT_PUBLIC_UNLOCK_SSE_BATCH_MS, 800);
  const [connected, setConnected] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const callbacksRef = useRef(callbacks);
  const placeUpdateBufferRef = useRef<PlaceUpdate[]>([]);
  useEffect(() => {
    callbacksRef.current = callbacks;
  }, [callbacks]);

  const flushPlaceUpdates = useCallback(() => {
    const pending = placeUpdateBufferRef.current;
    if (!pending.length) return;
    placeUpdateBufferRef.current = [];

    const byPlaceId = new Map<string, PlaceUpdate>();
    for (const update of pending) {
      if (!update?.place_id) continue;
      byPlaceId.set(update.place_id, { ...(byPlaceId.get(update.place_id) || {}), ...update });
    }
    const merged = Array.from(byPlaceId.values());
    if (merged.length > 0) {
      callbacksRef.current.onPlaceUpdates(merged);
    }
  }, []);

  const disconnect = useCallback(() => {
    flushPlaceUpdates();
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setConnected(false);
  }, [flushPlaceUpdates]);

  useEffect(() => {
    if (!jobId) {
      disconnect();
      return;
    }

    const es = new EventSource(`/api/stream-search?jobId=${encodeURIComponent(jobId)}`);
    eventSourceRef.current = es;
    const flushTimer = setInterval(flushPlaceUpdates, flushIntervalMs);

    es.onopen = () => {
      setConnected(true);
    };

    // Place-level update (individual email results)
    es.addEventListener("place_update", (event) => {
      try {
        const data = JSON.parse(event.data) as PlaceUpdate[];
        if (Array.isArray(data)) {
          placeUpdateBufferRef.current.push(...data);
        }
      } catch { /* ignore parse errors */ }
    });

    // Enrichment progress (aggregate: processed/total)
    es.addEventListener("enrichment_progress", (event) => {
      try {
        flushPlaceUpdates();
        const data = JSON.parse(event.data) as EnrichmentSSEEvent;
        if (data.type === "enrichment_progress" || data.type === "enrichment_complete") {
          callbacksRef.current.onProgressUpdate(data.progress);
          if (data.type === "enrichment_complete") {
            callbacksRef.current.onComplete(data.progress);
          }
        } else if (data.type === "enrichment_refund") {
          callbacksRef.current.onRefund(data.refundAmount, data.refundableCount);
        } else if (data.type === "enrichment_cancelled") {
          callbacksRef.current.onCancelled(data.refundAmount, data.refundedPlaces);
        }
      } catch { /* ignore parse errors */ }
    });

    es.onerror = () => {
      setConnected(false);
      // EventSource auto-reconnects, no manual retry needed
    };

    return () => {
      clearInterval(flushTimer);
      flushPlaceUpdates();
      es.close();
      eventSourceRef.current = null;
      setConnected(false);
    };
  }, [jobId, disconnect, flushIntervalMs, flushPlaceUpdates]);

  return { connected, disconnect };
}
