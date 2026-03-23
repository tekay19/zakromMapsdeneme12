import { describe, expect, it } from "@jest/globals";

import {
  formatCreditTransactionType,
  resolveAdminCreditTransactionFilterValues,
} from "@/lib/billing/credit-transaction-types";

describe("credit transaction type helpers (unit)", () => {
  it("formats current dashboard/admin transaction types", () => {
    expect(formatCreditTransactionType("PURCHASE")).toBe("Kredi Satin Alma");
    expect(formatCreditTransactionType("ADMIN_DEDUCTION")).toBe("Admin Dusumu");
    expect(formatCreditTransactionType("EMAIL_UNLOCK_REFUND")).toBe("Mail Kilidi Iadesi");
    expect(formatCreditTransactionType("DEEP_PAGE_LOAD")).toBe("Derin Sayfa Yukleme");
  });

  it("keeps admin filters compatible with legacy query params", () => {
    expect(resolveAdminCreditTransactionFilterValues("TOPUP")).toEqual(["PURCHASE", "TOPUP"]);
    expect(resolveAdminCreditTransactionFilterValues("ADMIN_ADJUSTMENT")).toEqual([
      "ADMIN_DEDUCTION",
      "ADMIN_ADJUSTMENT",
    ]);
    expect(resolveAdminCreditTransactionFilterValues("API_CALL")).toEqual(["API_CACHE_HIT", "API_CALL"]);
    expect(resolveAdminCreditTransactionFilterValues("PURCHASE")).toEqual(["PURCHASE"]);
    expect(resolveAdminCreditTransactionFilterValues("unknown")).toEqual([]);
  });
});
