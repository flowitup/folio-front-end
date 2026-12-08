import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// C6 (S3-WEB-1): every amount, percent, count and date on screen is written by
// src/lib/utils/formatters.ts, in one form for every UI language. Intl number
// and date formatting, toLocale*String and next-intl's formatter stay out of
// every other file, so no screen drifts back to a format of its own.
const AD_HOC_FORMAT_MESSAGE =
  "C6: format money, percents, counts and dates with src/lib/utils/formatters.ts (one format in every language).";

export const AD_HOC_FORMAT_RULE = [
  "error",
  {
    selector: "MemberExpression[object.name='Intl'][property.name=/^(NumberFormat|DateTimeFormat)$/]",
    message: AD_HOC_FORMAT_MESSAGE,
  },
  {
    selector: "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]",
    message: AD_HOC_FORMAT_MESSAGE,
  },
  {
    selector: "ImportDeclaration[source.value=/^next-intl/] > ImportSpecifier[imported.name=/^(useFormatter|getFormatter)$/]",
    message: AD_HOC_FORMAT_MESSAGE,
  },
];

// A file path as a glob that matches only itself ("[locale]" is not a class).
const literal = (path) => path.replace(/[[\]()*?!+@{}]/g, "\\$&");

// The module itself; a use of Intl that is not display: paris-day.ts asks Intl
// for the calendar day in Paris; and typing, which C6 leaves as it is (po.md
// §5): parse-money-input.ts writes what an amount field accepts and pre-fills,
// in the UI language.
export const AD_HOC_FORMAT_ALLOWED = [
  "src/lib/utils/formatters.ts",
  "src/lib/utils/paris-day.ts",
  "src/lib/utils/parse-money-input.ts",
];

// Files that still format by themselves: all three are frozen while the
// fold-in lane merges web #359 (chiffrage/*) and #362 (labor-summary.tsx). Each
// leaves this list when its swap is done after that merge (call sites:
// sprint-3/dev/web-b.md). Never add a file here.
export const AD_HOC_FORMAT_LEGACY = [
  "src/components/chiffrage/format.ts", // frozen: #359 freezes chiffrage/*
  "src/components/chiffrage/poste-progress-panel.tsx", // frozen: #359 freezes chiffrage/*
  "src/components/labor/labor-summary.tsx", // frozen: #362
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Allow underscore-prefixed variables to be intentionally unused
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      ...[...AD_HOC_FORMAT_ALLOWED, ...AD_HOC_FORMAT_LEGACY].map(literal),
      // Tests may build their expected text with Intl.
      "src/**/__tests__/**",
      "src/**/*.test.{ts,tsx}",
    ],
    rules: { "no-restricted-syntax": AD_HOC_FORMAT_RULE },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored PDF.js worker (minified, not our code)
    "public/pdf.worker.min.mjs",
    // Vendored PDF.js image decoders (wasm fallbacks, not our code)
    "public/wasm/**",
  ]),
]);

export default eslintConfig;
