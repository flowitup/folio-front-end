/**
 * S3-WEB-19, "Tiền của công trình đi đâu" (po.md §17.7 row 1; gate C6, C8, C9):
 * the rows of one site's money flow, read from the invoice list's
 * `money_flow` (back end C6) and `spent_by_purse_and_type` (S3-BE-11). One
 * parser for the money-flow page and for block 3 of the site overview (TL
 * 00:03Z): both read this model, never the answer a second time.
 *
 * The web adds nothing up (§17.2 rule 3). Every amount is one field of the
 * answer, parsed for display only: `money_flow` gives decimal strings, the
 * purse split gives numbers. The identity line is the server's own parts and
 * is built only when the server says `balanced`; otherwise the page shows
 * the error state (TL, C6). A part of 0 is left out of the line, as in D3's
 * drawings; an inflow kind the server does not send is not printed (PO W3-5).
 * An inflow kind the web does not know, or a missing or unreadable amount,
 * gives the error state too ("invalid"), never a dropped row or a silent 0
 * (TL pre-read of 23:31Z, rule of 23:15Z, gate C13): the printed rows must
 * account for the server's totals.
 *
 * The picture's node labels and block 3's sums are served too (back end
 * `a1f1291` + `f6cded4`, TL 00:02Z, 00:03Z, 00:14Z): `purse_in`,
 * `spent_by_type`, `credit_notes`, `cash_advanced_count`,
 * `company_spent_with_cash` and `as_of`. Each is checked against the rows or
 * cells it is made of, in cents and in counts, never printed from the check;
 * a field that disagrees is "invalid". Absent (an API from before them): the
 * model has no node labels and no picture, and the table stays whole. The
 * three types that do not add up to `spent`, or a link below zero, also give
 * no picture (TL 00:12Z), never the error state: the data is right, "Thử lại"
 * could not help.
 */
import type { SpentByPurse } from "@/lib/api/invoice-api";
import type { RefundableSummary } from "@/types/invoice";

export type InflowSource = "client_payments" | "releases" | "bank_refunds" | "personal_added";
export type Purse = "company" | "personal";
export type SpendType = "labor" | "materials_services" | "others";
export type SpendPurse = "company" | "personal" | "unassigned";

export interface MoneyFlowInflow {
  source: InflowSource;
  purse: Purse;
  /** Decimal string, euros. */
  total: string;
  /** Null for `personal_added` (a remainder, not a count of rows). */
  count: number | null;
}

/** `money_flow` of GET /projects/<id>/invoices (back end C6); null without `project:view_budget`. */
export interface MoneyFlow {
  inflows: MoneyFlowInflow[];
  in_total: string;
  unassigned: string;
  company_below_zero: string;
  spent: string;
  cash_advanced: string;
  company_left: string;
  personal_left: string;
  purses: { company: string; personal: string };
  balanced: boolean;
  /** Back end `a1f1291`: the inflow rows into each purse, added by the server. Absent on an API from before it. */
  purse_in?: { company: string; personal: string };
  /** `a1f1291`: each type over the three purses of `spent_by_purse_and_type`, added by the server. */
  spent_by_type?: Record<SpendType, { total: string; count: number }>;
  /** `a1f1291`: the credit notes of the three purses, same sign as the cells; already inside `spent_by_type`. */
  credit_notes?: { total: string; count: number };
  /** `a1f1291`: how many cash advances make `cash_advanced`. */
  cash_advanced_count?: number;
  /** `f6cded4`: the company purse's spending plus `cash_advanced` (block 3's "Quỹ công ty"). */
  company_spent_with_cash?: string;
  /** `f6cded4`: the server's business day of the answer, "YYYY-MM-DD". */
  as_of?: string | null;
}

export type OutflowKey = SpendType | "cash_advanced" | "company_left" | "personal_left";
export type IdentityKey =
  | "in_total"
  | "unassigned"
  | "company_below_zero"
  | "spent"
  | "cash_advanced"
  | "company_left"
  | "personal_left";

export interface FlowRow<K extends string> {
  key: K;
  /** Euros, one field of the answer. */
  amount: number;
  count: number | null;
}

/** A total and its count, both read from one field of the answer. */
export interface AmountCount {
  amount: number;
  count: number;
}

