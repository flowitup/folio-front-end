"use client";

/**
 * S3-WEB-19 part 2, "Hoàn tiền: hai đường riêng" at company scope
 * (design/diagrams/refunds-company-1280.png, gate changes PO 3a, J3 DG-1,
 * TL C10). Read only: the company's three refundable lists (all,
 * `channel=company`, `channel=bank`) and GET /companies/<id>/overview for the
 * site counts and the table "Theo công trình". The overview answers 403 to a
 * non-administrator: he gets the two lanes alone. The two waiting figures
 * are never added (§17.2 rule 5); the table is the text alternative of the
 * drawing (rule 11).
 */
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { Building2, Landmark, Wallet } from "lucide-react";
import { api, ApiError } from "@/lib/api/http";
import { fetchRefundableExpenses } from "@/lib/api/billing/refundable-invoices";
import { buildRefundLanes } from "@/lib/diagrams/refunds";
import { buildCompanyRefunds, type CompanyOverviewRefunds, type CompanyRefunds, type SiteLaneFigure } from "@/lib/diagrams/refunds-company";
import { formatEUR } from "@/lib/utils/formatters";
import { DiagramError, DiagramHeading, DiagramLoading } from "./diagram-shell";
import { Lane } from "./refunds-diagram";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; offline: boolean }
  | { kind: "ready"; data: CompanyRefunds };

async function fetchOverview(companyId: string): Promise<CompanyOverviewRefunds | null> {
  try {
    return await api.get<CompanyOverviewRefunds>(`/companies/${companyId}/overview`);
  } catch (e) {
    // Not an administrator of the company (TL C10): the lanes alone, no table.
    if (e instanceof ApiError && e.status === 403) return null;
    throw e;
  }
}

export function RefundsCompanyDiagram({ companyId, companyName }: { companyId: string; companyName: string }) {
  const t = useTranslations("diagrams.refunds");
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [asOf] = useState(() => new Date());

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const [all, company, bank, overview] = await Promise.all([
        fetchRefundableExpenses({ companyId }),
        fetchRefundableExpenses({ companyId, channel: "company" }),
        fetchRefundableExpenses({ companyId, channel: "bank" }),
        fetchOverview(companyId),
      ]);
      const lanes = buildRefundLanes(all, company, bank);
      setState(lanes ? { kind: "ready", data: buildCompanyRefunds(lanes, all, overview) } : { kind: "error", offline: false });
    } catch {
      setState({ kind: "error", offline: typeof navigator !== "undefined" && navigator.onLine === false });
    }
  }, [companyId]);

  useEffect(() => {
    // Load on mount and when the company changes; setState runs after the awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  if (state.kind === "loading") return <DiagramLoading />;
  if (state.kind === "error") return <DiagramError offline={state.offline} onRetry={() => void load()} />;

  const { data } = state;
  const { lanes } = data;
  const heading = <DiagramHeading title={t("title", { count: lanes.count })} site={companyName} asOf={asOf} />;

  if (lanes.count === 0) {
    return (
      <>
        {heading}
        <p className="folio-card p-6" style={{ color: "var(--muted)" }} data-testid="refunds-company-empty">
          {t("company.empty")}
        </p>
      </>
    );
  }

  // A site the overview could not compute: no figure until every site is loaded.
  if (data.missingSites > 0) {
    return (
      <>
        {heading}
        <p className="folio-card p-6" role="status" data-testid="refunds-company-missing">
          {t("company.missingSites", { count: data.missingSites })}
        </p>
      </>
    );
  }

  const companyRefundedCount = lanes.company.refunded.count;
  const bankRefundedCount = lanes.bank.refunded.count;
  const figures = {
    companyWaiting: formatEUR(lanes.company.waiting.amount),
    companyWaitingCount: lanes.company.waiting.count,
    companyRefunded: formatEUR(lanes.company.refunded.amount),
    bankWaiting: formatEUR(lanes.bank.waiting.amount),
    bankWaitingCount: lanes.bank.waiting.count,
    bankRefunded: formatEUR(lanes.bank.refunded.amount),
  };
  const imgLabel =
    companyRefundedCount !== null && bankRefundedCount !== null
      ? t("imgLabel", { ...figures, companyRefundedCount, bankRefundedCount })
      : t("imgLabelNoCount", figures);

  const waitingNote = (lane: "company" | "bank", sites: number | null) =>
    sites !== null
      ? t(lane === "company" ? "company.companyWaitingNote" : "company.bankWaitingNote", {
          count: lanes[lane].waiting.count,
          sites,
        })
      : t(lane === "company" ? "companyWaitingNote" : "bankWaitingNote", { count: lanes[lane].waiting.count });

  return (
    <>
      {heading}
      <section className="folio-card space-y-5 p-6" data-testid="refunds-company-diagram">
        <div role="img" aria-label={imgLabel} className="space-y-4" data-testid="refunds-company-drawing">
          <div className="rounded-[12px] p-4" style={{ background: "var(--paper-2)" }}>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--ink)" }}>
                <Wallet size={16} aria-hidden />
                {t("itemsHeading", { count: lanes.count })}
              </span>
              {lanes.total !== null ? (
                <span className="num text-step-4 font-semibold" data-testid="refunds-company-total">
                  {formatEUR(lanes.total)}
                </span>
              ) : null}
            </p>
            {data.siteCount !== null ? (
              <p className="text-sm" style={{ color: "var(--muted)" }} data-testid="refunds-company-sites">
                {t("company.itemsLine", { sites: data.siteCount })}
              </p>
            ) : null}
          </div>
          <Lane
            name={t("lane1Name")}
            scope={t("sameItems", { count: lanes.count })}
            icon={<Building2 size={16} aria-hidden />}
            waitingTitle={t("companyWaiting")}
            waiting={lanes.company.waiting}
            waitingNote={waitingNote("company", data.companySites)}
            doneTitle={t("companyRefunded")}
            done={lanes.company.refunded}
            doneNote={
              companyRefundedCount !== null
                ? t("companyRefundedNote", { count: companyRefundedCount })
                : t("companyRefundedNoteNoCount")
            }
            testId="refunds-company-lane-company"
          />
          <Lane
            name={t("lane2Name")}
            scope={
              companyRefundedCount !== null && companyRefundedCount > 0
                ? t("sameItemsWithCompany", { count: lanes.count, refunded: companyRefundedCount })
                : t("sameItems", { count: lanes.count })
            }
            icon={<Landmark size={16} aria-hidden />}
            waitingTitle={t("bankWaiting")}
            waiting={lanes.bank.waiting}
            waitingNote={waitingNote("bank", data.bankSites)}
            doneTitle={t("bankRefunded")}
            done={lanes.bank.refunded}
            doneNote={
              bankRefundedCount !== null
                ? t("bankRefundedNoteRelease", { count: bankRefundedCount })
                : t("bankRefundedNoteReleaseNoCount")
            }
            testId="refunds-company-lane-bank"
          />
        </div>
        {data.sites ? <SitesTable data={data} /> : null}
      </section>
    </>
  );
}

