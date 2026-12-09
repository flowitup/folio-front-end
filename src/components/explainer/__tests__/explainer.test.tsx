/**
 * The equation's operator (S3-WEB-20, piece 1 step 1 of tl-plan §8.1): "−"
 * between the parts by default, so the two built explainers do not change,
 * and "+" when the equation adds its parts up ("Lương chưa trả": month +
 * month = the total owed). Vitry's figures of the TL's look list.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import viMessages from "@/messages/vi.json";
import { Explainer, type ExplainerEquation } from "@/components/explainer/explainer";

const owed: ExplainerEquation = {
  start: { key: "m-2026-11", amount: "8 717,50 €", label: "Tháng 11/2026 · còn nợ" },
  minus: [{ key: "m-2026-12", amount: "5 032,50 €", label: "Tháng 12/2026 · còn nợ" }],
  result: { key: "owed", amount: "13 750,00 €", label: "Lương chưa trả" },
  reading: "Đọc là: 8 717,50 € cộng 5 032,50 €, bằng 13 750,00 €.",
};

async function operators(equation: ExplainerEquation): Promise<string[]> {
  render(
    <NextIntlClientProvider locale="vi" messages={viMessages}>
      <Explainer figure="Lương chưa trả" state={{ status: "ready", equation }} data-testid="t" />
    </NextIntlClientProvider>
  );
  await userEvent.click(screen.getByRole("button", { name: "Số này tính thế nào: Lương chưa trả" }));
  const row = screen.getByTestId("t-equation");
  return Array.from(row.querySelectorAll('span[aria-hidden="true"]')).map((el) => el.textContent ?? "");
}

describe("Explainer equation operator", () => {
  it("draws − between the parts when none is given (the built explainers)", async () => {
    expect(await operators(owed)).toEqual(["−", "="]);
  });

  it("draws + between the parts when the equation adds them up", async () => {
    expect(await operators({ ...owed, operator: "+" })).toEqual(["+", "="]);
    expect(screen.getByTestId("t-result-amount").textContent).toBe("13 750,00 €");
  });
});