/** The picture's node labels: four fields of `a1f1291`, each checked against what it is made of. */
export interface MoneyFlowNodes {
  /** `purse_in`: what came into each purse. */
  purseIn: Record<Purse, number>;
  /** `spent_by_type`: each type over the three purses, in the fixed order; an empty type is left out. */
  types: (FlowRow<SpendType> & { count: number })[];
  /** `credit_notes`: the credit notes inside the types, as served (zero or below); count 0 when none. */
  creditNotes: AmountCount;
  /** `cash_advanced_count`: how many cash advances make `cash_advanced`. */
  cashAdvancedCount: number;
}

export interface MoneyFlowRows {
  inflows: (FlowRow<InflowSource> & { purse: Purse })[];
  /** Euros the company purse is below zero; null when it is not. The W3-2 sentence goes with this, never with `picture` alone. */
  companyBelowZero: number | null;
  fromCompany: FlowRow<OutflowKey>[];
  fromPersonal: FlowRow<OutflowKey>[];
  unassigned: FlowRow<SpendType>[];
  /** Each purse's own total and count (`spent_by_purse_and_type.*.total`, `.count`), read, never added. */
  purseSpent: Record<SpendPurse, AmountCount>;
  /** `cash_advanced` in euros (0 when there is none). */
  cashAdvanced: number;
  /** The node labels; null on an API from before `a1f1291` (then no picture). */
  nodes: MoneyFlowNodes | null;
  /** `company_spent_with_cash`, checked against its two parts; null on an API from before `f6cded4`. */
  companySpentWithCash: number | null;
  /** `as_of` when it reads "YYYY-MM-DD"; null otherwise, and the page prints `parisDayKey()`. */
  asOf: string | null;
  /**
   * The three types of `spent_by_type` add up to `spent` to the cent and none is below zero (TL 00:50Z);
   * null without node labels. Block 3 prints its type rows only when true and never redoes the sum.
   */
  typesAddUp: boolean | null;
  /**
   * The ribbon picture can be drawn: the company purse is not below zero (C8), `typesAddUp` is true and
   * no link is below zero (TL 00:12Z). Otherwise the wide page shows "Dạng bảng" alone.
   */
  picture: boolean;
  identity: { left: FlowRow<IdentityKey>[]; right: FlowRow<IdentityKey>[] };
}

export type MoneyFlowModel =
  | { status: "hidden" }
  | { status: "unbalanced" }
  | { status: "invalid" }
  | ({ status: "ok" } & MoneyFlowRows);

const SOURCE_ORDER: InflowSource[] = ["client_payments", "releases", "bank_refunds", "personal_added"];
const TYPE_ORDER: SpendType[] = ["labor", "materials_services", "others"];
const SPEND_PURSES: SpendPurse[] = ["company", "personal", "unassigned"];

