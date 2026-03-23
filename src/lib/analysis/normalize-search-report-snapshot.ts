import type { SearchReportSnapshotV1 } from "@/lib/analysis/search-report-snapshot";
import type {
    QualityOpportunityPoint,
    StrategyReport,
    SwotImpact,
    SwotItem,
} from "@/lib/analysis/strategy-engine";

type StrategyQuadrant = "strengths" | "weaknesses" | "opportunities" | "threats";

const REVIEW_LOG_BASE = Math.log10(1001);

const LEGACY_TEXT_MAP: Record<string, string> = {
    "Talep var": "Demand exists",
    "Web yok": "No website presence",
    "SEO paketi": "SEO package opportunity",
    "Rakip fazla": "Heavy competition",
    "Hizli kazanc": "Quick win",
    "Dijital bosluk": "Digital gap",
    "Rekabet": "Competition",
    "Dengeli Pazar": "Balanced Market",
    "Sikisik Rekabet": "Crowded Competition",
    "Genisleme Penceresi": "Expansion Window",
    "Dijital Aclik": "Digital Gap",
    "Dusuk Dinamik": "Low Momentum",
    "Veri yok": "No data",
    "Aksiyon Plani": "Action Plan",
};

function translateLegacyText(value: string) {
    const trimmed = value.trim();
    return LEGACY_TEXT_MAP[trimmed] ?? trimmed;
}

function clamp(value: number, min: number, max: number) {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
}

function toNumber(value: unknown, fallback: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return n;
}

function toImpact(score: number): SwotImpact {
    if (score >= 75) return "HIGH";
    if (score >= 45) return "MEDIUM";
    return "LOW";
}

function averageScore(items: SwotItem[]) {
    if (items.length === 0) return 0;
    return Math.round(items.reduce((sum, item) => sum + item.score, 0) / items.length);
}

function coerceSwotItem(raw: any, index: number, quadrant: StrategyQuadrant): SwotItem {
    const rawTitle =
        typeof raw?.title === "string" && raw.title.trim()
            ? raw.title.trim()
            : (typeof raw === "string" && raw.trim() ? raw.trim() : `${quadrant} item ${index + 1}`);
    const rawEvidence =
        typeof raw?.evidence === "string" && raw.evidence.trim()
            ? raw.evidence.trim()
            : "Metric evidence is limited in snapshot compatibility mode.";
    const rawAction =
        typeof raw?.action === "string" && raw.action.trim()
            ? raw.action.trim()
            : "Rebuild the report with richer data.";

    const score = clamp(Math.round(toNumber(raw?.score, 50)), 0, 100);
    const impact = (raw?.impact === "LOW" || raw?.impact === "MEDIUM" || raw?.impact === "HIGH")
        ? raw.impact
        : toImpact(score);

    return {
        id: typeof raw?.id === "string" && raw.id.trim() ? raw.id : `${quadrant}-${index + 1}`,
        title: translateLegacyText(rawTitle),
        score,
        evidence: translateLegacyText(rawEvidence),
        action: translateLegacyText(rawAction),
        impact,
    };
}

function ensureMinTwo(items: SwotItem[], quadrant: StrategyQuadrant): SwotItem[] {
    const result = [...items];
    while (result.length < 2) {
        const index = result.length;
        result.push({
            id: `${quadrant}-fallback-${index + 1}`,
            title: `${quadrant} analysis is incomplete`,
            score: 40,
            evidence: "Only limited data was carried over from an older snapshot format.",
            action: "Rebuild the report in the latest format.",
            impact: "LOW",
        });
    }
    return result;
}

function normalizeSwotDetailed(rawStrategy: any): StrategyReport["swotDetailed"] {
    const baseSwot = rawStrategy?.swot || {};
    const rawDetailed = rawStrategy?.swotDetailed || {};
    const quadrants: StrategyQuadrant[] = ["strengths", "weaknesses", "opportunities", "threats"];

    const out = {
        strengths: [] as SwotItem[],
        weaknesses: [] as SwotItem[],
        opportunities: [] as SwotItem[],
        threats: [] as SwotItem[],
    };

    for (const quadrant of quadrants) {
        const detailedSource = Array.isArray(rawDetailed?.[quadrant]) ? rawDetailed[quadrant] : [];
        const legacySource = Array.isArray(baseSwot?.[quadrant]) ? baseSwot[quadrant] : [];
        const source = detailedSource.length > 0 ? detailedSource : legacySource;
        const normalized = source.map((entry: any, index: number) => coerceSwotItem(entry, index, quadrant));
        out[quadrant] = ensureMinTwo(normalized, quadrant);
    }
    return out;
}

