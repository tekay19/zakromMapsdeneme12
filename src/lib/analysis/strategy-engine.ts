import type { PlaceResult } from "@/lib/types";

const REVIEW_LOG_BASE = Math.log10(1001);

export type SwotImpact = "LOW" | "MEDIUM" | "HIGH";
export type OpportunityTag = "HIZLI_KAZANC" | "ITIBAR_REHAB" | "DIJITAL_BOSLUK";

export interface SwotItem {
    id: string;
    title: string;
    score: number;
    evidence: string;
    action: string;
    impact: SwotImpact;
}

export interface QualityOpportunityPoint {
    placeId: string;
    name: string;
    rating: number;
    reviews: number;
    digitalScore: number;
    qualityScore: number;
    opportunityGapScore: number;
    tag: OpportunityTag;
}

export interface StrategyReport {
    opportunityScore: {
        score: number;
        level: "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";
        breakdown: {
            demandScore: number;
            competitionScore: number;
            digitalGapScore: number;
        };
    };
    saturation: {
        score: number;
        level: "LOW" | "MODERATE" | "HIGH";
        description: string;
    };
    digitalMaturity: {
        score: number;
        websitePercentage: number;
        socialPercentage: number;
        level: "UNDERSERVED" | "GROWING" | "ESTABLISHED";
    };
    quadrantScores: {
        strengths: number;
        weaknesses: number;
        opportunities: number;
        threats: number;
    };
    swotDetailed: {
        strengths: SwotItem[];
        weaknesses: SwotItem[];
        opportunities: SwotItem[];
        threats: SwotItem[];
    };
    swot: {
        strengths: string[];
        weaknesses: string[];
        opportunities: string[];
        threats: string[];
    };
    actionPlan: {
        title: string;
        steps: string[];
        priority: "HIGH" | "MEDIUM" | "LOW";
    }[];
}

function clamp(value: number, min: number, max: number) {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
}

function toPercent(count: number, total: number) {
    if (total <= 0) return 0;
    return Math.round((count / total) * 100);
}

function getSocialCount(place: PlaceResult) {
    return place.socials ? Object.keys(place.socials).filter((key) => Boolean(place.socials?.[key])).length : 0;
}

function hasPhone(place: PlaceResult) {
    return Boolean(place.formatted_phone_number) || (Array.isArray(place.phones) && place.phones.length > 0);
}

function safeName(place: PlaceResult) {
    return place.name || "Unknown Business";
}

function round(value: number) {
    return Math.round(value * 10) / 10;
}

function toImpact(score: number): SwotImpact {
    if (score >= 75) return "HIGH";
    if (score >= 45) return "MEDIUM";
    return "LOW";
}

function calcReviewNorm(reviews: number) {
    return clamp(Math.log10(Math.max(0, reviews) + 1) / REVIEW_LOG_BASE, 0, 1);
}

function calcDigitalScore(place: PlaceResult) {
    const websiteScore = place.website ? 50 : 0;
    const phoneScore = hasPhone(place) ? 20 : 0;
    const socialScore = getSocialCount(place) > 0 ? 30 : 0;
    return websiteScore + phoneScore + socialScore;
}

export function buildQualityPoint(place: PlaceResult): QualityOpportunityPoint {
    const rating = clamp(Number(place.rating || 0), 0, 5);
    const reviews = Math.max(0, Number(place.user_ratings_total || 0));
    const ratingScore = (rating / 5) * 100;
    const reviewNorm = calcReviewNorm(reviews);
    const reviewScore = reviewNorm * 100;
    const digitalScore = calcDigitalScore(place);

    const qualityScore = clamp((0.55 * ratingScore) + (0.25 * reviewScore) + (0.20 * digitalScore), 0, 100);
    const opportunityGapScore = clamp((0.60 * (100 - qualityScore)) + (0.40 * reviewScore), 0, 100);

    let tag: OpportunityTag = "HIZLI_KAZANC";
    if (digitalScore < 45 && rating >= 3.8) {
        tag = "DIJITAL_BOSLUK";
    } else if (rating < 3.8 && reviews >= 30) {
        tag = "ITIBAR_REHAB";
    }

    return {
        placeId: place.place_id,
        name: safeName(place),
        rating: round(rating),
        reviews,
        digitalScore: round(digitalScore),
        qualityScore: round(qualityScore),
        opportunityGapScore: round(opportunityGapScore),
        tag,
    };
}

