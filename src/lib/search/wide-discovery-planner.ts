import type { DistrictCandidate } from "@/lib/search/district-expander";

export type WideDiscoveryTask = {
  district: DistrictCandidate;
  city: string;
  keyword: string;
};

function normalizeText(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("tr-TR")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizeWideDiscoveryVariants(args: {
  keyword: string;
  variants?: string[];
  maxAdditional?: number;
}) {
  const keyword = (args.keyword || "").trim();
  const normalizedKeyword = normalizeText(keyword);
  const maxAdditional = Math.max(0, Math.floor(args.maxAdditional ?? 3));
  const out: string[] = [];
  const seen = new Set<string>(normalizedKeyword ? [normalizedKeyword] : []);

  for (const raw of args.variants || []) {
    const next = (raw || "").trim();
    if (!next) continue;
    const normalized = normalizeText(next);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(next);
    if (out.length >= maxAdditional) break;
  }

  return out;
}

export function buildWideDiscoveryPlan(args: {
  districts: DistrictCandidate[];
  keyword: string;
  variants?: string[];
  maxAdditionalVariants?: number;
  variantDistrictCount?: number;
}) {
  const keyword = (args.keyword || "").trim();
  if (!keyword) return [];
  if (!Array.isArray(args.districts) || args.districts.length === 0) return [];

  const variants = normalizeWideDiscoveryVariants({
    keyword,
    variants: args.variants,
    maxAdditional: args.maxAdditionalVariants ?? 3,
  });
  const variantDistrictCount = Math.max(0, Math.floor(args.variantDistrictCount ?? 2));

  const tasks: WideDiscoveryTask[] = [];
  const taskSeen = new Set<string>();

  const pushTask = (district: DistrictCandidate, nextKeyword: string) => {
    const city = district.queryCity;
    const key = `${normalizeText(city)}::${normalizeText(nextKeyword)}`;
    if (taskSeen.has(key)) return;
    taskSeen.add(key);
    tasks.push({
      district,
      city,
      keyword: nextKeyword.trim(),
    });
  };

  for (const district of args.districts) {
    pushTask(district, keyword);
  }

  const limitedDistrictsForVariants = args.districts.slice(0, variantDistrictCount);
  for (const district of limitedDistrictsForVariants) {
    for (const variant of variants) {
      pushTask(district, variant);
    }
  }

  return tasks;
}
