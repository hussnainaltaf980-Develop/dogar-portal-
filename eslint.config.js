import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";
import prettierConfig from "eslint-config-prettier";

// Lightweight, fast lint gate. We intentionally use the NON type-checked
// recommended set (no `project` type information) so lint stays fast and does
// not require a full TS program in the low-memory build sandbox. Formatting is
// handled separately by `npm run format` (Prettier), not inside ESLint.
export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      ".wrangler",
      "node_modules",
      "src/routeTree.gen.ts",
      "**/*.gen.ts",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["src/**/*.{ts,tsx}", "server/**/*.ts"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // The codebase intentionally uses `any` at the Supabase-shim boundary and
      // strips unused vars during refactors; these are style, not correctness.
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-empty-object-type": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      // The react-hooks plugin's newer recommended set adds several advisory
      // performance/purity heuristics (set-state-in-effect, set-state-in-render,
      // purity, refs, immutability). These flag long-standing, correct patterns
      // (incl. vendored shadcn/ui primitives like carousel/sidebar/use-mobile)
      // that are not bugs. Keep the genuine correctness rules
      // (rules-of-hooks, exhaustive-deps) as errors; demote the advisories to
      // warnings so the gate blocks real regressions without churning working code.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/set-state-in-render": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/immutability": "warn",
      // Genuine dangling-expression bug guard — kept as an error.
      "@typescript-eslint/no-unused-expressions": "error",
    },
  },
  prettierConfig,
);
