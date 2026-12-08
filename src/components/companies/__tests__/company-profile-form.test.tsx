/**
 * CompanyProfileForm — a company admin edits their own company profile. The
 * API masks SIRET / TVA / IBAN / BIC for them ("····7890189"); a masked value
 * must never be shown as the field's value nor sent back, or saving would
 * overwrite the real bank details with the mask.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import type { Company } from "@/types/companies";

vi.mock("next-intl", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const en = require("../../../messages/en.json") as Record<string, unknown>;
  function resolve(obj: Record<string, unknown>, path: string): string {
    return (path.split(".").reduce<unknown>((acc, k) => {
      if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[k];
      return undefined;
    }, obj) as string) ?? path;
  }
  // Fills {name} placeholders, so the legal lines' sentences can be read whole.
  const fill = (text: string, params?: Record<string, unknown>) =>
    params ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : text;
  return {
    useTranslations: (ns: string) => (key: string, params?: Record<string, unknown>) =>
      fill(resolve(en, `${ns}.${key}`), params),
  };
});

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/app/[locale]/(app)/settings/_actions/companies-actions", () => ({
  updateCompanyAction: vi.fn(),
  fetchCompanyAction: vi.fn(),
}));

import {
  fetchCompanyAction,
  updateCompanyAction,
} from "@/app/[locale]/(app)/settings/_actions/companies-actions";
import { CompanyProfileForm, buildCompanyUpdatePayload, initialProfileValues } from "../company-profile-form";

const mockUpdate = vi.mocked(updateCompanyAction);
const mockFetch = vi.mocked(fetchCompanyAction);

function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: "c1",
    legal_name: "Maison Lavandou",
    address: "12 rue des Oliviers",
    siret: "····8900012",
    tva_number: "····78901",
    iban: "····7890189",
    bic: "····PPXXX",
    logo_url: null,
    default_payment_terms: null,
    prefix_override: null,
    created_by: "u1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUpdate.mockImplementation(async (_id, payload) => ({
    ok: true,
    data: { ...makeCompany(), ...payload } as Company,
  }));
  // An API without the legal-lines registry: the section is not drawn.
  mockFetch.mockResolvedValue({ ok: true, data: makeCompany() });
});

describe("CompanyProfileForm", () => {
  it("starts masked fields empty, with the mask only as a placeholder", () => {
    render(<CompanyProfileForm company={makeCompany()} />);
    const iban = screen.getByLabelText("IBAN") as HTMLInputElement;
    expect(iban.value).toBe("");
    expect(iban.placeholder).toBe("····7890189");
    expect((screen.getByLabelText(/Legal name/) as HTMLInputElement).value).toBe("Maison Lavandou");
  });

  it("does not send masked SIRET / TVA / IBAN / BIC back when they were not edited", async () => {
    const onSaved = vi.fn();
    render(<CompanyProfileForm company={makeCompany()} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText(/Legal name/), { target: { value: "Maison Lavandou SARL" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const payload = mockUpdate.mock.calls[0][1];
    expect(payload.legal_name).toBe("Maison Lavandou SARL");
    for (const key of ["siret", "tva_number", "iban", "bic"] as const) {
      expect(payload).not.toHaveProperty(key);
    }
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("sends a sensitive field only once the admin types a new value", async () => {
    render(<CompanyProfileForm company={makeCompany()} />);

    fireEvent.change(screen.getByLabelText("IBAN"), {
      target: { value: "FR7630006000011234567890189" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const payload = mockUpdate.mock.calls[0][1];
    expect(payload.iban).toBe("FR7630006000011234567890189");
    expect(payload).not.toHaveProperty("bic");
    expect(payload).not.toHaveProperty("siret");
  });

  it("marks the fields the API rejected with a specific message", async () => {
    mockUpdate.mockResolvedValue({
      ok: false,
      error: { code: "validation", message: "Validation error.", fields: ["siret", "iban"] },
    });
    render(<CompanyProfileForm company={makeCompany()} />);

    fireEvent.change(screen.getByLabelText("SIRET"), { target: { value: "552 100 554 0002" } });
    fireEvent.change(screen.getByLabelText("IBAN"), { target: { value: "FR7630006000011234567890188" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    expect(await screen.findByText("SIRET must be 14 digits.")).toBeInTheDocument();
    expect(screen.getByText(/This IBAN is not valid/)).toBeInTheDocument();
    expect(screen.getByLabelText("SIRET")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("BIC / SWIFT")).not.toHaveAttribute("aria-invalid");

    // Editing the field clears its error.
    fireEvent.change(screen.getByLabelText("SIRET"), { target: { value: "552 100 554 00025" } });
    await waitFor(() => expect(screen.queryByText("SIRET must be 14 digits.")).toBeNull());
    expect(screen.getByText(/This IBAN is not valid/)).toBeInTheDocument();
  });

  it("caps legal name, address and terms, and names an over-long field the API refused", async () => {
    mockUpdate.mockResolvedValue({
      ok: false,
      error: { code: "validation", message: "Validation error.", fields: ["legal_name", "default_payment_terms"] },
    });
    render(<CompanyProfileForm company={makeCompany()} />);
    const legalName = screen.getByRole("textbox", { name: /legal name/i });
    expect(legalName).toHaveAttribute("maxLength", "255");
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    // (This mock does not fill {max}.)
    expect(await screen.findByText(/^The legal name can be up to/)).toBeInTheDocument();
    expect(screen.getByText(/^The payment terms can be up to/)).toBeInTheDocument();
    expect(legalName).toHaveAttribute("aria-invalid", "true");
  });

  it("removes a stored (masked) value on save, and Undo keeps it", async () => {
    render(<CompanyProfileForm company={makeCompany()} />);

    // One per masked field, in form order: SIRET, TVA, IBAN, BIC.
    const removeButtons = screen.getAllByRole("button", { name: /Remove the stored value/ });
    expect(removeButtons).toHaveLength(4);
    fireEvent.click(removeButtons[2]);
    expect(screen.getByText("Removed when you save.")).toBeInTheDocument();
    expect((screen.getByLabelText("IBAN") as HTMLInputElement).placeholder).toBe("");
    fireEvent.click(removeButtons[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Undo" })[0]);
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const payload = mockUpdate.mock.calls[0][1];
    expect(payload.iban).toBeNull();
    expect(payload).not.toHaveProperty("siret");
    expect(payload).not.toHaveProperty("bic");
  });

  it("typing a value after Remove replaces the stored value instead", () => {
    const company = makeCompany();
    const values = { ...initialProfileValues(company), iban: "FR7630006000011234567890189" };
    expect(buildCompanyUpdatePayload(company, values, new Set(["iban"])).iban).toBe("FR7630006000011234567890189");
  });

  it("sends an emptied logo, payment terms and prefix as null so the save clears them", () => {
    const company = makeCompany({
      logo_url: "https://example.com/logo.png",
      default_payment_terms: "30 jours",
      prefix_override: "QAA",
    });
    const values = { ...initialProfileValues(company), logo_url: "", default_payment_terms: " ", prefix_override: "" };
    expect(buildCompanyUpdatePayload(company, values)).toMatchObject({
      logo_url: null,
      default_payment_terms: null,
      prefix_override: null,
    });
  });

  it("prefills full values (platform ops) and still omits them when unchanged", () => {
    const company = makeCompany({ iban: "FR7630006000011234567890189", bic: "BNPAFRPPXXX" });
    const values = initialProfileValues(company);
    expect(values.iban).toBe("FR7630006000011234567890189");
    expect(buildCompanyUpdatePayload(company, values)).not.toHaveProperty("iban");
  });
});

/**
 * C3 (owner card 3 = A; po.md §3.3; PO Note 2 of wave 6): the section "Legal
 * lines on quotes and invoices", drawn from the API's registry
 * (`legal_mentions_schema`, back end `e26bc1e`) and saved by the same button.
 */
