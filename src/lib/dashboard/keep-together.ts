/**
 * Where a printed line of "Tổng quan công ty" may break (J3 CO-1; design
 * `company-overview.md`, "Counts never break"). Seen live at 1280 on the
 * tiles: "Quá hạn · 2 / hóa đơn", "đến / 09/12/2026", a line opening on "·".
 *
 * - a number and the word after it stay together ("2 hóa đơn", "20 khoản",
 *   "10 ngày"; the two-syllable units "công trình", "hóa đơn", "ngân sách"
 *   whole);
 * - a word and the full date after it stay together ("đến 09/12/2026");
 * - a "·" never starts a line: it holds on to the word before it.
 *
 * Only spaces change (to U+00A0); no word, figure or order does.
 */
const NBSP = " ";

export function keepTogether(text: string): string {
  return text
    .replace(/(\d) (công trình|hóa đơn|ngân sách|\p{L}+)/gu, (_m, digit: string, word: string) => `${digit}${NBSP}${word.replace(/ /g, NBSP)}`)
    .replace(/ (?=\d{2}\/\d{2}\/\d{4})/g, NBSP)
    .replace(/ ·/g, `${NBSP}·`);
}
