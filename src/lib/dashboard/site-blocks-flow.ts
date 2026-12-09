/**
 * S3-WEB-18 block 3, "Tiền của công trình đi đâu" (sprint-3/po.md §17.6;
 * sprint-4/po.md §6, W3-5, W4-1, W4-2, W4-9; drawing
 * sprint-4/design/site-blocks/, Vitry, Montreuil and Boulogne).
 *
 * One parser (TL 00:03Z): the block reads WF's `buildMoneyFlow` model of the
 * invoice list's `money_flow` and `spent_by_purse_and_type` and only picks
 * the rows it prints. Nothing is added or subtracted here (§17.2 rule 3):
 * every amount is one field of the answer, as the model read it.
 *
 * - A row whose amount is 0,00 € is absent, in each column (W4-2); the model
 *   already leaves zero terms out of the identity line.
 * - "Quỹ công ty" is `company_spent_with_cash` and its line "gồm … tiền mặt
 *   ứng trước" the cash advanced; "Quỹ cá nhân" and "Không thuộc quỹ nào"
 *   (with its count) are the purse cells of `spent_by_purse_and_type` (W4-9).
 * - The three type rows are `spent_by_type` (the model's node labels),
 *   printed only when the model's `typesAddUp` is true; the block never redoes
 *   that sum (TL 00:50Z). When it is false (the types miss "đã chi" by a cent,
 *   or one is below zero) the column prints `spent` as one row, "Đã chi": what
 *   one field holds, never the error state (TL 00:12Z, 01:08Z).
 * - The block needs the six fields of S3-BE-11: an answer without the node
 *   labels or without `company_spent_with_cash` (an older API) gives no block,
 *   as no `money_flow` does (TL 01:08Z). A site with no money yet (every row at
 *   0,00 €) has no drawing: no block either, never three empty boxes.
 * - "Quỹ công ty đang âm" stands outside the income column (W4-1).
 * - The server's flag `balanced` false, an inflow kind the web does not know
 *   (a flagged "Giải ngân" until its row is built, W4-6) or an unreadable
 *   amount: the model says so and the block shows its error state.
 */
import { fetchInvoicesWithMeta } from "@/lib/api/invoice-api";
import { buildMoneyFlow, type IdentityKey, type InflowSource, type MoneyFlowModel } from "@/lib/diagrams/money-flow";

export interface FlowInRow {
  key: InflowSource;
  amount: number;
  count: number | null;
}

export type FlowPurseRow =
  | { key: "company"; amount: number; cash: number | null }
  | { key: "personal"; amount: number }
  | { key: "unassigned"; amount: number; count: number | null };

export interface FlowWhereRow {
  key: "labor" | "materials_services" | "others" | "spent" | "cash_advanced" | "company_left" | "personal_left";
  amount: number;
}

export interface FlowIdentityTerm {
  key: IdentityKey;
  amount: number;
}

export interface FlowBlockView {
  /** The server's day ("YYYY-MM-DD") or null on an answer without it. */
  asOf: string | null;
  identity: { left: FlowIdentityTerm[]; right: FlowIdentityTerm[] };
  inflows: FlowInRow[];
  /** "Quỹ công ty đang âm", euros without sign; null when the purse is not below zero. */
  belowZero: number | null;
  purses: FlowPurseRow[];
  where: FlowWhereRow[];
}

export type FlowBlockResult = { kind: "absent" } | { kind: "error" } | { kind: "ready"; view: FlowBlockView };

const shown = (amount: number | null | undefined): amount is number =>
  typeof amount === "number" && Number.isFinite(amount) && amount !== 0;

function part(terms: FlowIdentityTerm[], key: IdentityKey): number | null {
  const found = terms.find((term) => term.key === key);
  return found ? found.amount : null;
}

export function buildFlowBlock(model: MoneyFlowModel): FlowBlockResult {
  if (model.status === "hidden") return { kind: "absent" };
  if (model.status !== "ok") return { kind: "error" };
  if (!model.nodes || model.companySpentWithCash === null) return { kind: "absent" };

  const identity = {
    left: model.identity.left.map(({ key, amount }) => ({ key, amount })),
    right: model.identity.right.map(({ key, amount }) => ({ key, amount })),
  };

  const inflows = model.inflows
    .filter((row) => shown(row.amount))
    .map(({ key, amount, count }) => ({ key, amount, count }));

  const purses: FlowPurseRow[] = [];
  if (shown(model.companySpentWithCash)) {
    purses.push({
      key: "company",
      amount: model.companySpentWithCash,
      cash: shown(model.cashAdvanced) ? model.cashAdvanced : null,
    });
  }
  const personal = model.purseSpent.personal;
  if (shown(personal.amount)) purses.push({ key: "personal", amount: personal.amount });
  const unassigned = model.purseSpent.unassigned;
  if (shown(unassigned.amount)) {
    purses.push({ key: "unassigned", amount: unassigned.amount, count: unassigned.count > 0 ? unassigned.count : null });
  }

  const where: FlowWhereRow[] = [];
  if (model.typesAddUp === true) {
    for (const row of model.nodes.types) {
      if (shown(row.amount)) where.push({ key: row.key, amount: row.amount });
    }
  } else {
    const spent = part(identity.right, "spent");
    if (shown(spent)) where.push({ key: "spent", amount: spent });
  }
  for (const key of ["cash_advanced", "company_left", "personal_left"] as const) {
    const amount = part(identity.right, key);
    if (shown(amount)) where.push({ key, amount });
  }

  const belowZero = shown(model.companyBelowZero) ? model.companyBelowZero : null;
  if (inflows.length === 0 && purses.length === 0 && where.length === 0 && belowZero === null) {
    return { kind: "absent" };
  }

  return {
    kind: "ready",
    view: {
      asOf: model.asOf,
      identity,
      inflows,
      belowZero,
      purses,
      where,
    },
  };
}

/** GET the site's invoice list once and read its money flow through the model. */
export async function loadFlowBlock(projectId: string): Promise<FlowBlockResult> {
  const res = await fetchInvoicesWithMeta(projectId);
  return buildFlowBlock(buildMoneyFlow(res.money_flow, res.spent_by_purse_and_type));
}
