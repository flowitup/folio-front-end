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

// The module itself, and a use of Intl that is not display: paris-day.ts asks
// Intl for the calendar day in Paris.
export const AD_HOC_FORMAT_ALLOWED = ["src/lib/utils/formatters.ts", "src/lib/utils/paris-day.ts"];

// Files that still format by themselves. Each leaves this list in wave 1 when
// its calls move onto formatters.ts (call sites: sprint-3/dev/web-b.md).
// Never add a file here.
export const AD_HOC_FORMAT_LEGACY = [
  "src/app/[locale]/(app)/billing/_components/billing-document-list.tsx",
  "src/app/[locale]/(app)/projects/[id]/analyses/[analysisId]/page.tsx",
  "src/app/[locale]/(app)/projects/[id]/documents/format-bytes.ts",
  "src/app/[locale]/(app)/projects/[id]/notes/note-card.tsx",
  "src/app/[locale]/(app)/projects/[id]/photos/photo-lightbox.tsx",
  "src/app/[locale]/(app)/projects/[id]/photos/photos-gallery.tsx",
  "src/app/[locale]/legal/privacy/page.tsx",
  "src/components/bibliotheque/product-compare-dialog.tsx",
  "src/components/bibliotheque/product-detail-dialog.tsx",
  "src/components/billing/billing-document-items-editor.tsx",
  "src/components/billing/billing-totals-card.tsx",
  "src/components/billing/create-from-existing-dialog.tsx",
  "src/components/chiffrage/format.ts", // frozen: #359 freezes chiffrage/*
  "src/components/chiffrage/poste-progress-panel.tsx", // frozen: #359 freezes chiffrage/*
  "src/components/dashboard/company-charts.tsx",
  "src/components/dashboard/company-overview.tsx",
  "src/components/dashboard/overview-agenda.tsx",
  "src/components/dashboard/overview-money-panel.tsx",
  "src/components/dashboard/overview-type-minis.tsx",
  "src/components/invoices/expense-purses-summary.tsx",
  "src/components/invoices/expense-type-breakdown.tsx",
  "src/components/labor/adjust-rate-dialog.tsx",
  "src/components/labor/calendar-cell.tsx",
  "src/components/labor/calendar-month-grid.tsx",
  "src/components/labor/cross-project-conflict-modal.tsx",
  "src/components/labor/format-days.ts",
  "src/components/labor/labor-export-dialog.tsx",
  "src/components/labor/labor-payments-tab.tsx",
  "src/components/labor/labor-summary.tsx", // frozen: #362
  "src/components/labor/record-labor-payment-dialog.tsx",
  "src/components/notifications/attendance-pending-row.tsx",
  "src/components/planning/week-view.tsx",
  "src/components/project/bank-release-chart.tsx",
  "src/components/settings/api-key-row.tsx",
  "src/components/ui/decimal-input.tsx",
  "src/components/ui/month-picker.tsx",
  "src/lib/invoices/invoice-totals.ts",
  "src/lib/planning/week.ts",
  "src/lib/projects/budget-display.ts",
  "src/lib/utils/calendar-month.ts",
  "src/lib/utils/format-percent.ts",
  "src/lib/utils/parse-money-input.ts",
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
