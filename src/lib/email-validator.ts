/**
 * Email Validation Module
 * 
 * Provides email validation through:
 * 1. Format validation (regex)
 * 2. MX record checking (DNS lookup)
 * 3. Domain matching with website
 * 4. Business email detection (not Gmail, Hotmail, etc.)
 * 5. Reliability score calculation
 */

import dns from 'dns';
import { promisify } from 'util';
import type { EmailEvidenceMap, EmailEvidenceSource } from "@/lib/scraper/providers/types";

const resolveMxRaw = promisify(dns.resolveMx);

// In-process MX cache: aynı session içinde aynı domain için DNS tekrar sorgulanmaz.
// TTL: process ömrü (worker yeniden başlatıldığında temizlenir).
const mxCache = new Map<string, boolean>();

async function resolveMx(domain: string): Promise<boolean> {
    if (mxCache.has(domain)) {
        return mxCache.get(domain)!;
    }
    try {
        const records = await resolveMxRaw(domain);
        const result = Array.isArray(records) && records.length > 0;
        mxCache.set(domain, result);
        return result;
    } catch {
        mxCache.set(domain, false);
        return false;
    }
}

// Common free email providers (personal emails)
const FREE_EMAIL_PROVIDERS = [
    'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'live.com',
    'icloud.com', 'me.com', 'aol.com', 'protonmail.com', 'mail.com',
    'yandex.com', 'zoho.com', 'gmx.com', 'mail.ru', 'inbox.com',
    // Turkish providers
    'mynet.com', 'ttmail.com', 'superonline.com', 'turk.net'
];

// Suspicious patterns that indicate fake/placeholder emails
const SUSPICIOUS_PATTERNS = [
    /^(test|demo|example|sample|admin|info|contact|noreply|no-reply)@/i,
    /^[a-z]{1,3}@/i, // Very short local parts like a@, ab@
    /@(test|example|localhost|domain)\./i,
];

export interface EmailValidationResult {
    email: string;
    isValidFormat: boolean;
    hasMxRecord: boolean;
    isBusinessEmail: boolean;
    matchesWebsite: boolean;
    score: number; // 0-100
    status: 'valid' | 'suspicious' | 'invalid';
}

const SOURCE_WEIGHTS: Record<EmailEvidenceSource, number> = {
    json_ld: 40,
    mailto: 35,
    visible_text: 20,
    obfuscated_text: 25,
    ocr_image: 18,
    cloudflare_cfemail: 25,
    script_concat: 25,
    form_action: 30,
    form_hidden_field: 22,
    contact_page_bonus: 10,
    search_result_snippet: 8,
    search_result_page: 12,
    google_search_result: 10,
};

/**
 * Validate email format using regex
 */
export function validateEmailFormat(email: string): boolean {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email);
}

/**
 * Check if domain has MX records (can receive emails).
 * Results cached in-process to avoid duplicate DNS queries for the same domain.
 */
export async function checkMxRecord(email: string): Promise<boolean> {
    const domain = email.split('@')[1]?.toLowerCase();
    if (!domain) return false;
    return resolveMx(domain);
}

/**
 * Check if email is from a business domain (not free provider)
 */
export function isBusinessEmail(email: string): boolean {
    const domain = email.split('@')[1]?.toLowerCase();
    if (!domain) return false;

    return !FREE_EMAIL_PROVIDERS.includes(domain);
}

/**
 * Check if email domain matches the website domain
 */