function SiteLaneCell({ figure, testId }: { figure: SiteLaneFigure; testId: string }) {
  const t = useTranslations("diagrams.refunds");
  if (figure.count === 0) {
    return (
      <td className="py-2.5 pr-3 text-right" data-testid={testId}>
        <span className="stamp inline-flex items-center">{t("company.noLongerWaiting")}</span>
      </td>
    );
  }
  return (
    <td className="num whitespace-nowrap py-2.5 pr-3 text-right" data-testid={testId}>
      {formatEUR(figure.amount)} · {t("company.items", { count: figure.count })}
    </td>
  );
}

function SitesTable({ data }: { data: CompanyRefunds }) {
  const t = useTranslations("diagrams.refunds");
  const locale = useLocale();
  return (
    <div className="space-y-2">
      <h2 className="font-semibold" id="refunds-company-table-title" style={{ color: "var(--ink)" }}>
        {t("company.tableTitle")}
      </h2>
      <table className="w-full text-sm" aria-labelledby="refunds-company-table-title" data-testid="refunds-company-table">
        <thead>
          <tr className="border-b text-left" style={{ color: "var(--muted)" }}>
            <th className="pb-2 pr-3 font-medium">{t("company.colSite")}</th>
            <th className="pb-2 pr-3 text-right font-medium">{t("company.colItems")}</th>
            <th className="pb-2 pr-3 text-right font-medium">{t("company.colLane1")}</th>
            <th className="pb-2 text-right font-medium">{t("company.colLane2")}</th>
          </tr>
        </thead>
        <tbody>
          {data.sites!.map((site) => (
            <tr key={site.id} className="border-b last:border-0" data-testid="refunds-company-row">
              <td className="py-2.5 pr-3">
                <Link
                  className="underline-offset-2 hover:underline"
                  href={`/${locale}/billing/refundable-invoices?project=${encodeURIComponent(site.id)}`}
                >
                  {site.name}
                </Link>
              </td>
              <td className="num py-2.5 pr-3 text-right" data-testid="refunds-company-row-items">
                {site.items ?? "—"}
              </td>
              <SiteLaneCell figure={site.company} testId="refunds-company-row-company" />
              <SiteLaneCell figure={site.bank} testId="refunds-company-row-bank" />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
