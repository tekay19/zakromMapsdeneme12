import { describe, expect, it } from "@jest/globals";

import { toExportLocation } from "@/lib/export/location";

describe("toExportLocation", () => {
  it("preserves zero coordinates", () => {
    expect(toExportLocation(0, 0)).toEqual({ latitude: 0, longitude: 0 });
  });

  it("returns null when one coordinate is missing", () => {
    expect(toExportLocation(null, 29.03)).toBeNull();
    expect(toExportLocation(41.01, undefined)).toBeNull();
  });
});
