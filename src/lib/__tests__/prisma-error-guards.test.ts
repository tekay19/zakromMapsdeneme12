import { describe, expect, it } from "@jest/globals";
import { isMissingSearchReportTableError, isPrismaMissingTableError } from "../prisma-error-guards";

describe("prisma-error-guards", () => {
  it("classifies missing table errors (P2021)", () => {
    const error = {
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    };

    expect(isPrismaMissingTableError(error)).toBe(true);
  });

  it("detects SearchReport missing table specifically", () => {
    const error = {
      code: "P2021",
      message: "The table `public.SearchReport` does not exist in the current database.",
    };

    expect(isMissingSearchReportTableError(error)).toBe(true);
  });

  it("does not match unrelated errors", () => {
    const otherTable = {
      code: "P2021",
      message: "The table `public.User` does not exist in the current database.",
    };
    const otherCode = { code: "P2002", message: "Unique constraint failed." };

    expect(isMissingSearchReportTableError(otherTable)).toBe(false);
    expect(isPrismaMissingTableError(otherCode)).toBe(false);
  });
});
