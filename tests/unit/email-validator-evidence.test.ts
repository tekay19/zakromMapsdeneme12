import { describe, expect, it } from "@jest/globals";
import {
  calculateEmailScore,
  calculateSourceEvidenceBonus,
  quickValidateEmail,
} from "@/lib/email-validator";

describe("email validator source-aware scoring", () => {
  it("calculates source evidence bonus with cap", () => {
    const bonus = calculateSourceEvidenceBonus([
      "json_ld",
      "mailto",
      "visible_text",
      "form_action",
      "contact_page_bonus",
      "script_concat",
      "search_result_page",
    ]);

    expect(bonus).toBe(60); // capped
  });

  it("includes source bonus in final score and clamps to 100", () => {
    const score = calculateEmailScore(true, true, true, true, false, 60);
    expect(score).toBe(100);
  });

  it("quick validation increases score with evidence", () => {
    const noEvidence = quickValidateEmail("sales@acme.com", "https://acme.com");
    const withEvidence = quickValidateEmail("sales@acme.com", "https://acme.com", {
      "sales@acme.com": ["mailto", "contact_page_bonus"],
    });

    expect(withEvidence.score).toBeGreaterThan(noEvidence.score);
  });
});
