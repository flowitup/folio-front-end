import type { ReactNode } from "react";
import { pageTitle } from "@/lib/i18n/page-title";

/** The company's personal-money expenses: a client page, so its tab title is set here. */
export const generateMetadata = pageTitle("companyPersonalExpenses.title");

export default function CompanyPersonalExpensesLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
