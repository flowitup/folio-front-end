/**
 * L0-23 a (J1-028): on Báo giá and Hóa đơn the import button sat beside the
 * "NHÁP" (draft) chips and read "Nhập", one diacritic away from it. It names
 * what it takes: a file. The library's own import button is a separate key and
 * keeps its word.
 */
import { describe, it, expect } from "vitest";
import vi from "../vi.json";
import en from "../en.json";
import fr from "../fr.json";

describe("billing import button wording (L0-23 a)", () => {
  it("says it imports from a file, in the three languages", () => {
    expect(vi.billing.import.button).toBe("Nhập từ tệp");
    expect(en.billing.import.button).toBe("Import from file");
    expect(fr.billing.import.button).toBe("Importer un fichier");
  });

  it("leaves the library's import button alone", () => {
    expect(vi.bibliotheque.import.button).toBe("Nhập");
    expect(en.bibliotheque.import.button).toBe("Import");
    expect(fr.bibliotheque.import.button).toBe("Importer");
  });
});