function deriveQuadrantScores(
    rawStrategy: any,
    swotDetailed: StrategyReport["swotDetailed"]
): StrategyReport["quadrantScores"] {
    const given = rawStrategy?.quadrantScores;
    if (given && typeof given === "object") {
        return {
            strengths: clamp(Math.round(toNumber(given.strengths, averageScore(swotDetailed.strengths))), 0, 100),
            weaknesses: clamp(Math.round(toNumber(given.weaknesses, averageScore(swotDetailed.weaknesses))), 0, 100),
            opportunities: clamp(Math.round(toNumber(given.opportunities, averageScore(swotDetailed.opportunities))), 0, 100),
            threats: clamp(Math.round(toNumber(given.threats, averageScore(swotDetailed.threats))), 0, 100),
        };
    }
    return {
        strengths: averageScore(swotDetailed.strengths),
        weaknesses: averageScore(swotDetailed.weaknesses),
        opportunities: averageScore(swotDetailed.opportunities),
        threats: averageScore(swotDetailed.threats),
    };
}

function fallbackQualityPoint(args: { index: number; name: string; rating: number; reviews: number }): QualityOpportunityPoint {
    const reviewNorm = clamp(Math.log10(args.reviews + 1) / REVIEW_LOG_BASE, 0, 1);
    const reviewScore = reviewNorm * 100;
    const digitalScore = 0;
    const qualityScore = clamp((0.55 * ((args.rating / 5) * 100)) + (0.25 * reviewScore) + (0.20 * digitalScore), 0, 100);
    const opportunityGapScore = clamp((0.60 * (100 - qualityScore)) + (0.40 * reviewScore), 0, 100);

    let tag: QualityOpportunityPoint["tag"] = "HIZLI_KAZANC";
    if (args.rating < 3.8 && args.reviews >= 30) tag = "ITIBAR_REHAB";
    else if (args.rating >= 3.8) tag = "DIJITAL_BOSLUK";

    return {
        placeId: `legacy-${args.index + 1}`,
        name: args.name || "Unknown Business",
        rating: Math.round(args.rating * 10) / 10,
        reviews: Math.max(0, Math.round(args.reviews)),
        digitalScore: 0,
        qualityScore: Math.round(qualityScore * 10) / 10,
        opportunityGapScore: Math.round(opportunityGapScore * 10) / 10,
        tag,
    };
}

function normalizeQualityLeaderboard(raw: any): QualityOpportunityPoint[] {
    if (Array.isArray(raw?.qualityLeaderboard) && raw.qualityLeaderboard.length > 0) {
        return raw.qualityLeaderboard
            .map((entry: any, index: number) => {
                const tag = entry?.tag === "ITIBAR_REHAB" || entry?.tag === "DIJITAL_BOSLUK" || entry?.tag === "HIZLI_KAZANC"
                    ? entry.tag
                    : "HIZLI_KAZANC";
                return {
                    placeId: typeof entry?.placeId === "string" && entry.placeId ? entry.placeId : `legacy-${index + 1}`,
                    name: typeof entry?.name === "string" && entry.name ? translateLegacyText(entry.name) : "Unknown Business",
                    rating: clamp(toNumber(entry?.rating, 0), 0, 5),
                    reviews: Math.max(0, Math.round(toNumber(entry?.reviews, 0))),
                    digitalScore: clamp(toNumber(entry?.digitalScore, 0), 0, 100),
                    qualityScore: clamp(toNumber(entry?.qualityScore, 0), 0, 100),
                    opportunityGapScore: clamp(toNumber(entry?.opportunityGapScore, 0), 0, 100),
                    tag,
                } as QualityOpportunityPoint;
            })
            .sort((a: QualityOpportunityPoint, b: QualityOpportunityPoint) => {
                if (b.opportunityGapScore !== a.opportunityGapScore) return b.opportunityGapScore - a.opportunityGapScore;
                if (b.reviews !== a.reviews) return b.reviews - a.reviews;
                if (a.rating !== b.rating) return a.rating - b.rating;
                return a.name.localeCompare(b.name, "en");
            })
            .slice(0, 50);
    }

    const scatter = Array.isArray(raw?.scatterPoints) ? raw.scatterPoints : [];
    return scatter
        .map((point: any, index: number) => fallbackQualityPoint({
            index,
            name: typeof point?.name === "string" ? point.name : "Unknown Business",
            rating: clamp(toNumber(point?.x, 0), 0, 5),
            reviews: Math.max(0, toNumber(point?.y, 0)),
        }))
        .sort((a: QualityOpportunityPoint, b: QualityOpportunityPoint) => {
            if (b.opportunityGapScore !== a.opportunityGapScore) return b.opportunityGapScore - a.opportunityGapScore;
            if (b.reviews !== a.reviews) return b.reviews - a.reviews;
            if (a.rating !== b.rating) return a.rating - b.rating;
            return a.name.localeCompare(b.name, "en");
        })
        .slice(0, 50);
}

