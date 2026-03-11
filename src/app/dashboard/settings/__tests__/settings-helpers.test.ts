import { describe, expect, it } from "@jest/globals";
import { normalizeApiMessage, resolveInitialSettingsTab } from "../account-api";

function params(input: string) {
  const query = new URLSearchParams(input);
  return {
    get: (key: string) => query.get(key),
  };
}

describe("settings helpers", () => {
  it("forces billing tab on stripe success/cancel params", () => {
    expect(resolveInitialSettingsTab(params("success=true"))).toBe("billing");
    expect(resolveInitialSettingsTab(params("canceled=true"))).toBe("billing");
    expect(resolveInitialSettingsTab(params("topup=success"))).toBe("billing");
  });

  it("forces billing tab on upgrade param", () => {
    expect(resolveInitialSettingsTab(params("upgrade=PRO"))).toBe("billing");
  });

  it("resolves explicit tab when no billing signal exists", () => {
    expect(resolveInitialSettingsTab(params("tab=security"))).toBe("security");
    expect(resolveInitialSettingsTab(params("tab=api"))).toBe("api");
  });

  it("falls back to general tab", () => {
    expect(resolveInitialSettingsTab(params(""))).toBe("general");
    expect(resolveInitialSettingsTab(params("tab=unknown"))).toBe("general");
  });

  it("normalizes message from message or error fields", () => {
    expect(normalizeApiMessage({ message: "Mesaj" }, "Fallback")).toBe("Mesaj");
    expect(normalizeApiMessage({ error: "Hata" }, "Fallback")).toBe("Hata");
    expect(normalizeApiMessage({}, "Fallback")).toBe("Fallback");
  });
});
