/**
 * S3-WEB-19 shell: the heading's day is the day in France (Europe/Paris), never
 * the reader's clock (TL 00:00Z). The test runs in UTC, as CI does.
 */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next-intl", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const vi_ = require("../../../messages/vi.json") as Record<string, unknown>;
  function resolve(obj: Record<string, unknown>, path: string): string {
    return (path.split(".").reduce<unknown>((acc, k) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
      return undefined;
    }, obj) as string) ?? path;
  }
  const makeT = (ns: string) => (key: string, params?: Record<string, unknown>) => {
    let str = resolve(vi_, `${ns}.${key}`);
    if (params) for (const [k, v] of Object.entries(params)) str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
    return str;
  };
  return { useLocale: () => "vi", useTranslations: (ns: string) => makeT(ns) };
});

import { DiagramHeading } from "@/components/diagrams/diagram-shell";

/** 23:30Z on 8 December 2026 is 00:30 on the 9th in Paris. */
const LATE = new Date("2026-12-08T23:30:00Z");

describe("DiagramHeading", () => {
  it("prints the Paris day at 23:30Z on the 8th: the 9th, in the shell's line", () => {
    render(<DiagramHeading title="Hoàn tiền" site="Nhà 5 – Vitry" asOf={LATE} />);
    expect(screen.getByTestId("diagram-subtitle").textContent).toBe("Nhà 5 – Vitry · đến 09/12/2026 · đơn vị: euro");
  });

  it("gives the same Paris day to a diagram's own line (the money flow)", () => {
    render(<DiagramHeading title="Tiền đi đâu" site="Nhà 5 – Vitry" asOf={LATE} subtitle={(site, date) => `${site} | ${date}`} />);
    expect(screen.getByTestId("diagram-subtitle").textContent).toBe("Nhà 5 – Vitry | 09/12/2026");
  });
});