export function buildQualityLeaderboard(results: PlaceResult[], limit: number = 50): QualityOpportunityPoint[] {
    const cap = clamp(Math.floor(limit), 1, 500);
    return (results || [])
        .filter((place) => Boolean(place?.place_id))
        .map((place) => buildQualityPoint(place))
        .sort((a, b) => {
            if (b.opportunityGapScore !== a.opportunityGapScore) return b.opportunityGapScore - a.opportunityGapScore;
            if (b.reviews !== a.reviews) return b.reviews - a.reviews;
            if (a.rating !== b.rating) return a.rating - b.rating;
            return a.name.localeCompare(b.name, "en");
        })
        .slice(0, cap);
}

function ensureMinimumSwotItems(items: SwotItem[], fallbacks: SwotItem[]): SwotItem[] {
    const result = [...items];
    let fallbackIndex = 0;
    while (result.length < 2 && fallbackIndex < fallbacks.length) {
        result.push(fallbacks[fallbackIndex]);
        fallbackIndex += 1;
    }
    return result;
}

function averageScore(items: SwotItem[]) {
    if (items.length === 0) return 0;
    return Math.round(items.reduce((sum, item) => sum + item.score, 0) / items.length);
}

export function generateMarketStrategy(results: PlaceResult[]): StrategyReport {
    const safeResults = Array.isArray(results) ? results : [];
    if (safeResults.length === 0) {
        const fallbackItem = (id: string, title: string): SwotItem => ({
            id,
            title,
            score: 0,
            evidence: "No business data was available for analysis.",
            action: "Run a new search first to generate report data.",
            impact: "LOW",
        });
        const emptySwot = {
            strengths: [fallbackItem("strength-empty-1", "Awaiting data"), fallbackItem("strength-empty-2", "No comparison available yet")],
            weaknesses: [fallbackItem("weakness-empty-1", "Awaiting data"), fallbackItem("weakness-empty-2", "Quality comparison is not available yet")],
            opportunities: [fallbackItem("opportunity-empty-1", "Awaiting data"), fallbackItem("opportunity-empty-2", "Opportunity analysis is not available yet")],
            threats: [fallbackItem("threat-empty-1", "Awaiting data"), fallbackItem("threat-empty-2", "Threat analysis is not available yet")],
        };

        return {
            opportunityScore: { score: 0, level: "LOW", breakdown: { demandScore: 0, competitionScore: 0, digitalGapScore: 0 } },
            saturation: { score: 0, level: "LOW", description: "No data" },
            digitalMaturity: { score: 0, websitePercentage: 0, socialPercentage: 0, level: "UNDERSERVED" },
            quadrantScores: { strengths: 0, weaknesses: 0, opportunities: 0, threats: 0 },
            swotDetailed: emptySwot,
            swot: {
                strengths: emptySwot.strengths.map((item) => item.title),
                weaknesses: emptySwot.weaknesses.map((item) => item.title),
                opportunities: emptySwot.opportunities.map((item) => item.title),
                threats: emptySwot.threats.map((item) => item.title),
            },
            actionPlan: [{
                title: "Collect Data",
                priority: "HIGH",
                steps: [
                    "Run a search using a city and keyword.",
                    "Enrich the business list and rebuild the report.",
                    "Review SWOT items and opportunity scores with updated data.",
                ],
            }],
        };
    }

    const total = safeResults.length;
    const withWebsite = safeResults.filter((place) => Boolean(place.website)).length;
    const withSocials = safeResults.filter((place) => getSocialCount(place) > 0).length;
    const withPhone = safeResults.filter((place) => hasPhone(place)).length;
    const lowRated = safeResults.filter((place) => (place.rating || 0) < 3.8).length;
    const highRated = safeResults.filter((place) => (place.rating || 0) >= 4.5).length;
    const dominantPlayers = safeResults.filter((place) => (place.user_ratings_total || 0) >= 1000).length;
    const establishedPlayers = safeResults.filter((place) => (place.user_ratings_total || 0) >= 200).length;

    const qualityPoints = buildQualityLeaderboard(safeResults, 500);
    const avgRating = safeResults.reduce((sum, place) => sum + Number(place.rating || 0), 0) / total;
    const avgReviews = safeResults.reduce((sum, place) => sum + Number(place.user_ratings_total || 0), 0) / total;
    const avgDigitalScore = qualityPoints.reduce((sum, point) => sum + point.digitalScore, 0) / qualityPoints.length;
    const avgQualityScore = qualityPoints.reduce((sum, point) => sum + point.qualityScore, 0) / qualityPoints.length;
    const avgOpportunityGap = qualityPoints.reduce((sum, point) => sum + point.opportunityGapScore, 0) / qualityPoints.length;

    const demandScore = clamp((calcReviewNorm(avgReviews) * 80) + (Math.min(total, 60) / 60) * 20, 0, 100);
    const competitionScore = clamp((avgQualityScore * 0.65) + ((establishedPlayers / total) * 35), 0, 100);
    const digitalGapScore = clamp(100 - avgDigitalScore, 0, 100);
    const opportunityScoreRaw = clamp((avgOpportunityGap * 0.45) + (digitalGapScore * 0.35) + ((100 - competitionScore) * 0.20), 0, 100);
    const opportunityScore = Math.round(opportunityScoreRaw);

    let opportunityLevel: StrategyReport["opportunityScore"]["level"] = "MODERATE";
    if (opportunityScore >= 80) opportunityLevel = "VERY_HIGH";
    else if (opportunityScore >= 60) opportunityLevel = "HIGH";
    else if (opportunityScore < 40) opportunityLevel = "LOW";

    let saturationLevel: StrategyReport["saturation"]["level"] = "MODERATE";
    if (competitionScore < 40) saturationLevel = "LOW";
    else if (competitionScore > 75) saturationLevel = "HIGH";

    const digitalMaturityScore = clamp(100 - digitalGapScore, 0, 100);
    let maturityLevel: StrategyReport["digitalMaturity"]["level"] = "GROWING";
    if (digitalMaturityScore < 30) maturityLevel = "UNDERSERVED";
    else if (digitalMaturityScore > 70) maturityLevel = "ESTABLISHED";

    const strengths: SwotItem[] = [];
    if (avgRating >= 4.2) {
        strengths.push({
            id: "strength-rating",
            title: "Customer satisfaction is strong",
            score: Math.round((avgRating / 5) * 100),
            evidence: `Average rating is ${round(avgRating)} (${highRated}/${total} businesses are at 4.5+).`,
            action: "Use top-rated businesses as proof points and open faster proposal conversations.",
            impact: toImpact((avgRating / 5) * 100),
        });
    }
    if (demandScore >= 55) {
        strengths.push({
            id: "strength-demand",
            title: "Demand volume is healthy",
            score: Math.round(demandScore),
            evidence: `Average reviews per business: ${Math.round(avgReviews)}. Demand score: ${Math.round(demandScore)}.`,
            action: "Prioritize high-demand areas in the sales pipeline.",
            impact: toImpact(demandScore),
        });
    }
    if (withPhone >= total * 0.7) {
        strengths.push({
            id: "strength-contact",
            title: "Contact accessibility is high",
            score: Math.round((withPhone / total) * 100),
            evidence: `${toPercent(withPhone, total)}% of businesses have a phone number (${withPhone}/${total}).`,
            action: "Set up a phone-first outbound workflow for faster response times.",
            impact: toImpact((withPhone / total) * 100),
        });
    }

    const weaknesses: SwotItem[] = [];
    if (withWebsite < total * 0.6) {
        const missingWebsite = total - withWebsite;
        const score = clamp((missingWebsite / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-website-gap",
            title: "Website presence is weak",
            score: Math.round(score),
            evidence: `${toPercent(missingWebsite, total)}% of businesses do not have a website (${missingWebsite}/${total}).`,
            action: "Position website + local SEO as an easy-entry offer.",
            impact: toImpact(score),
        });
    }
    if (lowRated > total * 0.25) {
        const score = clamp((lowRated / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-rating",
            title: "Low-rating density is meaningful",
            score: Math.round(score),
            evidence: `${toPercent(lowRated, total)}% of businesses are below 3.8 (${lowRated}/${total}).`,
            action: "Pitch review management and operational improvement services.",
            impact: toImpact(score),
        });
    }
    if (withSocials < total * 0.4) {
        const missingSocial = total - withSocials;
        const score = clamp((missingSocial / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-social",
            title: "Social visibility is low",
            score: Math.round(score),
            evidence: `${toPercent(missingSocial, total)}% of businesses do not have an active social profile (${missingSocial}/${total}).`,
            action: "Lead with a lightweight content + social management offer.",
            impact: toImpact(score),
        });
    }

    const opportunities: SwotItem[] = [];
    const rehabCount = qualityPoints.filter((point) => point.tag === "ITIBAR_REHAB").length;
    const digitalGapCount = qualityPoints.filter((point) => point.tag === "DIJITAL_BOSLUK").length;
    const fastWinCount = qualityPoints.filter((point) => point.tag === "HIZLI_KAZANC").length;
    if (digitalGapCount > 0) {
        const score = clamp((digitalGapCount / total) * 100, 0, 100);
        opportunities.push({
            id: "opportunity-digital-gap",
            title: "Digital transformation demand is high",
            score: Math.round(score),
            evidence: `${toPercent(digitalGapCount, total)}% of businesses fall into the "Digital Gap" segment (${digitalGapCount}/${total}).`,
            action: "Start with a bundled website + maps optimization offer.",
            impact: toImpact(score),
        });
    }
    if (rehabCount > 0) {
        const score = clamp((rehabCount / total) * 100 + (demandScore * 0.25), 0, 100);
        opportunities.push({
            id: "opportunity-reputation",
            title: "Reputation recovery demand is visible",
            score: Math.round(score),
            evidence: `${rehabCount} businesses are in the "Reputation Recovery" segment. Demand score is ${Math.round(demandScore)}.`,
            action: "Package negative review recovery with automated review collection.",
            impact: toImpact(score),
        });
    }
    if (fastWinCount > 0) {
        const score = clamp((fastWinCount / total) * 100, 0, 100);
        opportunities.push({
            id: "opportunity-fast-win",
            title: "There is a short-term quick-win segment",
            score: Math.round(score),
            evidence: `${toPercent(fastWinCount, total)}% of businesses are in the "Quick Win" segment (${fastWinCount}/${total}).`,
            action: "Focus first on the segment with the highest proposal conversion potential.",
            impact: toImpact(score),
        });
    }

    const threats: SwotItem[] = [];
    if (competitionScore >= 75) {
        threats.push({
            id: "threat-competition",
            title: "Competitive pressure is high",
            score: Math.round(competitionScore),
            evidence: `Competition score is ${Math.round(competitionScore)}; ${establishedPlayers}/${total} businesses have 200+ reviews.`,
            action: "Avoid pure price competition without clear differentiation or niche positioning.",
            impact: toImpact(competitionScore),
        });
    }
    if (demandScore < 35) {
        const score = 100 - demandScore;
        threats.push({
            id: "threat-demand",
            title: "Demand may stay weak",
            score: Math.round(score),
            evidence: `Demand score is ${Math.round(demandScore)} and average reviews are ${Math.round(avgReviews)}.`,
            action: "Test with small pilots before expanding budget by category.",
            impact: toImpact(score),
        });
    }
    if (dominantPlayers > 0) {
        const score = clamp((dominantPlayers / total) * 100 + 25, 0, 100);
        threats.push({
            id: "threat-dominant",
            title: "Market leaders may lock share",
            score: Math.round(score),
            evidence: `${dominantPlayers} businesses have 1,000+ reviews and a strong brand effect.`,
            action: "Enter through underserved sub-areas where dominant players are weaker.",
            impact: toImpact(score),
        });
    }

    const swotDetailed = {
        strengths: ensureMinimumSwotItems(strengths, [
            {
                id: "strength-fallback-1",
                title: "Baseline quality is holding up",
                score: Math.round(avgQualityScore),
                evidence: `Average quality score is ${round(avgQualityScore)}.`,
                action: "Target the highest-potential businesses from the ranked list first.",
                impact: toImpact(avgQualityScore),
            },
            {
                id: "strength-fallback-2",
                title: "The market has enough readable data",
                score: Math.round(Math.min(100, total * 2)),
                evidence: `${total} businesses were included in the analysis.`,
                action: "Prepare a second-pass segmentation by area or cluster.",
                impact: toImpact(Math.min(100, total * 2)),
            },
        ]),
        weaknesses: ensureMinimumSwotItems(weaknesses, [
            {
                id: "weakness-fallback-1",
                title: "Digital presence is uneven",
                score: Math.round(digitalGapScore),
                evidence: `Digital gap score is ${Math.round(digitalGapScore)}.`,
                action: "Layer your offers by digital maturity level.",
                impact: toImpact(digitalGapScore),
            },
            {
                id: "weakness-fallback-2",
                title: "Business quality is not standardized",
                score: Math.round(100 - avgQualityScore),
                evidence: `Average quality score is ${round(avgQualityScore)}.`,
                action: "Adjust pricing and packaging by quality segment.",
                impact: toImpact(100 - avgQualityScore),
            },
        ]),
        opportunities: ensureMinimumSwotItems(opportunities, [
            {
                id: "opportunity-fallback-1",
                title: "The opportunity pool is active",
                score: Math.round(avgOpportunityGap),
                evidence: `Average opportunity score is ${round(avgOpportunityGap)}.`,
                action: "Build a weekly pipeline from the top 20 opportunity list.",
                impact: toImpact(avgOpportunityGap),
            },
            {
                id: "opportunity-fallback-2",
                title: "Segment-based packaging is possible",
                score: Math.round((100 - competitionScore) * 0.7 + demandScore * 0.3),
                evidence: `Demand is ${Math.round(demandScore)} and competition is ${Math.round(competitionScore)}.`,
                action: "Split short-term and mid-term offers into separate campaigns.",
                impact: toImpact((100 - competitionScore) * 0.7 + demandScore * 0.3),
            },
        ]),
        threats: ensureMinimumSwotItems(threats, [
            {
                id: "threat-fallback-1",
                title: "Competition balance can shift quickly",
                score: Math.round(competitionScore),
                evidence: `Competition score is ${Math.round(competitionScore)}.`,
                action: "Use value-led positioning instead of price-led positioning.",
                impact: toImpact(competitionScore),
            },
            {
                id: "threat-fallback-2",
                title: "Conversion speed may vary by segment",
                score: Math.round(100 - demandScore * 0.6),
                evidence: `Demand score is ${Math.round(demandScore)} and segment spread is wide.`,
                action: "Reallocate budget weekly based on pilot outcomes.",
                impact: toImpact(100 - demandScore * 0.6),
            },
        ]),
    };

    const actionPlan: StrategyReport["actionPlan"] = [];
    const topOpportunity = swotDetailed.opportunities[0];
    const topWeakness = swotDetailed.weaknesses[0];
    if (topOpportunity) {
        actionPlan.push({
            title: "First 14-Day Opportunity Sprint",
            priority: "HIGH",
            steps: [
                `Priority focus: ${topOpportunity.title} (score ${topOpportunity.score}).`,
                "Launch personalized outreach for the first 20 businesses.",
                "Tag meeting outcomes by segment and optimize weekly.",
            ],
        });
    }
    if (topWeakness) {
        actionPlan.push({
            title: "Risk Reduction Plan",
            priority: "MEDIUM",
            steps: [
                `Critical weakness: ${topWeakness.title}.`,
                "Define clear KPI targets for lower-performing scenarios.",
                "Move weaker segments into a lower-budget nurture workflow.",
            ],
        });
    }
    actionPlan.push({
        title: "Continuous Monitoring",
        priority: "LOW",
        steps: [
            "Refresh the report weekly and compare quality and opportunity rankings.",
            "Track post-action score changes for the top 10 businesses.",
            "Recalibrate tag weighting (Quick Win / Reputation Recovery / Digital Gap) based on close rates.",
        ],
    });

    let marketPersona = "Balanced Market";
    if (competitionScore > 80 && demandScore > 65) marketPersona = "Crowded Competition";
    else if (competitionScore < 35 && demandScore > 55) marketPersona = "Expansion Window";
    else if (digitalGapScore > 60) marketPersona = "Digital Gap";
    else if (demandScore < 30) marketPersona = "Low Momentum";

    return {
        opportunityScore: {
            score: opportunityScore,
            level: opportunityLevel,
            breakdown: {
                demandScore: Math.round(demandScore),
                competitionScore: Math.round(competitionScore),
                digitalGapScore: Math.round(digitalGapScore),
            },
        },
        saturation: {
            score: Math.round(competitionScore),
            level: saturationLevel,
            description: marketPersona,
        },
        digitalMaturity: {
            score: Math.round(digitalMaturityScore),
            websitePercentage: toPercent(withWebsite, total),
            socialPercentage: toPercent(withSocials, total),
            level: maturityLevel,
        },
        quadrantScores: {
            strengths: averageScore(swotDetailed.strengths),
            weaknesses: averageScore(swotDetailed.weaknesses),
            opportunities: averageScore(swotDetailed.opportunities),
            threats: averageScore(swotDetailed.threats),
        },
        swotDetailed,
        swot: {
            strengths: swotDetailed.strengths.map((item) => item.title),
            weaknesses: swotDetailed.weaknesses.map((item) => item.title),
            opportunities: swotDetailed.opportunities.map((item) => item.title),
            threats: swotDetailed.threats.map((item) => item.title),
        },
        actionPlan,
    };
}
