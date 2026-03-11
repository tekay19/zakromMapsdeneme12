import { expandDistrictCandidates } from "@/lib/search/district-expander";

describe("district-expander", () => {
  it("puts selected city first when available", () => {
    const districts = expandDistrictCandidates({
      geoContext: {
        countryCode: "US",
        stateCode: "CA",
        cityName: "Los Angeles",
      },
      maxDistricts: 5,
    });

    expect(districts.length).toBeGreaterThan(0);
    expect(districts[0]?.cityName?.toLowerCase()).toContain("los angeles");
    expect(districts.length).toBeLessThanOrEqual(5);
  });

  it("is deterministic for same input", () => {
    const first = expandDistrictCandidates({
      geoContext: {
        countryCode: "US",
        stateCode: "CA",
      },
      maxDistricts: 8,
    }).map((item) => item.cityName);

    const second = expandDistrictCandidates({
      geoContext: {
        countryCode: "US",
        stateCode: "CA",
      },
      maxDistricts: 8,
    }).map((item) => item.cityName);

    expect(first).toEqual(second);
  });

  it("falls back to selected city when state list is empty", () => {
    const districts = expandDistrictCandidates({
      geoContext: {
        countryCode: "TR",
        stateCode: "unknown",
        cityName: "Kadikoy",
      },
      maxDistricts: 8,
    });

    expect(districts).toHaveLength(1);
    expect(districts[0]?.cityName).toBe("Kadikoy");
  });
});
