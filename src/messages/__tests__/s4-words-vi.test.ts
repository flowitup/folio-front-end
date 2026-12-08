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

describe("S4-W-1 [D5] a built-in payment method is \"Có sẵn\"", () => {
  it("names the built-in method \"Có sẵn\" on the badge, the card's sentence and its two errors", () => {
    expect(at(vi, "paymentMethods.builtin")).toBe("Có sẵn");
    expect(at(vi, "paymentMethods.description")).toMatch(
      /Phương thức có sẵn không thể xóa nhưng có thể đổi tên\.$/
    );
    expect(at(vi, "paymentMethods.errors.builtin_protected")).toBe("Không thể xóa phương thức có sẵn.");
    expect(at(vi, "paymentMethods.errors.builtin_company_flag")).toBe(
      "Phương thức có sẵn của doanh nghiệp luôn do doanh nghiệp chi trả."
    );
  });

  it("keeps \"Mặc định khi trả lương\" for the wage default, the one meaning of \"Mặc định\" on that card", () => {
    expect(at(vi, "paymentMethods.wageDefault.label")).toBe("Mặc định khi trả lương");
    expect(at(vi, "paymentMethods.wageDefault.hint")).toBe("Mặc định khi trả lương · đổi được");
    const paymentMethods = JSON.stringify(at(vi, "paymentMethods"));
    expect(paymentMethods).not.toMatch(/[Pp]hương thức mặc định/);
  });
});

describe("S4-W-1 [18A] not logged yet today reads \"Chưa chấm\"", () => {
  it("adds \"Chưa chấm\" as a new key for today's roster and keeps \"Vắng mặt\" for a past day", () => {
    // The server's roster status "absent" means "no labor entry on that date".
    // day-roster.tsx shows statusNotLogged on today's roster, statusAbsent on a day before.
    expect(at(vi, "labor.roster.statusNotLogged")).toBe("Chưa chấm");
    expect(at(vi, "labor.roster.statusAbsent")).toBe("Vắng mặt");
  });

  it("keeps the two statuses of a logged day", () => {
    expect(at(vi, "labor.roster.statusPresent")).toBe("Có mặt");
    expect(at(vi, "labor.roster.statusPending")).toBe("Đang chờ");
  });

  it("gives the new key its working English text, existing English unchanged", () => {
    expect(at(en, "labor.roster.statusNotLogged")).toBe("Not logged");
    expect(at(en, "labor.roster.statusAbsent")).toBe("Absent");
  });
});
