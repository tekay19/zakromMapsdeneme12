import { describe, expect, it } from "@jest/globals";
import {
  estimateUnlockEtaSec,
  formatUnlockStatusText,
  resolveUnlockPhase,
} from "@/app/dashboard/unlock-progress-ui";

const baseProgress = {
  totalTargets: 10,
  processed: 0,
  completed: 0,
  failed: 0,
  skipped: 0,
  withEmail: 0,
  unlocked: 10,
  cost: 30,
  startedAtMs: 1_000_000,
  updatedAtMs: 1_000_000,
};

describe("unlock progress ui helpers", () => {
  it("uses throughput-based ETA when processed >= 3", () => {
    const progress = {
      ...baseProgress,
      processed: 5,
      updatedAtMs: 1_060_000,
    };
    const eta = estimateUnlockEtaSec(progress, progress.startedAtMs, 1_060_000);
    expect(eta).toBe(60);
  });

  it("uses fallback ETA for low progress", () => {
    const progress = {
      ...baseProgress,
      totalTargets: 5,
      processed: 1,
      updatedAtMs: 1_010_000,
    };
    const eta = estimateUnlockEtaSec(progress, progress.startedAtMs, 1_020_000);
    expect(eta).toBe(80);
  });

  it("returns stalled phase when last progress update is too old", () => {
    const progress = {
      ...baseProgress,
      processed: 2,
      updatedAtMs: 1_000_000,
    };
    expect(resolveUnlockPhase(progress, 1_046_000)).toBe("stalled");
  });

  it("formats status text with phase-specific prefix", () => {
    const progress = {
      ...baseProgress,
      processed: 4,
      withEmail: 2,
      updatedAtMs: 1_040_000,
    };
    const text = formatUnlockStatusText(progress, "running", 50);
    expect(text).toContain("4/10 processed");
    expect(text).toContain("2 records with email");
    expect(text).toContain("ETA");
  });
});
