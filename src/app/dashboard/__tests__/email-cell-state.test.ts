import { describe, expect, it } from "@jest/globals";
import { resolveUnlockedEmptyEmailState } from "@/app/dashboard/email-cell-state";

describe("resolveUnlockedEmptyEmailState", () => {
  it("returns no_record for COMPLETED", () => {
    expect(resolveUnlockedEmptyEmailState("COMPLETED")).toBe("no_record");
  });

  it("returns failed for FAILED", () => {
    expect(resolveUnlockedEmptyEmailState("FAILED")).toBe("failed");
  });

  it("returns skipped for SKIPPED", () => {
    expect(resolveUnlockedEmptyEmailState("SKIPPED")).toBe("skipped");
  });

  it("returns queued for waiting states", () => {
    expect(resolveUnlockedEmptyEmailState("PENDING")).toBe("queued");
    expect(resolveUnlockedEmptyEmailState("QUEUED")).toBe("queued");
  });

  it("returns loading only for active processing", () => {
    expect(resolveUnlockedEmptyEmailState("PROCESSING")).toBe("loading");
  });
});
