"use client";

/**
 * S3-WEB-19 money flow, the list form (D3's money-flow-list-390 and the
 * "Dạng bảng" of money-flow-1280; gate C8, C9). Every amount is one field of
 * the server's answer, laid out by `buildMoneyFlow`; nothing is added here.
 * It is the only form while the company purse is below zero (C8: one
 * sentence, no ribbon) and below 1 000 px of content width (C9, the page's
 * choice). Local, not mounted yet.
 */
import { useTranslations } from "next-intl";
import type { FlowRow, MoneyFlowRows, OutflowKey, Purse } from "@/lib/diagrams/money-flow";
import { formatCurrency } from "@/lib/utils/formatters";

type T = ReturnType<typeof useTranslations>;

function Row({ from, to, detail, amount, testId }: { from: string; to: string; detail?: string; amount: number; testId: string }) {
  return (
    <li className="flex items-start justify-between gap-3 py-2" data-testid={testId}>
      <span className="min-w-0">
        <span className="block" style={{ color: "var(--ink)" }}>
          {from} <span aria-hidden="true">→</span>
          <span className="sr-only">,</span> {to}
        </span>
        {detail && (
          <span className="block text-sm" style={{ color: "var(--muted)" }}>
            {detail}
          </span>
        )}
      </span>
      <span className="shrink-0 whitespace-nowrap tabular-nums font-medium" style={{ color: "var(--ink)" }}>
        {formatCurrency(amount)}
      </span>
    </li>
  );
}

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId: string }) {
  return (
    <section className="space-y-1" data-testid={testId}>
      <h3 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
        {title}
      </h3>
      <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
        {children}
      </ul>
    </section>
  );
}

function outflowDetail(t: T, purse: Purse | "none", row: FlowRow<OutflowKey>): string | undefined {
  if (purse === "none") return row.count != null ? t("detail.unassigned", { count: row.count }) : undefined;
  if (row.key === "labor" && purse === "company") return t("detail.labor");
  if (row.key === "cash_advanced") return t("detail.cash_advanced");
  if (row.key === "company_left") return t("detail.company_left");
  return undefined;
}

export function MoneyFlowList({ model }: { model: MoneyFlowRows }) {
  const t = useTranslations("diagrams.moneyFlow");
  const purse = (p: Purse | "none") => t(`purse.${p}`);
  const outflows = (p: Purse | "none", rows: FlowRow<OutflowKey>[]) =>
    rows.map((row) => (
      <Row
        key={`${p}-${row.key}`}
        from={purse(p)}
        to={t(`row.${row.key}`)}
        detail={outflowDetail(t, p, row)}
        amount={row.amount}
        testId={`money-flow-row-${p}-${row.key}`}
      />
    ));

  return (
    <div className="space-y-6" data-testid="money-flow-list">
      {!model.picture && (
        <p role="note" style={{ color: "var(--ink)" }} data-testid="money-flow-below-zero-note">
          {t("belowZeroNote")}
        </p>
      )}
      <Section title={t("sections.in")} testId="money-flow-in">
        {model.inflows.map((row) => (
          <Row
            key={row.key}
            from={t(`source.${row.key}`)}
            to={purse(row.purse)}
            detail={
              row.key === "personal_added"
                ? t("detail.personal_added")
                : row.count == null
                  ? undefined
                  : row.key === "client_payments"
                    ? t("detail.client_payments", { count: row.count })
                    : t("detail.times", { count: row.count })
            }
            amount={row.amount}
            testId={`money-flow-in-${row.key}`}
          />
        ))}
      </Section>
      {model.companyBelowZero != null && (
        <Section title={t("sections.belowZero")} testId="money-flow-below-zero">
          <Row from={t("sections.belowZero")} to={purse("company")} amount={model.companyBelowZero} testId="money-flow-row-below-zero" />
        </Section>
      )}
      {model.fromCompany.length > 0 && (
        <Section title={t("sections.fromCompany")} testId="money-flow-from-company">
          {outflows("company", model.fromCompany)}
        </Section>
      )}
      {model.fromPersonal.length > 0 && (
        <Section title={t("sections.fromPersonal")} testId="money-flow-from-personal">
          {outflows("personal", model.fromPersonal)}
        </Section>
      )}
      {model.unassigned.length > 0 && (
        <Section title={t("sections.unassigned")} testId="money-flow-unassigned">
          {outflows("none", model.unassigned)}
        </Section>
      )}
      <section className="space-y-1" data-testid="money-flow-identity">
        <h3 className="text-sm font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
          {t("sections.identity")}
        </h3>
        <p style={{ color: "var(--ink)" }}>
          {model.identity.left.map((p) => t(`identity.${p.key}`, { amount: formatCurrency(p.amount) })).join(" + ")}
          {" = "}
          {model.identity.right.map((p) => t(`identity.${p.key}`, { amount: formatCurrency(p.amount) })).join(" + ")}.
        </p>
      </section>
    </div>
  );
}
