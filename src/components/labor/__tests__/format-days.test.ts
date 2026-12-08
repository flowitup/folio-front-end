import { describe, it, expect } from "vitest";
import { formatBonusDays, formatDays } from "../format-days";

describe("formatDays", () => {
  it("writes the C6 form in every language", () => {
    expect(formatDays(2.5, "fr")).toBe("2,5");
    expect(formatDays(2.5, "en")).toBe("2,5");
    expect(formatDays(1039.5, "vi")).toBe("1\u202f039,5");
    expect(formatDays(5, "fr")).toBe("5");
    expect(formatDays(5.25, "fr")).toBe("5,25");
    expect(formatBonusDays(1.5, "fr")).toBe("1,5");
    expect(formatBonusDays(2, "fr")).toBe("2");
  });
});
