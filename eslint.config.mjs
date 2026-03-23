import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Current codebase contains many intentional `any` and legacy patterns.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "react-hooks/exhaustive-deps": "off",
      "react-hooks/set-state-in-effect": "off",
      "react/no-unescaped-entities": "off",
      "@next/next/no-img-element": "off",
      "prefer-const": "off",
    },
  },
  {
    files: [
      "scripts/**/*.{js,ts}",
      "prisma/**/*.js",
      "test-*.js",
      "tests/**/*.{js,ts}",
      "src/**/*.test.{js,ts,tsx}",
      "src/**/__tests__/**/*.{js,ts,tsx}",
    ],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "tmp/**",
    ".playwright-browsers/**",
    "test_*.js",
    "python-service/**",
    "create-admin.js",
    "get_users.js",
  ]),
]);

export default eslintConfig;
