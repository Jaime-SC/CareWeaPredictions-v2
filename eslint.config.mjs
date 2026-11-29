import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored agent tooling and generated output
    ".claude/**",
    ".playwright/**",
    "graphify-out/**",
    "test-results/**",
    "playwright-report/**",
  ]),
  {
    rules: {
      // Ponytail: no loose types; prefer unknown + narrow at trust boundaries
      "@typescript-eslint/no-explicit-any": "error",
      // A leading _ marks a value dropped on purpose (rest-omit, unused generic or callback slot).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    // Vendored shadcn-registry code (Bklit, Kokonut): these React Compiler rules flag its
    // ref-in-render and self-scheduling rAF patterns, which are intentional upstream. We keep
    // the files close to upstream so `shadcn add --overwrite` stays reviewable.
    files: ["components/charts/**", "components/kokonutui/**"],
    rules: {
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      // Same reason: Bklit's effects key on derived values (data length, spread paths, scales) on purpose;
      // "fixing" the arrays re-runs its enter animations every render.
      "react-hooks/exhaustive-deps": "off",
    },
  },
]);

export default eslintConfig;
