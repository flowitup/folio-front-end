"use client";

/**
 * S3-WEB-19 money flow, the forms without ribbons (D3's money-flow-list-390,
 * the "Dạng bảng" of money-flow-1280 and money-flow-negative-purse-1280; gate
 * C8, C9; PO W3-2, W3-5, W3-6b). Every amount is one field of the server's
 * answer, laid out by `buildMoneyFlow`; nothing is added here.
 *
 * - `MoneyFlowList`: the list form, grouped by where the money comes from.
 *   It is what every site shows below 1 000 px of content width (C9), with no
 *   sentence about the company purse (W3-2: the list is the normal form there).
 * - `MoneyFlowTable`: "Dạng bảng", one row per link (Từ, Đến, Số tiền), from
 *   1 000 px. The page puts the W3-2 sentence above it when the company purse
 *   is below zero, in place of the picture.
 */
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Building2, Info, Landmark } from "lucide-react";
import type {
  FlowRow,
  IdentityKey,
  MoneyFlowRows,
  OutflowKey,
  PendingRefunds,
  Purse,
} from "@/lib/diagrams/money-flow";
import { formatCurrency } from "@/lib/utils/formatters";

type T = ReturnType<typeof useTranslations>;

type SectionKey = "in" | "belowZero" | "fromCompany" | "fromPersonal" | "unassigned";

interface LinkRow {
  section: SectionKey;
  testId: string;
  from: string;
  to: string;
  detail?: string;
  /** "Dạng bảng" puts the detail under the name it stands under in the picture (D3 01:58Z): "Từ" for the rows into a purse. */
  detailUnder: "from" | "to";
  amount: number;
}

/** `cashCount`: the served `cash_advanced_count` (null on an API without it, then the words alone; PO W6-6). */
function outflowDetail(
  t: T,
  purse: Purse | "none",
  row: FlowRow<OutflowKey>,
  cashCount: number | null
): string | undefined {
  if (purse === "none") return row.count != null ? t("detail.unassigned", { count: row.count }) : undefined;
  if (row.key === "labor" && purse === "company") return t("detail.labor");
  if (row.key === "cash_advanced") {
    return cashCount != null
      ? `${t("detail.times", { count: cashCount })} · ${t("detail.cash_advanced")}`
      : t("detail.cash_advanced");
  }
  if (row.key === "company_left") return t("detail.company_left");
  return undefined;
}

/** The links of the flow in D3's order: inflows, the company purse below zero, each purse, then no purse. */
function linkRows(t: T, model: MoneyFlowRows): LinkRow[] {
  const purse = (p: Purse | "none") => t(`purse.${p}`);
  const rows: LinkRow[] = model.inflows.map((row) => ({
    section: "in",
    testId: `money-flow-in-${row.key}`,
    from: t(`source.${row.key}`),
    to: purse(row.purse),
    detailUnder: "from",
    detail:
      row.key === "personal_added"
        ? t("detail.personal_added")
        : row.count == null
          ? undefined
          : row.key === "client_payments"
            ? t("detail.client_payments", { count: row.count })
            : t("detail.times", { count: row.count }),
    amount: row.amount,
  }));
  if (model.companyBelowZero != null) {
    rows.push({
      section: "belowZero",
      testId: "money-flow-row-below-zero",
      from: t("sections.belowZero"),
      to: purse("company"),
      detailUnder: "to",
      amount: model.companyBelowZero,
    });
  }
  const outflows = (section: SectionKey, p: Purse | "none", list: FlowRow<OutflowKey>[]) =>
    list.forEach((row) =>
      rows.push({
        section,
        testId: `money-flow-row-${p}-${row.key}`,
        from: purse(p),
        to: t(`row.${row.key}`),
        detail: outflowDetail(t, p, row, model.nodes?.cashAdvancedCount ?? null),
        detailUnder: "to",
        amount: row.amount,
      })
    );
  outflows("fromCompany", "company", model.fromCompany);
  outflows("fromPersonal", "personal", model.fromPersonal);
  outflows("unassigned", "none", model.unassigned);
  return rows;
}

function Amount({ value, strong = true }: { value: number; strong?: boolean }) {
  return (
    <span
      className={`shrink-0 whitespace-nowrap tabular-nums ${strong ? "font-medium" : ""}`}
      style={{ color: "var(--ink)" }}
    >
      {formatCurrency(value)}
    </span>
  );
}

