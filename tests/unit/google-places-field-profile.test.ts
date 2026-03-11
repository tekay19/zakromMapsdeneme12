import { afterEach, describe, expect, it } from "@jest/globals";
import { getGooglePlacesFieldMask } from "@/lib/gateway/google-places";

const PREV_ENV = { ...process.env };

describe("google places field profile", () => {
  afterEach(() => {
    process.env = { ...PREV_ENV };
  });

  it("uses lite mask by default", () => {
    delete process.env.GOOGLE_PLACES_FIELD_PROFILE_DEFAULT;
    const mask = getGooglePlacesFieldMask();
    expect(mask).toContain("places.displayName");
    expect(mask).toContain("places.nationalPhoneNumber");
    expect(mask).toContain("places.websiteUri");
    expect(mask).not.toContain("places.photos");
  });

  it("uses rich mask when explicitly requested", () => {
    const mask = getGooglePlacesFieldMask("rich");
    expect(mask).toContain("places.nationalPhoneNumber");
    expect(mask).toContain("places.websiteUri");
    expect(mask).toContain("places.photos");
  });

  it("respects env default profile", () => {
    process.env.GOOGLE_PLACES_FIELD_PROFILE_DEFAULT = "rich";
    const mask = getGooglePlacesFieldMask();
    expect(mask).toContain("places.nationalPhoneNumber");
  });
});
