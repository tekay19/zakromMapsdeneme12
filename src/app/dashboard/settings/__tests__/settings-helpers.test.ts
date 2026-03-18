import { describe, expect, it } from "@jest/globals";
import {
  buildSettingsTabUrl,
  normalizeApiMessage,
  resolveInitialSettingsTab,
} from "../account-api";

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
    expect(resolveInitialSettingsTab(params("tab=api"))).toBe("billing");
  });

  it("falls back to general tab", () => {
    expect(resolveInitialSettingsTab(params(""))).toBe("general");
    expect(resolveInitialSettingsTab(params("tab=unknown"))).toBe("general");
  });

  it("builds settings tab urls while preserving other params", () => {
    expect(
      buildSettingsTabUrl(
        "/dashboard/settings",
        "tab=security&success=true",
        "billing",
      ),
    ).toBe("/dashboard/settings?tab=billing&success=true");
    expect(
      buildSettingsTabUrl("/dashboard/settings", "?topup=success", "general"),
    ).toBe("/dashboard/settings?topup=success");
    expect(buildSettingsTabUrl("/dashboard/settings", "", "security")).toBe(
      "/dashboard/settings?tab=security",
    );
  });

  it("normalizes message from message or error fields", () => {
    expect(normalizeApiMessage({ message: "Mesaj" }, "Fallback")).toBe("Mesaj");
    expect(normalizeApiMessage({ error: "Hata" }, "Fallback")).toBe("Hata");
    expect(normalizeApiMessage({}, "Fallback")).toBe("Fallback");
  });
});
