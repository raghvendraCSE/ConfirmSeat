// ConfirmSeats — ESLint flat config (ESLint 9).
//
// `no-undef` is an error on purpose: the live `manifestBookings is not
// defined` white screen (12 Dec 2026) was exactly this class of bug — a
// name referenced outside the block that defined it — and it shipped
// because nothing checked for it. Keep this rule an error.
//
// Pre-existing warnings/errors in src/ are NOT fixed in this batch; run
// `npm run lint` and fix them incrementally instead of churning App.jsx.
import js from "@eslint/js";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
  js.configs.recommended,
  react.configs.flat.recommended,
  reactHooks.configs["recommended-latest"],
  {
    files: ["src/**/*.{js,jsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.es2022 },
    },
    settings: { react: { version: "detect" } },
    rules: {
      "no-undef": "error",
      // Vite uses the automatic JSX runtime; no `import React` needed.
      "react/react-in-jsx-scope": "off",
      // No propTypes in this codebase.
      "react/prop-types": "off",
    },
  },
  {
    ignores: ["dist/**", "node_modules/**", "src/functions/**", "src/**/*.ts", "src/**/*.tsx"], // TS files checked by tsc until TS eslint parser added
  },
];