function normalizeStrategy(rawStrategy: any): StrategyReport {
    const swotDetailed = normalizeSwotDetailed(rawStrategy);
    const quadrantScores = deriveQuadrantScores(rawStrategy, swotDetailed);

    return {
        opportunityScore: {
            score: clamp(Math.round(toNumber(rawStrategy?.opportunityScore?.score, 0)), 0, 100),
            level:
                rawStrategy?.opportunityScore?.level === "LOW"
                || rawStrategy?.opportunityScore?.level === "MODERATE"
                || rawStrategy?.opportunityScore?.level === "HIGH"
                || rawStrategy?.opportunityScore?.level === "VERY_HIGH"
                    ? rawStrategy.opportunityScore.level
                    : "LOW",
            breakdown: {
                demandScore: clamp(Math.round(toNumber(rawStrategy?.opportunityScore?.breakdown?.demandScore, 0)), 0, 100),
                competitionScore: clamp(Math.round(toNumber(rawStrategy?.opportunityScore?.breakdown?.competitionScore, 0)), 0, 100),
                digitalGapScore: clamp(Math.round(toNumber(rawStrategy?.opportunityScore?.breakdown?.digitalGapScore, 0)), 0, 100),
            },
        },
        saturation: {
            score: clamp(Math.round(toNumber(rawStrategy?.saturation?.score, 0)), 0, 100),
            level:
                rawStrategy?.saturation?.level === "LOW"
                || rawStrategy?.saturation?.level === "MODERATE"
                || rawStrategy?.saturation?.level === "HIGH"
                    ? rawStrategy.saturation.level
                    : "LOW",
            description:
                typeof rawStrategy?.saturation?.description === "string"
                    ? translateLegacyText(rawStrategy.saturation.description)
                    : "No data",
        },
        digitalMaturity: {
            score: clamp(Math.round(toNumber(rawStrategy?.digitalMaturity?.score, 0)), 0, 100),
            websitePercentage: clamp(Math.round(toNumber(rawStrategy?.digitalMaturity?.websitePercentage, 0)), 0, 100),
            socialPercentage: clamp(Math.round(toNumber(rawStrategy?.digitalMaturity?.socialPercentage, 0)), 0, 100),
            level:
                rawStrategy?.digitalMaturity?.level === "UNDERSERVED"
                || rawStrategy?.digitalMaturity?.level === "GROWING"
                || rawStrategy?.digitalMaturity?.level === "ESTABLISHED"
                    ? rawStrategy.digitalMaturity.level
                    : "UNDERSERVED",
        },
        quadrantScores,
        swotDetailed,
        swot: {
            strengths: swotDetailed.strengths.map((item) => item.title),
            weaknesses: swotDetailed.weaknesses.map((item) => item.title),
            opportunities: swotDetailed.opportunities.map((item) => item.title),
            threats: swotDetailed.threats.map((item) => item.title),
        },
        actionPlan: Array.isArray(rawStrategy?.actionPlan)
            ? rawStrategy.actionPlan
                .map((entry: any) => ({
                    title: typeof entry?.title === "string" ? translateLegacyText(entry.title) : "Action Plan",
                    steps: Array.isArray(entry?.steps)
                        ? entry.steps
                            .filter((step: unknown) => typeof step === "string")
                            .map((step: string) => translateLegacyText(step))
                        : [],
                    priority: entry?.priority === "HIGH" || entry?.priority === "MEDIUM" || entry?.priority === "LOW"
                        ? entry.priority
                        : "MEDIUM",
                }))
                .filter((entry: { title: string; steps: string[]; priority: "HIGH" | "MEDIUM" | "LOW" }) => entry.steps.length > 0)
            : [],
    };
}

export function normalizeSearchReportSnapshot(snapshot: unknown): SearchReportSnapshotV1 | null {
    if (!snapshot || typeof snapshot !== "object") return null;
    const raw = snapshot as any;
    if (raw.version !== 1) return null;

    const strategy = normalizeStrategy(raw.strategy || {});
    const qualityLeaderboard = normalizeQualityLeaderboard(raw);

    return {
        version: 1,
        query: {
            city: typeof raw?.query?.city === "string" ? raw.query.city : "",
            keyword: typeof raw?.query?.keyword === "string" ? raw.query.keyword : "",
        },
        totals: {
            businessCount: Math.max(0, Math.round(toNumber(raw?.totals?.businessCount, 0))),
            totalReviews: Math.max(0, Math.round(toNumber(raw?.totals?.totalReviews, 0))),
            avgRating: clamp(toNumber(raw?.totals?.avgRating, 0), 0, 5),
            withPhone: Math.max(0, Math.round(toNumber(raw?.totals?.withPhone, 0))),
            withWebsite: Math.max(0, Math.round(toNumber(raw?.totals?.withWebsite, 0))),
        },
        ratingDistribution: Array.isArray(raw?.ratingDistribution) ? raw.ratingDistribution : [],
        scatterPoints: Array.isArray(raw?.scatterPoints) ? raw.scatterPoints : [],
        mapPoints: Array.isArray(raw?.mapPoints) ? raw.mapPoints : [],
        qualityLeaderboard,
        strategy,
        generatedAt: typeof raw?.generatedAt === "string" ? raw.generatedAt : new Date().toISOString(),
    };
}
