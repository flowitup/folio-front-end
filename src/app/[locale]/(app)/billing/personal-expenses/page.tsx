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

type Read = { companyId: string; answer: CompanyPersonalExpensesResponse | null; error: "forbidden" | "failed" | null };

export default function CompanyPersonalExpensesPage() {
  const locale = useLocale();
  const companies = useOptionalAuth()?.user?.companies;
  const asked = useSearchParams().get("company");
  // The asked company, else the only company the reader administers.
  const adminCompanies = (companies ?? []).filter((c) => c.role === "admin");
  const companyId = asked ?? (adminCompanies.length === 1 ? adminCompanies[0].id : null);
  const companyName = (companies ?? []).find((c) => c.id === companyId)?.legal_name ?? "";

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
    <div className="p-4 md:p-6">
      <CompanyPersonalExpenses
        answer={current?.answer ?? null}
        error={companyId ? (current?.error ?? null) : "forbidden"}
        onRetry={retry}
        companyName={companyName}
        backHref={`/${locale}/dashboard`}
        siteHref={(id) => `/${locale}/projects/${id}/invoices`}
        expenseHref={(siteId, id) => `/${locale}/projects/${siteId}/invoices/${id}`}
      />
    </div>
  );
}
