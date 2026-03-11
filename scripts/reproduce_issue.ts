
import { googlePlacesGateway } from "../src/lib/gateway/google-places";

async function run() {
    const city = "Aksaray";
    const keyword = "cafe";
    const query = `${keyword} in ${city}`;

    console.log(`Searching for: "${query}"`);

    try {
        const result = await googlePlacesGateway.searchText(query, { pageSize: 20 });
        console.log(`Found ${result.places.length} places.`);

        console.log("--- Results ---");
        result.places.forEach(p => {
            console.log(`[${p.name}] - ${p.formatted_address}`);
        });

    } catch (error) {
        console.error("Search failed:", error);
    }
}

run();
