import type { PlaceResult } from "@/lib/types";

function comparablePlaceValue(place: Partial<PlaceResult> | undefined) {
  if (!place) return null;
  return JSON.stringify({
    emailUnlocked: place.emailUnlocked,
    emails: place.emails || [],
    maskedEmails: place.maskedEmails || [],
    emailCount: typeof place.emailCount === "number" ? place.emailCount : 0,
    scrapeStatus: place.scrapeStatus || "",
    scrapeFailureCode: place.scrapeFailureCode || "",
    website: place.website || "",
    phones: place.phones || [],
    socials: place.socials || {},
  });
}

export function mergePlaces(current: PlaceResult[], updates: Partial<PlaceResult>[]) {
  const byId = new Map<string, PlaceResult>();
  for (const place of current) {
    byId.set(place.place_id, place);
  }

  for (const update of updates) {
    const placeId = update.place_id;
    if (!placeId) continue;
    const previous = byId.get(placeId);
    byId.set(placeId, { ...(previous || ({ place_id: placeId, name: "" } as PlaceResult)), ...(update as PlaceResult) });
  }

  const merged: PlaceResult[] = [];
  const seen = new Set<string>();
  for (const place of current) {
    const next = byId.get(place.place_id);
    if (!next) continue;
    merged.push(next);
    seen.add(place.place_id);
  }

  for (const [placeId, value] of byId.entries()) {
    if (seen.has(placeId)) continue;
    merged.push(value);
  }

  return merged;
}

export function mergePlacesWithChangedIds(current: PlaceResult[], updates: Partial<PlaceResult>[]) {
  const merged = mergePlaces(current, updates);
  const beforeById = new Map(current.map((place) => [place.place_id, place]));
  const afterById = new Map(merged.map((place) => [place.place_id, place]));
  const changedIds: string[] = [];
  const seen = new Set<string>();

  for (const update of updates) {
    const placeId = update.place_id;
    if (!placeId || seen.has(placeId)) continue;
    seen.add(placeId);

    const before = comparablePlaceValue(beforeById.get(placeId));
    const after = comparablePlaceValue(afterById.get(placeId));
    if (before !== after) {
      changedIds.push(placeId);
    }
  }

  return { merged, changedIds };
}

export function resolveVisiblePhone(place: Pick<PlaceResult, "formatted_phone_number" | "phones">): string | null {
  const direct = (place.formatted_phone_number || "").trim();
  if (direct) return direct;
  if (Array.isArray(place.phones)) {
    const fallback = place.phones.find((value) => typeof value === "string" && value.trim().length > 0);
    if (fallback) {
      return fallback.trim();
    }
  }
  return null;
}
