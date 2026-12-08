import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { ESLint, type Linter } from "eslint";
import { AD_HOC_FORMAT_LEGACY, AD_HOC_FORMAT_RULE } from "../../eslint.config.mjs";

/**
 * C6 lint rule (S3-WEB-1): no file but src/lib/utils/formatters.ts formats
 * money, percents, counts or dates by itself. Files that still do are listed
 * in AD_HOC_FORMAT_LEGACY until their calls move onto the module (wave 1).
 */

const root = path.resolve(__dirname, "../..");
const eslint = new ESLint({ cwd: root });

async function c6Hits(engine: ESLint, code: string, file: string): Promise<number> {
  const [result] = await engine.lintText(code, { filePath: path.join(root, file) });
  return result.messages.filter((m) => m.ruleId === "no-restricted-syntax").length;
}

const AD_HOC = [
  'export const a = (n: number) => new Intl.NumberFormat("fr-FR").format(n);',
  'export const b = (d: Date) => new Intl.DateTimeFormat("vi", { month: "long" }).format(d);',
  'export const c = (d: Date) => d.toLocaleDateString("en");',
  "export const d = (n: number) => n.toLocaleString();",
  "export const e = (d: Date) => d?.toLocaleTimeString();",
].join("\n");

describe("C6 lint rule", () => {
  it("stops a new file from formatting numbers or dates by itself", { timeout: 60_000 }, async () => {
    expect(await c6Hits(eslint, AD_HOC, "src/components/new-widget.tsx")).toBe(5);
    expect(await c6Hits(eslint, AD_HOC, "src/app/[locale]/(app)/projects/[id]/new/page.tsx")).toBe(5);
    expect(await c6Hits(eslint, 'import { useFormatter } from "next-intl";\nexport { useFormatter };', "src/lib/x.ts")).toBe(1);
    expect(await c6Hits(eslint, 'import { getFormatter } from "next-intl/server";\nexport { getFormatter };', "src/lib/x.ts")).toBe(1);
  });

  it("leaves types, case changes, the module itself and tests alone", { timeout: 60_000 }, async () => {
    const fine = [
      "export const o: Intl.DateTimeFormatOptions = { month: 'long' };",
      'export const u = (s: string) => s.toLocaleUpperCase("vi");',
      "export const k = (a: string, b: string) => a.localeCompare(b);",
      'import { useTranslations } from "next-intl";\nexport { useTranslations };',
    ].join("\n");
    expect(await c6Hits(eslint, fine, "src/components/new-widget.tsx")).toBe(0);
    expect(await c6Hits(eslint, AD_HOC, "src/lib/utils/formatters.ts")).toBe(0);
    expect(await c6Hits(eslint, AD_HOC, "src/components/__tests__/new-widget.test.tsx")).toBe(0);
  });

  it("lists only legacy files that exist and still format by themselves", { timeout: 120_000 }, async () => {
    // The same rule with no exemption, to see what each listed file still does.
    const strict = new ESLint({
      cwd: root,
      overrideConfig: { rules: { "no-restricted-syntax": AD_HOC_FORMAT_RULE as Linter.RuleEntry } },
    });
    for (const file of AD_HOC_FORMAT_LEGACY) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
      const [result] = await strict.lintFiles([path.join(root, file)]);
      const hits = result.messages.filter((m) => m.ruleId === "no-restricted-syntax").length;
      expect(hits, `${file} no longer formats by itself: remove it from AD_HOC_FORMAT_LEGACY`).toBeGreaterThan(0);
    }
  });
});
