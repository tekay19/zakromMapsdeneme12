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
        score: number; // 0-100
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
    return place.name || "Bilinmeyen İşletme";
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
            return a.name.localeCompare(b.name, "tr");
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
            evidence: "Analiz edilecek işletme verisi bulunamadı.",
            action: "Önce yeni bir arama yaparak rapor datası oluşturun.",
            impact: "LOW",
        });
        const emptySwot = {
            strengths: [fallbackItem("strength-empty-1", "Veri bekleniyor"), fallbackItem("strength-empty-2", "Karşılaştırma yapılamadı")],
            weaknesses: [fallbackItem("weakness-empty-1", "Veri bekleniyor"), fallbackItem("weakness-empty-2", "Kalite kıyası yapılamadı")],
            opportunities: [fallbackItem("opportunity-empty-1", "Veri bekleniyor"), fallbackItem("opportunity-empty-2", "Fırsat analizi yapılamadı")],
            threats: [fallbackItem("threat-empty-1", "Veri bekleniyor"), fallbackItem("threat-empty-2", "Tehdit analizi yapılamadı")],
        };

        return {
            opportunityScore: { score: 0, level: "LOW", breakdown: { demandScore: 0, competitionScore: 0, digitalGapScore: 0 } },
            saturation: { score: 0, level: "LOW", description: "Veri yok" },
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
                title: "Veri Toplama",
                priority: "HIGH",
                steps: [
                    "Şehir ve anahtar kelime ile arama yapın.",
                    "İşletme listesini zenginleştirip raporu tekrar oluşturun.",
                    "SWOT ve fırsat puanlarını güncel veride değerlendirin.",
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
            title: "Müşteri memnuniyeti güçlü",
            score: Math.round((avgRating / 5) * 100),
            evidence: `Ortalama puan ${round(avgRating)} (${highRated}/${total} işletme 4.5+).`,
            action: "Yüksek puanlı işletmelerde referans vaka çalışmalarıyla hızlı teklif açın.",
            impact: toImpact((avgRating / 5) * 100),
        });
    }
    if (demandScore >= 55) {
        strengths.push({
            id: "strength-demand",
            title: "Talep hacmi canlı",
            score: Math.round(demandScore),
            evidence: `İşletme başına ortalama ${Math.round(avgReviews)} yorum, talep skoru ${Math.round(demandScore)}.`,
            action: "Yoğun talep gören bölgeleri yüksek öncelikli satış listesine alın.",
            impact: toImpact(demandScore),
        });
    }
    if (withPhone >= total * 0.7) {
        strengths.push({
            id: "strength-contact",
            title: "İletişim erişilebilirliği yüksek",
            score: Math.round((withPhone / total) * 100),
            evidence: `%${toPercent(withPhone, total)} işletmede telefon bilgisi var (${withPhone}/${total}).`,
            action: "Hızlı dönüş için telefon-first outbound akışı kurun.",
            impact: toImpact((withPhone / total) * 100),
        });
    }

    const weaknesses: SwotItem[] = [];
    if (withWebsite < total * 0.6) {
        const missingWebsite = total - withWebsite;
        const score = clamp((missingWebsite / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-website-gap",
            title: "Web varlığı zayıf",
            score: Math.round(score),
            evidence: `%${toPercent(missingWebsite, total)} işletmede web sitesi yok (${missingWebsite}/${total}).`,
            action: "Web + local SEO paketini düşük eforlu teklif olarak konumlandırın.",
            impact: toImpact(score),
        });
    }
    if (lowRated > total * 0.25) {
        const score = clamp((lowRated / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-rating",
            title: "Düşük puan yoğunluğu var",
            score: Math.round(score),
            evidence: `%${toPercent(lowRated, total)} işletme 3.8 altı puanda (${lowRated}/${total}).`,
            action: "Yorum yönetimi ve operasyon iyileştirme danışmanlığı önerin.",
            impact: toImpact(score),
        });
    }
    if (withSocials < total * 0.4) {
        const missingSocial = total - withSocials;
        const score = clamp((missingSocial / total) * 100, 0, 100);
        weaknesses.push({
            id: "weakness-social",
            title: "Sosyal medya görünürlüğü düşük",
            score: Math.round(score),
            evidence: `%${toPercent(missingSocial, total)} işletmede aktif sosyal profil yok (${missingSocial}/${total}).`,
            action: "Temel sosyal medya içerik + yönetim paketiyle giriş yapın.",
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
            title: "Dijital dönüşüm fırsatı yüksek",
            score: Math.round(score),
            evidence: `%${toPercent(digitalGapCount, total)} işletme "DIJITAL_BOSLUK" etiketinde (${digitalGapCount}/${total}).`,
            action: "Web sitesi + harita optimizasyonu birlikte sunulan paket satışı başlatın.",
            impact: toImpact(score),
        });
    }
    if (rehabCount > 0) {
        const score = clamp((rehabCount / total) * 100 + (demandScore * 0.25), 0, 100);
        opportunities.push({
            id: "opportunity-reputation",
            title: "İtibar iyileştirme talebi oluşmuş",
            score: Math.round(score),
            evidence: `${rehabCount} işletme "ITIBAR_REHAB" kümesinde; talep skoru ${Math.round(demandScore)}.`,
            action: "Negatif yorum kurtarma + otomatik yorum toplama akışını paketleyin.",
            impact: toImpact(score),
        });
    }
    if (fastWinCount > 0) {
        const score = clamp((fastWinCount / total) * 100, 0, 100);
        opportunities.push({
            id: "opportunity-fast-win",
            title: "Kısa vadeli hızlı kazanım alanı var",
            score: Math.round(score),
            evidence: `%${toPercent(fastWinCount, total)} işletme "HIZLI_KAZANC" grubunda (${fastWinCount}/${total}).`,
            action: "İlk etapta teklif dönüşüm oranı yüksek segmente odaklanın.",
            impact: toImpact(score),
        });
    }

    const threats: SwotItem[] = [];
    if (competitionScore >= 75) {
        threats.push({
            id: "threat-competition",
            title: "Rekabet baskısı yüksek",
            score: Math.round(competitionScore),
            evidence: `Rekabet skoru ${Math.round(competitionScore)}; ${establishedPlayers}/${total} işletme 200+ yorumda.`,
            action: "Niş segment ve diferansiyasyon olmadan fiyat rekabetine girmeyin.",
            impact: toImpact(competitionScore),
        });
    }
    if (demandScore < 35) {
        const score = 100 - demandScore;
        threats.push({
            id: "threat-demand",
            title: "Talep zayıf kalabilir",
            score: Math.round(score),
            evidence: `Talep skoru ${Math.round(demandScore)}; ortalama yorum ${Math.round(avgReviews)}.`,
            action: "Bütçeyi küçük pilotlarla test edip kategori bazında genişletin.",
            impact: toImpact(score),
        });
    }
    if (dominantPlayers > 0) {
        const score = clamp((dominantPlayers / total) * 100 + 25, 0, 100);
        threats.push({
            id: "threat-dominant",
            title: "Pazar liderleri payı kilitleyebilir",
            score: Math.round(score),
            evidence: `${dominantPlayers} işletme 1000+ yorumla güçlü marka etkisi oluşturuyor.`,
            action: "Rakip liderlerin zayıf kaldığı alt bölgelerde giriş stratejisi uygulayın.",
            impact: toImpact(score),
        });
    }

    const swotDetailed = {
        strengths: ensureMinimumSwotItems(strengths, [
            {
                id: "strength-fallback-1",
                title: "Temel kalite seviyesi korunuyor",
                score: Math.round(avgQualityScore),
                evidence: `Ortalama kalite skoru ${round(avgQualityScore)}.`,
                action: "Kazanım potansiyeli yüksek işletmeleri sıralı listeden hedefleyin.",
                impact: toImpact(avgQualityScore),
            },
            {
                id: "strength-fallback-2",
                title: "Pazar okunabilir veri hacmine sahip",
                score: Math.round(Math.min(100, total * 2)),
                evidence: `${total} işletme analize dahil edildi.`,
                action: "Bölgesel kırılımlarla ikinci tur segmentasyon hazırlayın.",
                impact: toImpact(Math.min(100, total * 2)),
            },
        ]),
        weaknesses: ensureMinimumSwotItems(weaknesses, [
            {
                id: "weakness-fallback-1",
                title: "Dijital varlık standardı heterojen",
                score: Math.round(digitalGapScore),
                evidence: `Dijital boşluk skoru ${Math.round(digitalGapScore)}.`,
                action: "Paketleri dijital olgunluk seviyesine göre katmanlayın.",
                impact: toImpact(digitalGapScore),
            },
            {
                id: "weakness-fallback-2",
                title: "İşletme kalitesi standardize değil",
                score: Math.round(100 - avgQualityScore),
                evidence: `Ortalama kalite skoru ${round(avgQualityScore)}.`,
                action: "Fiyatlandırmada kalite segmentine göre farklı teklif uygulayın.",
                impact: toImpact(100 - avgQualityScore),
            },
        ]),
        opportunities: ensureMinimumSwotItems(opportunities, [
            {
                id: "opportunity-fallback-1",
                title: "Fırsat havuzu aktif",
                score: Math.round(avgOpportunityGap),
                evidence: `Ortalama fırsat skoru ${round(avgOpportunityGap)}.`,
                action: "Top 20 fırsat listesinden haftalık pipeline oluşturun.",
                impact: toImpact(avgOpportunityGap),
            },
            {
                id: "opportunity-fallback-2",
                title: "Segment bazlı paketleme yapılabilir",
                score: Math.round((100 - competitionScore) * 0.7 + demandScore * 0.3),
                evidence: `Talep ${Math.round(demandScore)} / Rekabet ${Math.round(competitionScore)}.`,
                action: "Kısa ve orta vadeli teklifleri iki ayrı kampanya olarak kurgulayın.",
                impact: toImpact((100 - competitionScore) * 0.7 + demandScore * 0.3),
            },
        ]),
        threats: ensureMinimumSwotItems(threats, [
            {
                id: "threat-fallback-1",
                title: "Rekabet dengesinde ani kayma riski",
                score: Math.round(competitionScore),
                evidence: `Rekabet skoru ${Math.round(competitionScore)}.`,
                action: "Fiyat odaklı değil değer odaklı teklif dili kullanın.",
                impact: toImpact(competitionScore),
            },
            {
                id: "threat-fallback-2",
                title: "Dönüşüm hızı segment bazlı değişebilir",
                score: Math.round(100 - demandScore * 0.6),
                evidence: `Talep skoru ${Math.round(demandScore)}; segment farkı yüksek.`,
                action: "Pilot sonuçlarına göre bütçe dağılımını haftalık güncelleyin.",
                impact: toImpact(100 - demandScore * 0.6),
            },
        ]),
    };

    const actionPlan: StrategyReport["actionPlan"] = [];
    const topOpportunity = swotDetailed.opportunities[0];
    const topWeakness = swotDetailed.weaknesses[0];
    if (topOpportunity) {
        actionPlan.push({
            title: "İlk 14 Gün Fırsat Sprinti",
            priority: "HIGH",
            steps: [
                `Öncelik: ${topOpportunity.title} (Skor ${topOpportunity.score}).`,
                "İlk 20 işletmeye kişiselleştirilmiş teklif akışı başlatın.",
                "Görüşme dönüşlerini kategoriye göre etiketleyip haftalık optimize edin.",
            ],
        });
    }
    if (topWeakness) {
        actionPlan.push({
            title: "Risk Azaltma Planı",
            priority: "MEDIUM",
            steps: [
                `Kritik zayıflık: ${topWeakness.title}.`,
                "Tekliflerde düşük performans senaryosu için net KPI hedefi tanımlayın.",
                "Performansı düşük segmentleri düşük bütçeli nurture akışına alın.",
            ],
        });
    }
    actionPlan.push({
        title: "Sürekli İzleme",
        priority: "LOW",
        steps: [
            "Raporu haftalık yenileyip kalite ve fırsat sıralamasını karşılaştırın.",
            "Top 10 işletme için aksiyon sonrası skor değişimini takip edin.",
            "Kapanış oranına göre tag ağırlıklarını (HIZLI_KAZANC / ITIBAR_REHAB / DIJITAL_BOSLUK) yeniden kalibre edin.",
        ],
    });

    let marketPersona = "Dengeli Pazar";
    if (competitionScore > 80 && demandScore > 65) marketPersona = "Sıkışık Rekabet";
    else if (competitionScore < 35 && demandScore > 55) marketPersona = "Genişleme Penceresi";
    else if (digitalGapScore > 60) marketPersona = "Dijital Açlık";
    else if (demandScore < 30) marketPersona = "Düşük Dinamik";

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
