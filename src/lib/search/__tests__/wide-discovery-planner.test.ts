import {
  buildWideDiscoveryPlan,
  normalizeWideDiscoveryVariants,
} from "@/lib/search/wide-discovery-planner";

const districts = [
  { cityName: "Kadikoy", queryCity: "Kadikoy, Istanbul, Turkey", latitude: 0, longitude: 0 },
  { cityName: "Besiktas", queryCity: "Besiktas, Istanbul, Turkey", latitude: 0, longitude: 0 },
  { cityName: "Umraniye", queryCity: "Umraniye, Istanbul, Turkey", latitude: 0, longitude: 0 },
];

describe("wide-discovery-planner", () => {
  it("normalizes, dedupes and limits variants", () => {
    const variants = normalizeWideDiscoveryVariants({
      keyword: "Spor Salonu",
      variants: ["Gym", "gym", "fitness", "pilates", "crossfit"],
      maxAdditional: 3,
    });

    expect(variants).toEqual(["Gym", "fitness", "pilates"]);
  });

  it("builds balanced plan with primary for all districts and variants for first two", () => {
    const tasks = buildWideDiscoveryPlan({
      districts,
      keyword: "Spor Salonu",
      variants: ["gym", "fitness"],
      variantDistrictCount: 2,
      maxAdditionalVariants: 3,
    });

    // 3 primary + (2 districts * 2 variants) = 7 tasks
    expect(tasks).toHaveLength(7);
    expect(tasks.filter((task) => task.keyword === "Spor Salonu")).toHaveLength(3);
  });
});
