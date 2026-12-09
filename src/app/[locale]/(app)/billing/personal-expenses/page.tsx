"use client";

/**
 * /billing/personal-expenses?company=<id> (S5-WEB-2): what the tile "Chi
 * bằng tiền cá nhân" of the company page opens. A company-wide page, so it
 * sits beside the other pages that take `?company=<id>` (Hoàn tiền and its
 * diagram) and not under /dashboard, where the sidebar marked the selected
 * site's "Tổng quan". The route answers company administrators only; anyone
 * else sees the "not allowed" line.
 */

import { useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { CompanyPersonalExpenses } from "@/components/dashboard/company-personal-expenses";
import { ApiError } from "@/lib/api/http";
import { fetchCompanyPersonalExpenses, type CompanyPersonalExpensesResponse } from "@/lib/api/company-personal-expenses-api";
import { useOptionalAuth } from "@/context/AuthContext";
import { setOverviewCompanyCrumb } from "@/lib/dashboard/overview-company-crumb";

type Read = { companyId: string; answer: CompanyPersonalExpensesResponse | null; error: "forbidden" | "failed" | null };

export default function CompanyPersonalExpensesPage() {
  const locale = useLocale();
  const companies = useOptionalAuth()?.user?.companies;
  const asked = useSearchParams().get("company");
  // The asked company, else the only company the reader administers.
  const adminCompanies = (companies ?? []).filter((c) => c.role === "admin");
  const companyId = asked ?? (adminCompanies.length === 1 ? adminCompanies[0].id : null);
  const companyName = (companies ?? []).find((c) => c.id === companyId)?.legal_name ?? "";

  // The page's title is the top bar's, as on the other pages; its breadcrumb
  // names this company ("<company> › Tổng quan công ty › Chi bằng tiền cá nhân").
  useEffect(() => {
    setOverviewCompanyCrumb(companyName);
    return () => setOverviewCompanyCrumb(null);
  }, [companyName]);

  const [read, setRead] = useState<Read | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!companyId) return;
    let stale = false;
    fetchCompanyPersonalExpenses(companyId)
      .then((answer) => {
        if (!stale) setRead({ companyId, answer, error: null });
      })
      .catch((e: unknown) => {
        if (!stale) setRead({ companyId, answer: null, error: e instanceof ApiError && e.status === 403 ? "forbidden" : "failed" });
      });
    return () => {
      stale = true;
    };
  }, [companyId, attempt]);
  const retry = useCallback(() => {
    setRead(null);
    setAttempt((n) => n + 1);
  }, []);

  const current = read && read.companyId === companyId ? read : null;
  return (
    <div className="fade-up px-4 pb-12 lg:px-8">
      <CompanyPersonalExpenses
        answer={current?.answer ?? null}
        error={companyId ? (current?.error ?? null) : "forbidden"}
        onRetry={retry}
        backHref={`/${locale}/dashboard`}
        siteHref={(id) => `/${locale}/projects/${id}/invoices?view=ledger`}
        expenseHref={(siteId, id) => `/${locale}/projects/${siteId}/invoices/${id}`}
      />
    </div>
  );
}
