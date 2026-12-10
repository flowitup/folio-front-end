/**
 * An amount inside a sentence is set in the figures' face, where the thin
 * space between thousands shows ("1 861,20 €", not "1861,20 €").
 */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { formatEUR } from "@/lib/utils/formatters";
import { AmountText } from "../amount-text";

describe("AmountText", () => {
  it("wraps each amount, and only the amounts, in .num; the text is unchanged", () => {
    const text = `6 khoản chi không thuộc quỹ nào · ${formatEUR(1861.2)}, trong đó ${formatEUR(-94.8)} trả hàng`;
    const { container } = render(
      <p>
        <AmountText>{text}</AmountText>
      </p>
    );
    expect(container.textContent).toBe(text);
    const nums = [...container.querySelectorAll(".num")].map((el) => el.textContent);
    expect(nums).toEqual([formatEUR(1861.2), formatEUR(-94.8)]);
    // The group separator is there: the fix is the face, not the string.
    expect(nums[0]).toMatch(/^1 861,20 €$/);
  });

  it("leaves a sentence without an amount as it is", () => {
    const { container } = render(<AmountText>6 khoản chi · 69 %</AmountText>);
    expect(container.querySelector(".num")).toBeNull();
    expect(container.textContent).toBe("6 khoản chi · 69 %");
  });
});
