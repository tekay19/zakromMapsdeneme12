function normalizeTurkish(text: string) {
  return text.trim().toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
}

function buildLocationTokens(targetLocation: string): string[] {
  const ignored = new Set([
    "turkiye",
    "turkey",
    "türkiye",
  ]);

  return targetLocation
    .split(",")
    .map((part) => normalizeTurkish(part))
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !ignored.has(part))
    .filter((part) => part.length >= 3);
}

/**
 * Check whether the location target looks like a well-known Turkish city/region.
 * If it doesn't, the filter should be lenient since Google's own geo-constraint
 * handles relevance for international queries.
 */
function looksLikeTurkishLocation(targetLocation: string): boolean {
  const turkish = normalizeTurkish(targetLocation);
  const knownCities = [
    "istanbul", "ankara", "izmir", "bursa", "antalya", "adana", "konya",
    "gaziantep", "mersin", "diyarbakir", "kayseri", "eskisehir", "samsun",
    "denizli", "trabzon", "malatya", "erzurum", "sakarya", "mugla",
    "balikesir", "manisa", "sanliurfa", "van", "batman", "elazig",
    "kadikoy", "besiktas", "sisli", "uskudar", "fatih", "beyoglu",
  ];
  return knownCities.some((c) => turkish.includes(c)) || turkish.includes("turkiye") || turkish.includes("turkey");
}

export function filterPlacesByLocation(places: any[], targetLocation: string) {
  if (!targetLocation) return places;

  // For international (non-Turkish) queries, Google's own geo-constraint is sufficient.
  // Applying strict address-token filtering causes false negatives because Google
  // returns addresses in Turkish ("Finlandiya") while the user typed "Finland".
  if (!looksLikeTurkishLocation(targetLocation)) return places;

  const normalizedTarget = normalizeTurkish(targetLocation);
  const tokens = buildLocationTokens(targetLocation);

  return places.filter((place) => {
    const address = normalizeTurkish(place.formatted_address || place.formattedAddress || "");
    if (!address) return true;

    // Fast path: full location string matches as-is.
    if (address.includes(normalizedTarget)) return true;

    // Fallback for composite locations like "Kadikoy, Istanbul, Turkey":
    // accept if any meaningful location fragment exists in address.
    if (tokens.some((token) => address.includes(token))) return true;

    // If address is too sparse (e.g. test/malformed payload without city components),
    // avoid hard false-negative and keep the place.
    if (!address.includes(",")) return true;

    return false;
  });
}
