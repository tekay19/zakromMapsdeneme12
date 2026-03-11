import { describe, expect, it } from "@jest/globals";
import { normalizeEmail, isValidEmail } from "../validation";

describe("auth validation helpers (unit)", () => {
    it("UT-AUTH-001 normalizeEmail trim+lowercase yapmalı", () => {
        expect(normalizeEmail("  Test@ExAmple.com  ")).toBe("test@example.com");
        expect(normalizeEmail("HELLO@world.COM")).toBe("hello@world.com");
    });

    it("UT-AUTH-002 normalizeEmail idempotent olmalı", () => {
        const email = "  TEsT@email.com";
        const run1 = normalizeEmail(email);
        const run2 = normalizeEmail(run1);
        expect(run1).toBe("test@email.com");
        expect(run2).toBe("test@email.com");
    });

    it("UT-AUTH-003 isValidEmail malformed email'i reddetmeli", () => {
        expect(isValidEmail("test@example.com")).toBe(true);
        expect(isValidEmail("test.email+alias@example.co.uk")).toBe(true);
        // Malformed cases
        expect(isValidEmail("test@")).toBe(false);
        expect(isValidEmail("@example.com")).toBe(false);
        expect(isValidEmail("test@example")).toBe(false); // missing dot suffix depending on regex
        expect(isValidEmail("test name@example.com")).toBe(false);
        expect(isValidEmail("")).toBe(false);
    });
});
