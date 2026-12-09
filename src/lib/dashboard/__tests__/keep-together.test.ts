import { describe, it, expect } from "vitest";
import { keepTogether } from "../keep-together";

const NB = " ";
/** The places a browser may still break a line: the plain spaces left. */
const breaks = (s: string) => s.split(" ");

describe("keepTogether (S3-WEB-17, live look 1280)", () => {
  it("keeps a count with its unit, the two-syllable units whole", () => {
    expect(keepTogether("Quá hạn · 2 hóa đơn")).toBe(`Quá hạn${NB}· 2${NB}hóa${NB}đơn`);
    expect(keepTogether("20 khoản · 8 công trình")).toBe(`20${NB}khoản${NB}· 8${NB}công${NB}trình`);
    expect(keepTogether("quá hạn 10 ngày")).toBe(`quá hạn 10${NB}ngày`);
  });

  it("keeps the date with the word before it and never opens a line on ·", () => {
    expect(breaks(keepTogether("12/2026 · đến 09/12/2026"))).toEqual([`12/2026${NB}·`, `đến${NB}09/12/2026`]);
    expect(keepTogether("Mỗi thợ, mỗi tháng tính riêng · đến 09/12/2026")).toBe(`Mỗi thợ, mỗi tháng tính riêng${NB}· đến${NB}09/12/2026`);
    expect(keepTogether("Đến 09/12/2026 · âm = đã chi nhiều hơn số đã về quỹ").startsWith(`Đến${NB}09/12/2026${NB}·`)).toBe(true);
  });

  it("changes spaces only: words, figures and order stay", () => {
    const fr = "En retard · 2 factures";
    const en = "1 overdue client invoice · 27 600,00 €";
    for (const s of ["Cần chú ý xếp trước · đơn vị: euro · đến 09/12/2026", fr, en, "Ổn", ""]) {
      expect(keepTogether(s).replace(/ /g, " ")).toBe(s.replace(/ /g, " "));
    }
    expect(keepTogether(fr)).toBe(`En retard${NB}· 2${NB}factures`);
  });
});
