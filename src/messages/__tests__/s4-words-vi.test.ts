/**
 * S4-W-1 (Sprint 4 words, owner 2026-12-08 20:26Z): the Vietnamese values each
 * row changes, and the ones it must leave alone. Table: sprint-4/dev/words.md.
 * Keys are never renamed and en/fr are not touched, so this file reads vi only.
 */

import { describe, it, expect } from "vitest";
import en from "../en.json";
import vi from "../vi.json";

/** Walk a dot-path into a nested object and return the leaf value. */
function at(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

describe("S4-W-1 [5a] the purse tile says \"Tiền đã về quỹ\"", () => {
  it("names the purse figure \"Tiền đã về quỹ\", on the tile and in its dial tooltip", () => {
    expect(at(vi, "invoices.summary.released")).toBe("Tiền đã về quỹ");
    expect(at(vi, "invoices.summary.ofReleased")).toBe("trên {amount} đã về quỹ");
  });

  it("leaves the Giải ngân rows and the bank card's words alone", () => {
    expect(at(vi, "projects.type.released_funds")).toBe("Vốn đã giải ngân");
    expect(at(vi, "projects.bankRelease.headlineMeta")).toContain("chưa giải ngân");
  });

  it("does not touch English", () => {
    expect(at(en, "invoices.summary.released")).toBe("Released");
  });
});
