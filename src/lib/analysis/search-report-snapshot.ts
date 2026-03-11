import type { PlaceResult } from "@/lib/types";
import {
    buildQualityLeaderboard,
    generateMarketStrategy,
    type QualityOpportunityPoint,
    type StrategyReport,
} from "@/lib/analysis/strategy-engine";

const MAX_SCATTER_POINTS = 500;
const MAX_MAP_POINTS = 1000;

export type SearchReportSnapshotVersion = 1;

export interface SearchReportSnapshotV1 {
    version: SearchReportSnapshotVersion;
    query: {
        city: string;
        keyword: string;
    };
    totals: {
        businessCount: number;
        totalReviews: number;
        avgRating: number;
        withPhone: number;
        withWebsite: number;
    };
    ratingDistribution: Array<{
        name: "1-2" | "2-3" | "3-4" | "4-5" | "5";
        count: number;
    }>;
    scatterPoints: Array<{
        x: number;
        y: number;
        z: number;
        name: string;
    }>;
    mapPoints: Array<{
        placeId: string;
        name: string;
        lat: number;
        lng: number;
        rating?: number;
        reviews?: number;
    }>;
    qualityLeaderboard: QualityOpportunityPoint[];
    strategy: StrategyReport;
    generatedAt: string;
}

function toPoint(place: PlaceResult): { lat: number; lng: number } | null {
    const location = (place as any)?.location ?? (place as any)?.geometry?.location;
    if (!location || typeof location !== "object") return null;

    const latRaw = "latitude" in location ? location.latitude : location.lat;
    const lngRaw = "longitude" in location ? location.longitude : location.lng;
    const lat = Number(latRaw);
    const lng = Number(lngRaw);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
}

export function buildSearchReportSnapshotV1(input: {
    city: string;
    keyword: string;
    results: PlaceResult[];
}): SearchReportSnapshotV1 {
    const { city, keyword } = input;
    const results = Array.isArray(input.results) ? input.results : [];
    const distribution = { "1-2": 0, "2-3": 0, "3-4": 0, "4-5": 0, "5": 0 } as const;
    const mutableDistribution: Record<keyof typeof distribution, number> = { ...distribution };

    for (const p of results) {
        const r = p.rating || 0;
        if (r >= 4 && r < 5) mutableDistribution["4-5"] += 1;
        else if (r === 5) mutableDistribution["5"] += 1;
        else if (r >= 3) mutableDistribution["3-4"] += 1;
        else if (r >= 2) mutableDistribution["2-3"] += 1;
        else if (r > 0) mutableDistribution["1-2"] += 1;
    }

    const totalReviews = results.reduce((acc, curr) => acc + (curr.user_ratings_total || 0), 0);
    const avgRating = results.reduce((acc, curr) => acc + (curr.rating || 0), 0) / (results.length || 1);
    const withPhone = results.filter((p) => Boolean(p.formatted_phone_number) || (Array.isArray(p.phones) && p.phones.length > 0)).length;
    const withWebsite = results.filter((p) => Boolean(p.website)).length;

    const scatterPoints = results
        .filter((p) => Boolean(p.rating) && Boolean(p.user_ratings_total))
        .slice(0, MAX_SCATTER_POINTS)
        .map((p) => ({
            x: Number(p.rating || 0),
            y: Number(p.user_ratings_total || 0),
            z: 1,
            name: p.name || "Bilinmeyen İşletme",
        }));

    const mapPoints = results
        .map((p) => {
            const point = toPoint(p);
            if (!point) return null;
            return {
                placeId: p.place_id,
                name: p.name || "Bilinmeyen İşletme",
                lat: point.lat,
                lng: point.lng,
                rating: p.rating,
                reviews: p.user_ratings_total,
            };
        })
        .filter(Boolean)
        .slice(0, MAX_MAP_POINTS) as SearchReportSnapshotV1["mapPoints"];

    const qualityLeaderboard = buildQualityLeaderboard(results, 50);

    return {
        version: 1,
        query: {
            city,
            keyword,
        },
        totals: {
            businessCount: results.length,
            totalReviews,
            avgRating,
            withPhone,
            withWebsite,
        },
        ratingDistribution: (Object.entries(mutableDistribution) as Array<[SearchReportSnapshotV1["ratingDistribution"][number]["name"], number]>).map(
            ([name, count]) => ({ name, count })
        ),
        scatterPoints,
        mapPoints,
        qualityLeaderboard,
        strategy: generateMarketStrategy(results),
        generatedAt: new Date().toISOString(),
    };
}

export function extractOpportunityScore(snapshot: unknown): number | null {
    if (!snapshot || typeof snapshot !== "object") return null;
    const score = Number((snapshot as any)?.strategy?.opportunityScore?.score);
    if (!Number.isFinite(score)) return null;
    return score;
}
