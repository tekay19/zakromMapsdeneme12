import { describe, expect, it } from "@jest/globals";
import { filterPlacesByLocation } from "@/lib/search/city-filter";

describe("filterPlacesByLocation", () => {
  it("keeps direct city matches", () => {
    const places = [
      { formatted_address: "Merkez, Aksaray, Turkey" },
      { formatted_address: "Güzelyurt, Nevşehir, Turkey" },
    ];

    const filtered = filterPlacesByLocation(places, "Aksaray");
    expect(filtered).toHaveLength(1);
    expect(filtered[0].formatted_address).toContain("Aksaray");
  });

  it("supports composite locations from form", () => {
    const places = [
      { formatted_address: "Beyoğlu, İstanbul, Türkiye" },
      { formatted_address: "Keçiören, Ankara, Türkiye" },
    ];

    const filtered = filterPlacesByLocation(places, "Kadıköy, İstanbul, Türkiye");
    expect(filtered).toHaveLength(1);
    expect(filtered[0].formatted_address).toContain("İstanbul");
  });

  it("ignores country-only token in matching", () => {
    const places = [
      { formatted_address: "Paris, France" },
      { formatted_address: "İzmir, Türkiye" },
    ];

    const filtered = filterPlacesByLocation(places, "Kadıköy, İstanbul, Türkiye");
    expect(filtered).toHaveLength(0);
  });
});

