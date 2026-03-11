import { buildGlobalSearchCacheKey, normalizeSearchInput } from "@/lib/search/cache-key";
import {
  extractCountFromSearchReportSnapshot,
  normalizeSearchResultsPayload,
} from "@/lib/search/history-results";

export type HistoryCountResolvedFrom =
  | "p1_cache"
  | "deep_list_cache"
  | "deep_query_index"
  | "search_report"
  | "none";

export type SearchHistoryCountTarget = {
  id: string;
  userId: string;
  city: string;
  keyword: string;
};

export type SearchCacheRow = {
  results: unknown;
  expiresAt: Date;
};

export type HistoryCountResolverDeps = {
  redisGet: (key: string) => Promise<string | null>;
  findSearchCacheByKey: (key: string) => Promise<SearchCacheRow | null>;
  findSearchReportSnapshotByHistoryId: (historyId: string) => Promise<unknown | null>;
  findDeepQueryIndexByKey?: (key: string) => Promise<{ placeIds: unknown; expiresAt: Date } | null>;
  now?: () => Date;
};

function parseJson(raw: string | null): unknown | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function buildP1CacheCandidates(target: SearchHistoryCountTarget) {
  const normalizedCity = normalizeSearchInput(target.city);
  const normalizedKeyword = normalizeSearchInput(target.keyword);

  return Array.from(
    new Set([
      buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: true }),
      buildGlobalSearchCacheKey({ normalizedCity, normalizedKeyword, deepSearch: false }),
      `search:global:${normalizedCity}:${normalizedKeyword}:deep:p1`,
      `search:global:${normalizedCity}:${normalizedKeyword}:std:p1`,
      `search:${target.userId}:${normalizedCity}:${normalizedKeyword}:deep:p1`,
      `search:${target.userId}:${normalizedCity}:${normalizedKeyword}:std:p1`,
    ])
  );
}

function deepListDataKey(target: SearchHistoryCountTarget) {
  const normalizedCity = normalizeSearchInput(target.city);
  const normalizedKeyword = normalizeSearchInput(target.keyword);
  return `search:list:data:global:${normalizedCity}:${normalizedKeyword}`;
}

function deepQueryIndexKey(target: SearchHistoryCountTarget) {
  const normalizedCity = normalizeSearchInput(target.city);
  const normalizedKeyword = normalizeSearchInput(target.keyword);
  return `search:deep:index:global:${normalizedCity}:${normalizedKeyword}`;
}

function countFromPayload(payload: unknown) {
  const normalized = normalizeSearchResultsPayload(payload);
  return normalized.places.length;
}

export async function resolveSearchHistoryResultCount(
  target: SearchHistoryCountTarget,
  deps: HistoryCountResolverDeps
): Promise<{ count: number | null; resolvedFrom: HistoryCountResolvedFrom }> {
  const now = deps.now ? deps.now() : new Date();

  for (const key of buildP1CacheCandidates(target)) {
    const redisPayload = parseJson(await deps.redisGet(key));
    if (redisPayload) {
      const count = countFromPayload(redisPayload);
      if (count > 0) return { count, resolvedFrom: "p1_cache" };
    }

    const dbCache = await deps.findSearchCacheByKey(key);
    if (dbCache && dbCache.expiresAt > now) {
      const count = countFromPayload(dbCache.results);
      if (count > 0) return { count, resolvedFrom: "p1_cache" };
    }
  }

  const deepKey = deepListDataKey(target);
  const deepRedisPayload = parseJson(await deps.redisGet(deepKey));
  if (deepRedisPayload) {
    const count = countFromPayload(deepRedisPayload);
    if (count > 0) return { count, resolvedFrom: "deep_list_cache" };
  }

  const deepDbCache = await deps.findSearchCacheByKey(deepKey);
  if (deepDbCache && deepDbCache.expiresAt > now) {
    const count = countFromPayload(deepDbCache.results);
    if (count > 0) return { count, resolvedFrom: "deep_list_cache" };
  }

  if (deps.findDeepQueryIndexByKey) {
    const deepIndex = await deps.findDeepQueryIndexByKey(deepQueryIndexKey(target));
    if (deepIndex && deepIndex.expiresAt > now && Array.isArray(deepIndex.placeIds)) {
      const count = deepIndex.placeIds.filter((v) => typeof v === "string").length;
      if (count > 0) return { count, resolvedFrom: "deep_query_index" };
    }
  }

  const snapshot = await deps.findSearchReportSnapshotByHistoryId(target.id);
  const snapshotCount = extractCountFromSearchReportSnapshot(snapshot);
  if (snapshotCount && snapshotCount > 0) {
    return { count: snapshotCount, resolvedFrom: "search_report" };
  }

  return { count: null, resolvedFrom: "none" };
}
