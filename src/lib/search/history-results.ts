import type { PlaceResult } from "@/lib/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function toPlaceArray(value: unknown): PlaceResult[] | null {
  if (!Array.isArray(value)) return null;
  return value as PlaceResult[];
}

function toPositiveInt(value: unknown): number | undefined {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return Math.floor(n);
}

export function extractPlaces(payload: unknown): PlaceResult[] | null {
  const directArray = toPlaceArray(payload);
  if (directArray) return directArray;

  const obj = asRecord(payload);
  if (!obj) return null;

  const fromPlaces = toPlaceArray(obj.places);
  if (fromPlaces) return fromPlaces;

  const fromData = toPlaceArray(obj.data);
  if (fromData) return fromData;

  const nested = asRecord(obj.results);
  if (!nested) return null;

  return toPlaceArray(nested.places) || toPlaceArray(nested.data) || toPlaceArray(obj.results);
}

export function normalizeSearchResultsPayload(payload: unknown): {
  places: PlaceResult[];
  nextPageToken?: string;
  pageSize?: number;
} {
  const places = extractPlaces(payload) || [];
  const obj = asRecord(payload);
  const nested = obj ? asRecord(obj.results) : null;

  const rawNext = obj?.nextPageToken ?? nested?.nextPageToken;
  const nextPageToken = typeof rawNext === "string" && rawNext.trim() ? rawNext : undefined;

  const pageSize = toPositiveInt(obj?.pageSize ?? nested?.pageSize);
  return { places, nextPageToken, pageSize };
}

function mapPointsToPlaces(snapshot: Record<string, unknown>): PlaceResult[] {
  const mapPoints = Array.isArray(snapshot.mapPoints) ? snapshot.mapPoints : [];
  return mapPoints.map((point, index) => {
    const p = asRecord(point) || {};
    const lat = Number(p.lat);
    const lng = Number(p.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
    const placeIdRaw = p.placeId;
    const placeId =
      typeof placeIdRaw === "string" && placeIdRaw.trim()
        ? placeIdRaw
        : `snapshot-map-${index + 1}`;
    const rating = Number(p.rating);
    const reviews = Number(p.reviews);

    return {
      place_id: placeId,
      name: typeof p.name === "string" && p.name.trim() ? p.name : "Bilinmeyen İşletme",
      rating: Number.isFinite(rating) ? rating : undefined,
      user_ratings_total: Number.isFinite(reviews) ? Math.max(0, Math.floor(reviews)) : undefined,
      location: hasCoords ? { latitude: lat, longitude: lng } : undefined,
    } as PlaceResult;
  });
}

function qualityPointsToPlaces(snapshot: Record<string, unknown>): PlaceResult[] {
  const quality = Array.isArray(snapshot.qualityLeaderboard) ? snapshot.qualityLeaderboard : [];
  return quality.map((item, index) => {
    const q = asRecord(item) || {};
    const placeIdRaw = q.placeId;
    const placeId =
      typeof placeIdRaw === "string" && placeIdRaw.trim()
        ? placeIdRaw
        : `snapshot-quality-${index + 1}`;
    const rating = Number(q.rating);
    const reviews = Number(q.reviews);

    return {
      place_id: placeId,
      name: typeof q.name === "string" && q.name.trim() ? q.name : "Bilinmeyen İşletme",
      rating: Number.isFinite(rating) ? rating : undefined,
      user_ratings_total: Number.isFinite(reviews) ? Math.max(0, Math.floor(reviews)) : undefined,
    } as PlaceResult;
  });
}

export function extractPlacesFromSearchReportSnapshot(snapshot: unknown): PlaceResult[] {
  const obj = asRecord(snapshot);
  if (!obj) return [];

  const mapPlaces = mapPointsToPlaces(obj);
  if (mapPlaces.length > 0) return mapPlaces;
  return qualityPointsToPlaces(obj);
}

export function extractCountFromSearchReportSnapshot(snapshot: unknown): number | null {
  const obj = asRecord(snapshot);
  if (!obj) return null;

  const totals = asRecord(obj.totals);
  const directCount = Number(totals?.businessCount);
  if (Number.isFinite(directCount) && directCount >= 0) return Math.floor(directCount);

  const places = extractPlacesFromSearchReportSnapshot(obj);
  if (places.length > 0) return places.length;

  const quality = Array.isArray(obj.qualityLeaderboard) ? obj.qualityLeaderboard.length : 0;
  if (quality > 0) return quality;
  return 0;
}
