import { describe, expect, it } from "@jest/globals";
import {
  mergePlacesWithChangedIds,
  resolveVisiblePhone,
} from "@/app/dashboard/place-utils";
import type { PlaceResult } from "@/lib/types";

function place(overrides: Partial<PlaceResult>): PlaceResult {
  return {
    place_id: "place-1",
    name: "Demo Place",
    emails: [],
    maskedEmails: [],
    emailCount: 0,
    phones: [],
    socials: {},
    ...overrides,
  } as PlaceResult;
}

describe("place utils", () => {
  it("merges updates and returns only changed ids", () => {
    const current = [
      place({ place_id: "p-1", name: "One", emailUnlocked: false }),
      place({ place_id: "p-2", name: "Two", emailUnlocked: false }),
    ];

    const next = mergePlacesWithChangedIds(current, [
      { place_id: "p-1", emailUnlocked: true, emails: ["hello@example.com"] },
      { place_id: "p-2", name: "Two" },
    ]);

    expect(next.changedIds).toEqual(["p-1"]);
    expect(next.merged.find((item) => item.place_id === "p-1")?.emails).toEqual(
      ["hello@example.com"],
    );
  });

  it("prefers formatted phone and falls back to phones array", () => {
    expect(
      resolveVisiblePhone(
        place({ formatted_phone_number: "+90 555 000 00 00" }),
      ),
    ).toBe("+90 555 000 00 00");
    expect(
      resolveVisiblePhone(
        place({ formatted_phone_number: "", phones: ["  +1 202 555 0142  "] }),
      ),
    ).toBe("+1 202 555 0142");
    expect(
      resolveVisiblePhone(place({ formatted_phone_number: "", phones: [] })),
    ).toBeNull();
  });
});
