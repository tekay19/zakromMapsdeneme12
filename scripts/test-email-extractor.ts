
import { scraper } from '../src/lib/scraper';

async function main() {
    const url = "https://www.example.com"; // Default
    // Let's try a real site if possible, or just a dummy one.
    // Since I can't browse to find a real one easily without potentially hitting a captcha or something,
    // I will try a known safe site or just rely on the fact that I can't easily test real extraction without a real target.
    // But I can try a site that definitely has emails, like a dummy site or just check if it returns empty structure correctly.

    // Better: Try to scrape a site that I know won't block me, e.g., a documentation site or similar?
    // Or just "https://python.org" if it exists, or "https://python.org".

    const target = "https://www.iana.org/domains/reserved"; // Simple page

    console.log(`Testing Email Extraction for ${target}...`);

    try {
        const result = await scraper.scrapeWebsite(target);
        console.log("---------------------------------------------------");
        console.log("✅ Scrape Complete");
        console.log(JSON.stringify(result, null, 2));
        console.log("---------------------------------------------------");

        if (result.metaTitle) {
            console.log("✅ Metadata extraction works.");
        }

    } catch (error) {
        console.error("❌ Test Failed:", error);
    }
}

main();
