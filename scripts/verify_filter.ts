
import { googlePlacesGateway } from "../src/lib/gateway/google-places";

// Mock the filter logic locally to test it, as we can't easily import the internal server action function
function normalizeTurkish(text: string) {
    return text.trim().toLocaleLowerCase("tr-TR")
        .replace(/ı/g, "i")
        .replace(/ğ/g, "g")
        .replace(/ü/g, "u")
        .replace(/ş/g, "s")
        .replace(/ö/g, "o")
        .replace(/ç/g, "c");
}

function filterByCity(places: any[], targetCity: string) {
    if (!targetCity) return places;
    const normalizedTarget = normalizeTurkish(targetCity);

    return places.filter(place => {
        const address = normalizeTurkish(place.formatted_address || place.formattedAddress || "");
        return address.includes(normalizedTarget);
    });
}

async function run() {
    const city = "Aksaray";
    const keyword = "cafe";
    const query = `${keyword} in ${city}`;

    console.log(`Searching for: "${query}"`);

    try {
        const result = await googlePlacesGateway.searchText(query, { pageSize: 20 });
        console.log(`Found ${result.places.length} places (Pre-Filter).`);

        const filtered = filterByCity(result.places, city);
        console.log(`Found ${filtered.length} places (Post-Filter).`);

        console.log("--- Rejected Results ---");
        result.places.forEach(p => {
            const address = normalizeTurkish(p.formatted_address || p.formattedAddress || "");
            const kept = address.includes(normalizeTurkish(city));
            if (!kept) {
                console.log(`[REJECTED] ${p.name} - ${p.formatted_address}`);
            }
        });

        console.log("--- Accepted Results ---");
        filtered.forEach(p => {
            console.log(`[ACCEPTED] ${p.name} - ${p.formatted_address}`);
        });

    } catch (error) {
        console.error("Search failed:", error);
    }
}

run();
