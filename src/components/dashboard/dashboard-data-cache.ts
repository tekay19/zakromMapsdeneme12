export type DashboardCacheGetOptions<T> = {
    force?: boolean;
    isValid?: (cached: T) => boolean;
};

type CacheEntry<T> = {
    value?: T;
    updatedAt: number;
    inflight?: Promise<T>;
};

export class DashboardDataCache {
    private readonly ttlMs: number;
    private readonly store = new Map<string, CacheEntry<unknown>>();

    constructor(ttlMs: number) {
        this.ttlMs = ttlMs;
    }

    async get<T>(key: string, fetcher: () => Promise<T>, options?: DashboardCacheGetOptions<T>): Promise<T> {
        const entry = this.getEntry<T>(key);
        const force = Boolean(options?.force);
        const stillValid = entry.value !== undefined && (!options?.isValid || options.isValid(entry.value));
        const stale = Date.now() - entry.updatedAt > this.ttlMs;

        if (!force && stillValid && !stale) {
            return entry.value as T;
        }

        if (entry.inflight) {
            return entry.inflight;
        }

        const inflight = fetcher()
            .then((result) => {
                entry.value = result;
                entry.updatedAt = Date.now();
                return result;
            })
            .finally(() => {
                entry.inflight = undefined;
            });

        entry.inflight = inflight;
        return inflight;
    }

    invalidate(keys?: string[]) {
        if (!keys?.length) {
            this.store.clear();
            return;
        }
        for (const key of keys) {
            this.store.delete(key);
        }
    }

    private getEntry<T>(key: string): CacheEntry<T> {
        const existing = this.store.get(key);
        if (existing) return existing as CacheEntry<T>;

        const fresh: CacheEntry<T> = { updatedAt: 0 };
        this.store.set(key, fresh as CacheEntry<unknown>);
        return fresh;
    }
}

export function parsePositiveInt(value: string | undefined, fallback: number) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.floor(parsed);
}