export function matchesWebsiteDomain(email: string, websiteUrl: string | null | undefined): boolean {
    if (!websiteUrl) return false;

    try {
        const emailDomain = email.split('@')[1]?.toLowerCase();
        if (!emailDomain) return false;

        // Extract domain from URL
        let websiteDomain = websiteUrl.toLowerCase();
        websiteDomain = websiteDomain.replace(/^https?:\/\//, '');
        websiteDomain = websiteDomain.replace(/^www\./, '');
        websiteDomain = websiteDomain.split('/')[0];
        websiteDomain = websiteDomain.split(':')[0]; // Remove port if any

        // Direct match
        if (emailDomain === websiteDomain) return true;

        // Check if email domain is subdomain of website or vice versa
        if (emailDomain.endsWith('.' + websiteDomain) || websiteDomain.endsWith('.' + emailDomain)) {
            return true;
        }

        // Check root domain match (e.g., mail.company.com vs company.com)
        const emailRoot = emailDomain.split('.').slice(-2).join('.');
        const websiteRoot = websiteDomain.split('.').slice(-2).join('.');

        return emailRoot === websiteRoot;
    } catch {
        return false;
    }
}

/**
 * Check if email matches suspicious patterns
 */
export function isSuspiciousEmail(email: string): boolean {
    return SUSPICIOUS_PATTERNS.some(pattern => pattern.test(email));
}

/**
 * Calculate reliability score (0-100)
 * 
 * Scoring:
 * - Valid format: +20
 * - Has MX record: +30
 * - Is business email: +20
 * - Matches website domain: +25
 * - Not suspicious: +5
 */
export function calculateEmailScore(
    isValidFormat: boolean,
    hasMxRecord: boolean,
    isBusinessEmail: boolean,
    matchesWebsite: boolean,
    isSuspicious: boolean,
    sourceBonus: number = 0
): number {
    let score = 0;

    if (isValidFormat) score += 20;
    if (hasMxRecord) score += 30;
    if (isBusinessEmail) score += 20;
    if (matchesWebsite) score += 25;
    if (!isSuspicious) score += 5;
    score += Math.max(0, Math.floor(sourceBonus));

    return Math.max(0, Math.min(100, score));
}

export function calculateSourceEvidenceBonus(sources: EmailEvidenceSource[] | undefined | null): number {
    if (!Array.isArray(sources) || sources.length === 0) return 0;
    const unique = new Set<EmailEvidenceSource>(sources);
    let bonus = 0;
    for (const source of unique) {
        bonus += SOURCE_WEIGHTS[source] || 0;
    }
    return Math.min(60, bonus);
}

/**
 * Get status based on score
 */
export function getEmailStatus(score: number): 'valid' | 'suspicious' | 'invalid' {
    if (score >= 70) return 'valid';
    if (score >= 40) return 'suspicious';
    return 'invalid';
}

/**
 * Validate a single email with all checks
 */
export async function validateEmail(
    email: string,
    websiteUrl?: string | null,
    emailEvidence?: EmailEvidenceMap
): Promise<EmailValidationResult> {
    const isValid = validateEmailFormat(email);
    const hasMx = isValid ? await checkMxRecord(email) : false;
    const isBusiness = isBusinessEmail(email);
    const matchesWeb = matchesWebsiteDomain(email, websiteUrl);
    const suspicious = isSuspiciousEmail(email);
    const evidenceSources = emailEvidence?.[email.toLowerCase()] || emailEvidence?.[email] || [];
    const sourceBonus = calculateSourceEvidenceBonus(evidenceSources as EmailEvidenceSource[]);

    const score = calculateEmailScore(isValid, hasMx, isBusiness, matchesWeb, suspicious, sourceBonus);

    return {
        email,
        isValidFormat: isValid,
        hasMxRecord: hasMx,
        isBusinessEmail: isBusiness,
        matchesWebsite: matchesWeb,
        score,
        status: getEmailStatus(score)
    };
}

/**
 * Validate multiple emails and return only valid ones
 * Returns emails sorted by score (highest first)
 */
export async function validateEmails(
    emails: string[],
    websiteUrl?: string | null,
    minScore: number = 50,
    emailEvidence?: EmailEvidenceMap
): Promise<EmailValidationResult[]> {
    const results = await Promise.all(
        emails.map(email => validateEmail(email, websiteUrl, emailEvidence))
    );

    return results
        .filter(r => r.score >= minScore)
        .sort((a, b) => b.score - a.score);
}

/**
 * Quick validation without async MX check (for batch filtering)
 */
export function quickValidateEmail(
    email: string,
    websiteUrl?: string | null,
    emailEvidence?: EmailEvidenceMap
): { score: number; status: 'valid' | 'suspicious' | 'invalid' } {
    const isValid = validateEmailFormat(email);
    const isBusiness = isBusinessEmail(email);
    const matchesWeb = matchesWebsiteDomain(email, websiteUrl);
    const suspicious = isSuspiciousEmail(email);
    const evidenceSources = emailEvidence?.[email.toLowerCase()] || emailEvidence?.[email] || [];
    const sourceBonus = calculateSourceEvidenceBonus(evidenceSources as EmailEvidenceSource[]);

    // hasMxRecord=false because this is the quick (sync) path — no DNS lookup
    const score = calculateEmailScore(isValid, false, isBusiness, matchesWeb, suspicious, sourceBonus);

    return {
        score,
        status: getEmailStatus(score)
    };
}
