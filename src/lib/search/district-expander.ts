import { City, Country, State, type ICity } from "country-state-city";

export type WideGeoContext = {
  countryCode: string;
  stateCode: string;
  cityName?: string | null;
};

export type DistrictCandidate = {
  cityName: string;
  queryCity: string;
  latitude: number | null;
  longitude: number | null;
};

function normalizeText(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("tr-TR")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function toNumber(value: unknown): number | null {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

function haversineDistanceKm(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(from.lat)) *
      Math.cos(toRad(to.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

function formatQueryCity(cityName: string, stateName: string, countryName: string) {
  return `${cityName}, ${stateName}, ${countryName}`;
}

function uniqueCities(cities: ICity[]) {
  const seen = new Set<string>();
  const out: ICity[] = [];
  for (const city of cities) {
    const key = normalizeText(city.name || "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(city);
  }
  return out;
}

export function expandDistrictCandidates(args: {
  geoContext: WideGeoContext;
  maxDistricts: number;
}): DistrictCandidate[] {
  const countryCode = (args.geoContext.countryCode || "").trim().toUpperCase();
  const stateCode = (args.geoContext.stateCode || "").trim();
  const selectedCity = (args.geoContext.cityName || "").trim();
  const maxDistricts = Math.max(1, Math.floor(args.maxDistricts));

  const country = Country.getCountryByCode(countryCode);
  const state = State.getStateByCodeAndCountry(stateCode, countryCode);
  const countryName = country?.name || countryCode;
  const stateName = state?.name || stateCode;

  const rawCities = City.getCitiesOfState(countryCode, stateCode) || [];
  const deduped = uniqueCities(rawCities);

  if (deduped.length === 0 && selectedCity) {
    return [
      {
        cityName: selectedCity,
        queryCity: formatQueryCity(selectedCity, stateName, countryName),
        latitude: null,
        longitude: null,
      },
    ];
  }

  const selectedCityKey = normalizeText(selectedCity);
  const seedCity = selectedCityKey
    ? deduped.find((city) => normalizeText(city.name) === selectedCityKey) || null
    : null;

  const seedCoords =
    seedCity && toNumber(seedCity.latitude) !== null && toNumber(seedCity.longitude) !== null
      ? { lat: Number(seedCity.latitude), lng: Number(seedCity.longitude) }
      : null;

  const sorted = [...deduped].sort((a, b) => {
    const aName = a.name || "";
    const bName = b.name || "";
    const aIsSeed = seedCityKeyMatch(aName, selectedCityKey);
    const bIsSeed = seedCityKeyMatch(bName, selectedCityKey);
    if (aIsSeed && !bIsSeed) return -1;
    if (!aIsSeed && bIsSeed) return 1;

    if (seedCoords) {
      const aLat = toNumber(a.latitude);
      const aLng = toNumber(a.longitude);
      const bLat = toNumber(b.latitude);
      const bLng = toNumber(b.longitude);
      const aHasCoords = aLat !== null && aLng !== null;
      const bHasCoords = bLat !== null && bLng !== null;
      if (aHasCoords && bHasCoords) {
        const aDistance = haversineDistanceKm(seedCoords, { lat: aLat as number, lng: aLng as number });
        const bDistance = haversineDistanceKm(seedCoords, { lat: bLat as number, lng: bLng as number });
        if (aDistance !== bDistance) return aDistance - bDistance;
      }
      if (aHasCoords !== bHasCoords) return aHasCoords ? -1 : 1;
    }

    return normalizeText(aName).localeCompare(normalizeText(bName), "tr");
  });

  return sorted.slice(0, maxDistricts).map((city) => {
    const cityName = city.name || "";
    return {
      cityName,
      queryCity: formatQueryCity(cityName, stateName, countryName),
      latitude: toNumber(city.latitude),
      longitude: toNumber(city.longitude),
    };
  });
}

function seedCityKeyMatch(value: string, normalizedSeed: string) {
  if (!normalizedSeed) return false;
  return normalizeText(value) === normalizedSeed;
}