function Card({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="folio-card overflow-hidden" data-testid={testId}>
      <h2 className="px-4 pb-2 pt-4 text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
        {title}
      </h2>
      <ul className="divide-y border-t" style={{ borderColor: "var(--line)" }}>
        {children}
      </ul>
    </section>
  );
}

/** The list form (below 1 000 px of content width, C9): one card per group, "from → to", detail, amount. */
export function MoneyFlowList({
  model,
  pending,
  pendingFailed,
}: {
  model: MoneyFlowRows;
  pending: PendingRefunds | null;
  pendingFailed: boolean;
}) {
  const t = useTranslations("diagrams.moneyFlow");
  const rows = linkRows(t, model);
  const sections: SectionKey[] = ["in", "belowZero", "fromCompany", "fromPersonal", "unassigned"];
  return (
    <div className="space-y-4" data-testid="money-flow-list">
      {sections.map((section) => {
        const list = rows.filter((r) => r.section === section);
        if (list.length === 0) return null;
        return (
          <Card key={section} title={t(`sections.${section}`)} testId={`money-flow-${section}`}>
            {list.map((row) => (
              <li key={row.testId} className="flex items-start justify-between gap-3 px-4 py-3" data-testid={row.testId}>
                <span className="min-w-0">
                  {/* A name never breaks inside; the line breaks only after the arrow (D3's list rule). */}
                  <span className="block" style={{ color: "var(--ink)" }}>
                    <span className="whitespace-nowrap">
                      {row.from} <span aria-hidden="true">→</span>
                    </span>
                    <span className="sr-only">,</span> <span className="whitespace-nowrap">{row.to}</span>
                  </span>
                  {row.detail && (
                    <span className="block text-sm" style={{ color: "var(--muted)" }}>
                      {row.detail}
                    </span>
                  )}
                </span>
                <Amount value={row.amount} />
              </li>
            ))}
          </Card>
        );
      })}
      <MoneyFlowPending pending={pending} failed={pendingFailed} card />
      <MoneyFlowIdentity model={model} />
    </div>
  );
}

/**
 * "Dạng bảng" (from 1 000 px): one row per link, Từ / Đến / Số tiền; the detail under "Từ" for the rows
 * into a purse and under "Đến" for the rows going out, as in the picture (D3 01:58Z).
 */