/** A decimal string of the server ("1234.56"), as euros; display and order only, never summed. Null when unreadable. */
const DECIMAL = /^-?\d+(\.\d+)?$/;
function euros(value: unknown): number | null {
  return typeof value === "string" && DECIMAL.test(value) ? Number(value) : null;
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/** A purse's spend by type; null when the purse or one of its cells is missing or unreadable. */
function byType(purse: SpentByPurse | undefined): FlowRow<SpendType>[] | null {
  if (!purse || !purse.by_type) return null;
  const rows: FlowRow<SpendType>[] = [];
  for (const key of TYPE_ORDER) {
    const cell = purse.by_type[key];
    if (!cell || !isAmount(cell.total) || !isCount(cell.count)) return null;
    if (cell.count === 0 && cell.total === 0) continue;
    rows.push({ key, amount: cell.total, count: cell.count });
  }
  return rows;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

function part(key: IdentityKey, amount: number, always = false): FlowRow<IdentityKey>[] {
  return always || amount !== 0 ? [{ key, amount, count: null }] : [];
}

const SOURCES = new Set<string>(SOURCE_ORDER);
const PURSES = new Set<string>(["company", "personal"]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Spent = Partial<Record<SpendPurse, SpentByPurse>>;

/**
 * The four node-label fields of `a1f1291`, each checked against what it is made of (TL 00:02Z):
 * `purse_in` against the inflow rows of its purse, `spent_by_type` against its three cells (total and
 * count), `credit_notes` against the three purses' notes, `cash_advanced_count` against `cash_advanced`
 * (0 exactly when the amount is 0). "absent" when none of the four is served; "invalid" when one is
 * missing beside the others, unreadable, or disagrees by one cent or one count.
 */
function readNodes(flow: MoneyFlow, spent: Spent, cash: number): MoneyFlowNodes | "absent" | "invalid" {
  const served = [flow.purse_in, flow.spent_by_type, flow.credit_notes, flow.cash_advanced_count].filter(
    (field) => field !== undefined
  ).length;
  if (served === 0) return "absent";
  if (served < 4) return "invalid";

  const purseIn: Partial<Record<Purse, number>> = {};
  for (const purse of ["company", "personal"] as const) {
    const amount = euros(flow.purse_in?.[purse]);
    if (amount === null) return "invalid";
    const rows = flow.inflows.filter((row) => row.purse === purse);
    const rowCents = rows.reduce((sum, row) => sum + cents(euros(row.total) as number), 0);
    if (rowCents !== cents(amount)) return "invalid";
    purseIn[purse] = amount;
  }

  const types: MoneyFlowNodes["types"] = [];
  for (const key of TYPE_ORDER) {
    const cell = flow.spent_by_type?.[key];
    const amount = euros(cell?.total);
    if (!cell || amount === null || !isCount(cell.count)) return "invalid";
    let cellCents = 0;
    let cellCount = 0;
    for (const purse of SPEND_PURSES) {
      const purseCell = spent[purse]?.by_type?.[key];
      if (!purseCell || !isAmount(purseCell.total) || !isCount(purseCell.count)) return "invalid";
      cellCents += cents(purseCell.total);
      cellCount += purseCell.count;
    }
    if (cellCents !== cents(amount) || cellCount !== cell.count) return "invalid";
    if (cell.count === 0 && amount === 0) continue;
    types.push({ key, amount, count: cell.count });
  }

  const notes = flow.credit_notes;
  const notesAmount = euros(notes?.total);
  if (!notes || notesAmount === null || !isCount(notes.count)) return "invalid";
  let notesCents = 0;
  let notesCount = 0;
  for (const purse of SPEND_PURSES) {
    const purseNotes = spent[purse]?.credit_notes;
    if (!purseNotes || !isAmount(purseNotes.total) || !isCount(purseNotes.count)) return "invalid";
    notesCents += cents(purseNotes.total);
    notesCount += purseNotes.count;
  }
  if (notesCents !== cents(notesAmount) || notesCount !== notes.count) return "invalid";

  const cashCount = flow.cash_advanced_count;
  if (!isCount(cashCount) || (cashCount === 0) !== (cents(cash) === 0)) return "invalid";

  return {
    purseIn: purseIn as Record<Purse, number>,
    types,
    creditNotes: { amount: notesAmount, count: notes.count },
    cashAdvancedCount: cashCount,
  };
}

export function buildMoneyFlow(flow: MoneyFlow | null | undefined, spent: Spent | undefined): MoneyFlowModel {
  if (!flow) return { status: "hidden" };
  if (!flow.balanced) return { status: "unbalanced" };
  if (!Array.isArray(flow.inflows)) return { status: "invalid" };

  // Every inflow must be a kind the web knows, into a known purse, with a readable amount.
  const known = flow.inflows.every(
    (row) =>
      SOURCES.has(row.source) &&
      PURSES.has(row.purse) &&
      euros(row.total) !== null &&
      (row.count === null || isCount(row.count))
  );
  if (!known) return { status: "invalid" };

  const inTotal = euros(flow.in_total);
  const unassignedTotal = euros(flow.unassigned);
  const below = euros(flow.company_below_zero);
  const spentTotal = euros(flow.spent);
  const cash = euros(flow.cash_advanced);
  const companyLeft = euros(flow.company_left);
  const personalLeft = euros(flow.personal_left);
  if (
    inTotal === null ||
    unassignedTotal === null ||
    below === null ||
    spentTotal === null ||
    cash === null ||
    companyLeft === null ||
    personalLeft === null
  ) {
    return { status: "invalid" };
  }

  // Two checks in cents, never printed (TL 00:00Z): the inflow rows add up to `in_total`, and the two sides
  // of the identity line are equal. An answer that fails either cannot be drawn as it is: the error state.
  const inflowCents = flow.inflows.reduce((sum, row) => sum + cents(euros(row.total) as number), 0);
  if (inflowCents !== cents(inTotal)) return { status: "invalid" };
  const leftCents = cents(inTotal) + cents(unassignedTotal) + cents(below);
  const rightCents = cents(spentTotal) + cents(cash) + cents(companyLeft) + cents(personalLeft);
  if (leftCents !== rightCents) return { status: "invalid" };

  const company = byType(spent?.company);
  const personal = byType(spent?.personal);
  const unassigned = byType(spent?.unassigned);
  if (!spent || !company || !personal || !unassigned) return { status: "invalid" };

  const purseSpent: Partial<Record<SpendPurse, AmountCount>> = {};
  for (const purse of SPEND_PURSES) {
    const cell = spent[purse];
    if (!cell || !isAmount(cell.total) || !isCount(cell.count)) return { status: "invalid" };
    purseSpent[purse] = { amount: cell.total, count: cell.count };
  }

  const nodes = readNodes(flow, spent, cash);
  if (nodes === "invalid") return { status: "invalid" };

  // `company_spent_with_cash` equals its two parts to the cent: the company purse's total and `cash_advanced`.
  let companySpentWithCash: number | null = null;
  if (flow.company_spent_with_cash !== undefined) {
    companySpentWithCash = euros(flow.company_spent_with_cash);
    if (companySpentWithCash === null) return { status: "invalid" };
    if (cents(companySpentWithCash) !== cents((purseSpent.company as AmountCount).amount) + cents(cash)) {
      return { status: "invalid" };
    }
  }

  const asOf = typeof flow.as_of === "string" && DAY.test(flow.as_of) ? flow.as_of : null;

  const inflows = SOURCE_ORDER.flatMap((source) =>
    flow.inflows
      .filter((row) => row.source === source)
      .map((row) => ({ key: source, purse: row.purse, amount: euros(row.total) as number, count: row.count }))
  );

  const fromCompany: FlowRow<OutflowKey>[] = [...company];
  if (cash !== 0) fromCompany.push({ key: "cash_advanced", amount: cash, count: null });
  if (companyLeft > 0) fromCompany.push({ key: "company_left", amount: companyLeft, count: null });
  const fromPersonal: FlowRow<OutflowKey>[] = [...personal];
  if (personalLeft > 0) fromPersonal.push({ key: "personal_left", amount: personalLeft, count: null });

  // The three types add up to `spent` to the cent and none is below zero (TL 00:12Z, 00:50Z): one check,
  // kept as `typesAddUp` for block 3; null without node labels.
  let typesAddUp: boolean | null = null;
  if (nodes !== "absent") {
    const typeCents = nodes.types.reduce((sum, row) => sum + cents(row.amount), 0);
    typesAddUp = typeCents === cents(spentTotal) && !nodes.types.some((row) => row.amount < 0);
  }
  // The picture: the company purse is not below zero (C8), the types add up and no ribbon has a width
  // below zero. Any of them fails: "Dạng bảng" alone, as when the fields are absent; not the error state.
  const links = [...inflows, ...fromCompany, ...fromPersonal, ...unassigned];
  const picture = !(below > 0) && typesAddUp === true && !links.some((row) => row.amount < 0);

  return {
    status: "ok",
    inflows,
    companyBelowZero: below > 0 ? below : null,
    fromCompany,
    fromPersonal,
    unassigned,
    purseSpent: purseSpent as Record<SpendPurse, AmountCount>,
    cashAdvanced: cash,
    nodes: nodes === "absent" ? null : nodes,
    companySpentWithCash,
    asOf,
    typesAddUp,
    picture,
    identity: {
      left: [
        ...part("in_total", inTotal, true),
        ...part("unassigned", unassignedTotal),
        ...part("company_below_zero", below),
      ],
      right: [
        ...part("spent", spentTotal, true),
        ...part("cash_advanced", cash),
        ...part("company_left", companyLeft),
        ...part("personal_left", personalLeft),
      ],
    },
  };
}

export interface PendingRefunds {
  company: { amount: number; count: number };
  bank: { amount: number; count: number };
}

/**
 * The two "Chờ hoàn tiền" rows under the money flow (po.md §17.7 row 1), from
 * the Hoàn tiền summary of the site (`project_id`, gate C7): what the company
 * and what the bank still owe, each with its own count. Two separate rows,
 * never added together. Null when a field is missing (the rows are then not
 * printed and the page says it could not load them).
 */
export function buildPendingRefunds(summary: RefundableSummary | null | undefined): PendingRefunds | null {
  if (!summary) return null;
  const { refundable_amount, refundable_count, bank_outstanding, bank_outstanding_count } = summary;
  if (!isAmount(refundable_amount) || !isCount(refundable_count) || !isAmount(bank_outstanding) || !isCount(bank_outstanding_count)) {
    return null;
  }
  return {
    company: { amount: refundable_amount, count: refundable_count },
    bank: { amount: bank_outstanding, count: bank_outstanding_count },
  };
}
