import { describe, expect, it } from "@jest/globals";
import { hashPassword, verifyPassword } from "../password";

describe("auth password helpers (unit)", () => {
    it("UT-AUTH-004 hashPassword düz metni geri üretmemeli", async () => {
        const plainText = "mypassword123";
        const hash = await hashPassword(plainText);

        expect(hash).not.toBe(plainText);
        expect(hash.length).toBeGreaterThan(20); // bcrypt hashes are typically 60 characters
        expect(hash.startsWith("$2a$") || hash.startsWith("$2b$") || hash.startsWith("$2y$")).toBe(true);
    });

    it("UT-AUTH-005 verifyPassword doğru şifre için true dönmeli", async () => {
        const plainText = "securePass!44";
        const hash = await hashPassword(plainText);

        const isValid = await verifyPassword(plainText, hash);
        expect(isValid).toBe(true);
    });

    it("UT-AUTH-006 verifyPassword yanlış şifre için false dönmeli", async () => {
        const plainText = "securePass!44";
        const rightHash = await hashPassword(plainText);

        const isWrongValid = await verifyPassword("wrongPass!44", rightHash);
        expect(isWrongValid).toBe(false);
    });
});