export function MoneyFlowTable({ model, withPicture = false }: { model: MoneyFlowRows; withPicture?: boolean }) {
  const t = useTranslations("diagrams.moneyFlow");
  const rows = linkRows(t, model);
  return (
    <section className="space-y-2" data-testid="money-flow-table">
      <h2 className="text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
        {t("list")}
      </h2>
      {/* PO W6-6: the drawn line under "Dạng bảng", only where the picture is drawn over it. */}
      {withPicture && (
        <p className="text-sm" style={{ color: "var(--muted)" }} data-testid="money-flow-table-note">
          {t("tableNote")}
        </p>
      )}
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b text-sm" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
            <th scope="col" className="py-2 pr-4 font-normal">
              {t("table.from")}
            </th>
            <th scope="col" className="py-2 pr-4 font-normal">
              {t("table.to")}
            </th>
            <th scope="col" className="py-2 text-right font-normal">
              {t("table.amount")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.testId}
              className="border-b align-top"
              style={{ borderColor: "var(--line)" }}
              data-testid={row.testId}
            >
              <td className="py-3 pr-4">
                <span className="block" style={{ color: "var(--ink)" }}>
                  {row.from}
                </span>
                {row.detail && row.detailUnder === "from" && <Detail text={row.detail} />}
              </td>
              <td className="py-3 pr-4">
                <span className="block" style={{ color: "var(--ink)" }}>
                  {row.to}
                </span>
                {row.detail && row.detailUnder === "to" && <Detail text={row.detail} />}
              </td>
              <td className="py-3 text-right">
                <Amount value={row.amount} strong={false} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Detail({ text }: { text: string }) {
  return (
    <span className="block text-sm" style={{ color: "var(--muted)" }}>
      {text}
    </span>
  );
}

/** W3-2: the one sentence for a company purse below zero, where the picture would stand (from 1 000 px only). */
export function MoneyFlowBelowZeroNote() {
  const t = useTranslations("diagrams.moneyFlow");
  return (
    <p
      role="note"
      className="flex items-start gap-3 rounded-[12px] border border-dashed px-4 py-3"
      style={{ borderColor: "var(--muted)", color: "var(--ink)" }}
      data-testid="money-flow-below-zero-note"
    >
      <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <span>{t("belowZeroNote")}</span>
    </p>
  );
}

/** "Chờ hoàn tiền": the company's and the bank's waiting figures of the site, two rows, never added. */
export function MoneyFlowPending({
  pending,
  failed,
  card = false,
}: {
  pending: PendingRefunds | null;
  failed: boolean;
  card?: boolean;
}) {
  const t = useTranslations("diagrams");
  if (!pending && !failed) return null;
  const rows = pending
    ? [
        {
          key: "company",
          icon: Building2,
          label: t("refunds.companyWaiting"),
          amount: pending.company.amount,
          note: t("refunds.companyWaitingNote", { count: pending.company.count }),
        },
        {
          key: "bank",
          icon: Landmark,
          label: t("refunds.bankWaiting"),
          amount: pending.bank.amount,
          note: t("refunds.bankWaitingNote", { count: pending.bank.count }),
        },
      ]
    : [];
  const body = !pending ? (
    <p className={card ? "px-4 py-3" : ""} style={{ color: "var(--muted)" }} data-testid="money-flow-pending-error">
      {t("shell.loadError")}
    </p>
  ) : (
    <ul className={card ? "divide-y border-t" : "space-y-2"} style={{ borderColor: "var(--line)" }}>
      {rows.map(({ key, icon: Icon, label, amount, note }) => (
        <li
          key={key}
          className={
            card ? "flex items-start justify-between gap-3 px-4 py-3" : "flex flex-wrap items-center gap-x-3 gap-y-1"
          }
          data-testid={`money-flow-pending-${key}`}
        >
          <span className={card ? "min-w-0 space-y-1" : "contents"}>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium"
              style={{ background: "var(--surface2)", color: "var(--ink)" }}
            >
              <Icon aria-hidden="true" className="h-4 w-4" />
              {label}
            </span>
            {card && " "}
            {card && (
              <span className="block text-sm" style={{ color: "var(--muted)" }}>
                {note}
              </span>
            )}
          </span>{" "}
          <Amount value={amount} />
          {!card && " "}
          {!card && <span style={{ color: "var(--muted)" }}>· {note}</span>}
        </li>
      ))}
    </ul>
  );
  if (card) {
    return (
      <section className="folio-card overflow-hidden" data-testid="money-flow-pending">
        <h2 className="px-4 pb-2 pt-4 text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
          {t("moneyFlow.pendingTitle")}
        </h2>
        {body}
      </section>
    );
  }
  return (
    <section className="space-y-2 border-t pt-4" style={{ borderColor: "var(--line)" }} data-testid="money-flow-pending">
      <h2 className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
        {t("moneyFlow.pendingTitle")}
      </h2>
      {body}
    </section>
  );
}

/** "Cộng lại khớp từng xu": the server's own parts, as it sent them; shown only when it says `balanced`. */
export function MoneyFlowIdentity({ model }: { model: MoneyFlowRows }) {
  const t = useTranslations("diagrams.moneyFlow");
  const term = (p: FlowRow<IdentityKey>) => t(`identity.${p.key}`, { amount: formatCurrency(p.amount) });
  // `spent` is always the first term on the right (buildMoneyFlow); the rest follows on its own line.
  const [spent, ...rest] = model.identity.right;
  // W5-11, placed by D3 (01:51Z): under the "đã chi" figure, the served `credit_notes` count and amount
  // (served zero or below, printed without its sign: "đã trừ" says it is taken off); absent at 0.
  const notes = model.nodes?.creditNotes;
  const showNotes = notes != null && notes.count > 0 && Math.round(notes.amount * 100) !== 0;
  return (
    <section className="folio-card space-y-1 p-4" data-testid="money-flow-identity">
      <h2 className="text-step-3 font-semibold" style={{ color: "var(--ink)" }}>
        {t("sections.identity")}
      </h2>
      <div style={{ color: "var(--muted)" }}>
        <p>{model.identity.left.map(term).join(" + ")}</p>
        <p>
          {"= "}
          {spent ? term(spent) : null}
          {rest.length === 0 ? "." : null}
        </p>
        {showNotes && (
          <p className="text-sm" data-testid="money-flow-credit-notes">
            <span aria-hidden="true" className="invisible">
              {"= "}
            </span>
            {t("identity.credit_notes", { count: notes.count, amount: formatCurrency(Math.abs(notes.amount)) })}
          </p>
        )}
        {rest.length > 0 && <p>{`+ ${rest.map(term).join(" + ")}.`}</p>}
      </div>
    </section>
  );
}