describe("CompanyProfileForm, legal lines (C3)", () => {
  const FIELDS: [string, string, string, "devis" | "facture" | "both"][] = [
    ["forme_juridique_capital", "Forme juridique et capital", "", "both"],
    ["immatriculation", "Immatriculation (RCS, RNE ou Répertoire des métiers)", "", "both"],
    ["decennale_assureur", "Assurance décennale : nom de l'assureur", "Assurance décennale", "both"],
    ["decennale_coordonnees", "Assurance décennale : coordonnées de l'assureur ou du garant", "Coordonnées de l'assureur ou du garant", "both"],
    ["decennale_couverture", "Assurance décennale : couverture géographique", "Couverture géographique de l'assurance décennale", "both"],
    ["decennale_contrat", "Assurance décennale : n° de contrat", "N° de contrat d'assurance décennale", "both"],
    ["rc_pro", "Assurance RC professionnelle (assureur, n°)", "Assurance RC professionnelle", "both"],
    ["penalites_retard", "Taux des pénalités de retard", "Pénalités de retard", "facture"],
    ["indemnite_recouvrement", "Indemnité forfaitaire de recouvrement", "Indemnité forfaitaire pour frais de recouvrement", "facture"],
    ["escompte", "Escompte pour paiement anticipé", "Escompte pour paiement anticipé", "facture"],
    ["mention_tva", "Mention de TVA particulière", "", "both"],
    ["devis_gratuit_ou_payant", "Devis gratuit ou payant", "", "devis"],
    ["mediateur", "Médiateur de la consommation", "Médiateur de la consommation", "both"],
    ["gestion_dechets", "Gestion des déchets", "Gestion des déchets", "devis"],
    ["categorie_operation", "Catégorie de l'opération", "Catégorie de l'opération", "facture"],
    ["option_tva_debits", "Option TVA sur les débits", "", "facture"],
  ];
  // The registry as GET /companies/<id> sends it on e26bc1e.
  const SCHEMA = {
    fields: FIELDS.map(([key, name, label, prints_on], i) => ({
      key,
      name,
      label,
      prints_on,
      max_length: 300,
      order: i + 1,
    })),
    extra_lines: { key: "extra_lines", max_lines: 5, max_length: 300, prints_on: ["devis", "facture", "both"] as const },
  };

  function withLines(overrides: Partial<Company> = {}): Company {
    return makeCompany({
      legal_mentions: {
        forme_juridique_capital: "SARL au capital de 10 000 €",
        penalites_retard: "trois fois le taux d'intérêt légal",
      },
      legal_mentions_schema: { ...SCHEMA, extra_lines: { ...SCHEMA.extra_lines, prints_on: [...SCHEMA.extra_lines.prints_on] } },
      ...overrides,
    });
  }

  const save = () => fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

  it("draws the 16 fields in the server's order, each with its French term, and the PO's texts", () => {
    render(<CompanyProfileForm company={withLines()} />);
    const section = screen.getByTestId("company-legal-mentions");
    expect(section).toHaveTextContent("Legal lines on quotes and invoices");
    expect(section).toHaveTextContent("write them in French. An empty field prints nothing.");
    expect(section).toHaveTextContent("Printed only on documents created from now on. Existing documents do not change.");

    const rows = within(section).getAllByTestId(/^legal-mention-[a-z_]+$/);
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(FIELDS.map(([key]) => `legal-mention-${key}`));

    // UI-language name, then the server's French term on its own line, lang="fr", no brackets.
    const rate = screen.getByLabelText(/^Late-payment penalty rate/) as HTMLInputElement;
    expect(rate.value).toBe("trois fois le taux d'intérêt légal");
    const frenchTerm = within(screen.getByTestId("legal-mention-penalites_retard")).getByText("Taux des pénalités de retard");
    expect(frenchTerm).toHaveAttribute("lang", "fr");
    expect(screen.getByTestId("legal-mention-immatriculation")).not.toHaveTextContent("((");

    // Where each line prints, with the label the server adds (or the text alone).
    expect(screen.getByTestId("legal-mention-indemnite_recouvrement")).toHaveTextContent(
      "Prints on invoices as: Indemnité forfaitaire pour frais de recouvrement : …"
    );
    expect(screen.getByTestId("legal-mention-forme_juridique_capital")).toHaveTextContent(
      "Prints on quotes and invoices, your text only."
    );
    expect(screen.getByTestId("legal-mention-devis_gratuit_ou_payant")).toHaveTextContent("Prints on quotes, your text only.");

    // The two hints of Q6, under rows 9 and 10 only.
    expect(screen.getByTestId("legal-mention-penalites_retard")).toHaveTextContent("Enter the late-payment interest rate only.");
    expect(screen.getByTestId("legal-mention-indemnite_recouvrement")).toHaveTextContent(
      "your line replaces the built-in one."
    );
    expect(section.textContent?.match(/late-payment interest rate only/g)).toHaveLength(1);
    // No placeholder in a legal field.
    expect(rate).not.toHaveAttribute("placeholder");
  });

  it("does not send the legal lines when none changed", async () => {
    render(<CompanyProfileForm company={withLines()} />);
    fireEvent.change(screen.getByLabelText(/Legal name/), { target: { value: "Maison Lavandou SARL" } });
    save();
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1]).not.toHaveProperty("legal_mentions");
  });

  it("sends every line, whole and trimmed, when one changed; a cleared field is left out", async () => {
    render(<CompanyProfileForm company={withLines()} />);
    fireEvent.change(screen.getByLabelText(/^Fixed indemnity for recovery costs/), {
      target: { value: "  40 € (art. L441-10 du Code de commerce) " },
    });
    fireEvent.change(screen.getByLabelText(/^Legal form and share capital/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Line 1" }), { target: { value: "Membre d'une association agréée" } });
    fireEvent.change(screen.getByLabelText("Prints on"), { target: { value: "facture" } });
    save();

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1].legal_mentions).toEqual({
      penalites_retard: "trois fois le taux d'intérêt légal",
      indemnite_recouvrement: "40 € (art. L441-10 du Code de commerce)",
      extra_lines: [{ text: "Membre d'une association agréée", prints_on: "facture" }],
    });
  });

  it("keeps a too-long text whole, says so, sends nothing and focuses the field", async () => {
    render(<CompanyProfileForm company={withLines()} />);
    const pasted = "x".repeat(400);
    const field = screen.getByLabelText(/^Early-payment discount/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: pasted } });
    expect(field.value).toBe(pasted);
    expect(field).not.toHaveAttribute("maxLength");
    expect(screen.getByTestId("legal-mention-escompte")).toHaveTextContent("At most 300 characters. This line has 400.");
    expect(field).toHaveAttribute("aria-invalid", "true");

    save();
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("allows five free lines at most", () => {
    render(<CompanyProfileForm company={withLines()} />);
    const add = screen.getByRole("button", { name: "Add line" });
    for (let i = 0; i < 5; i++) fireEvent.click(add);
    expect(screen.getAllByRole("textbox", { name: /^Line \d$/ })).toHaveLength(5);
    expect(add).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove line 5" }));
    expect(add).toBeEnabled();
  });

  it("reads the registry when the company came from the list, and starts from the stored lines", async () => {
    mockFetch.mockResolvedValue({ ok: true, data: withLines() });
    render(<CompanyProfileForm company={makeCompany({ legal_mentions: {} })} />);
    expect(screen.getByTestId("legal-mentions-loading")).toBeInTheDocument();
    const rate = (await screen.findByLabelText(/^Late-payment penalty rate/)) as HTMLInputElement;
    expect(rate.value).toBe("trois fois le taux d'intérêt légal");
    expect(mockFetch).toHaveBeenCalledWith("c1");
  });

  it("draws no section, and no error, for an API without the registry", async () => {
    render(<CompanyProfileForm company={makeCompany()} />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId("company-legal-mentions")).toBeNull());
  });

  it("offers Try again when the registry cannot be read, and never sends the lines meanwhile", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, error: { code: "generic", message: "x" } });
    mockFetch.mockResolvedValueOnce({ ok: true, data: withLines() });
    render(<CompanyProfileForm company={makeCompany()} />);
    const retry = await screen.findByTestId("legal-mentions-load-error-retry");
    expect(screen.getByTestId("legal-mentions-load-error")).toHaveTextContent("An unexpected error occurred. Please try again.");

    save();
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    expect(mockUpdate.mock.calls[0][1]).not.toHaveProperty("legal_mentions");

    fireEvent.click(retry);
    expect(await screen.findByLabelText(/^Late-payment penalty rate/)).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("a refusal of the legal lines shows the form's generic error and keeps the text", async () => {
    mockUpdate.mockResolvedValue({
      ok: false,
      error: { code: "validation", message: "Validation error.", fields: ["legal_mentions"] },
    });
    render(<CompanyProfileForm company={withLines()} />);
    const field = screen.getByLabelText(/^Consumer mediator/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Médiateur Démo" } });
    save();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("An unexpected error occurred. Please try again."));
    expect(field.value).toBe("Médiateur Démo");
  });

  it("offline: says the save did not happen, sends nothing and keeps the text", async () => {
    const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    try {
      render(<CompanyProfileForm company={withLines()} />);
      const field = screen.getByLabelText(/^Consumer mediator/) as HTMLInputElement;
      fireEvent.change(field, { target: { value: "Médiateur Démo" } });
      save();
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Not saved: no network"));
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(field.value).toBe("Médiateur Démo");
    } finally {
      onLine.mockRestore();
    }
  });

  describe("asks before leaving with unsaved input (B11, PO Note 2 item 7)", () => {
    // A link of the app to another page, outside the form (as the sidebar's).
    let link: HTMLAnchorElement | null = null;
    afterEach(() => link?.remove());
    function renderWithLink(company: Company) {
      const view = render(<CompanyProfileForm company={company} />);
      link = document.createElement("a");
      link.href = "/en/projects";
      link.textContent = "Projects";
      document.body.appendChild(link);
      return view;
    }
    const leave = () => fireEvent.click(screen.getByRole("link", { name: "Projects" }));

    it("asks once a legal line is typed", async () => {
      renderWithLink(withLines());
      const field = screen.getByLabelText(/^Consumer mediator/);
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: "Médiateur Démo" } });
      leave();
      expect(await screen.findByRole("alertdialog")).toHaveTextContent("Leave this page?");
    });

    it("asks nothing when the registry arrives by itself and fills the stored lines", async () => {
      mockFetch.mockResolvedValue({ ok: true, data: withLines() });
      renderWithLink(makeCompany({ legal_mentions: {} }));
      fireEvent.focus(screen.getByLabelText(/Legal name/));
      await screen.findByLabelText(/^Late-payment penalty rate/);
      leave();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });

    it("still asks for profile input typed before the registry arrived", async () => {
      let answer: (value: { ok: true; data: Company }) => void = () => {};
      mockFetch.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }) as ReturnType<typeof fetchCompanyAction>
      );
      renderWithLink(makeCompany({ legal_mentions: {} }));
      const name = screen.getByLabelText(/Legal name/);
      fireEvent.focus(name);
      fireEvent.change(name, { target: { value: "Maison Lavandou SARL" } });
      await act(async () => answer({ ok: true, data: withLines() }));
      await screen.findByLabelText(/^Late-payment penalty rate/);
      leave();
      expect(await screen.findByRole("alertdialog")).toHaveTextContent("Leave this page?");
    });

    it("asks nothing once the lines are saved", async () => {
      renderWithLink(withLines());
      const field = screen.getByLabelText(/^Consumer mediator/);
      fireEvent.focus(field);
      fireEvent.change(field, { target: { value: "Médiateur Démo" } });
      save();
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
      leave();
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
  });
});
