/**
 * S3-WEB-19 part 2: the refunds diagram at company scope, a read-only page
 * with its own address, `/<locale>/billing/refundable-invoices/diagram`,
 * opened from the top of the company Hoàn tiền page. `?company=<id>` picks
 * the company; without it, the user's primary company where he is an
 * administrator, else the first such company.
 *
 * Guarded on the server (§17.2 rule 7): administrators of that company only
 * in this part, as the Hoàn tiền page today; anyone else is sent to that
 * page. The manager's lane-by-lane right waits for the per-lane rights (TL
 * C10 keeps his company view to the lanes without the table: the component
 * already reads a 403 of the overview that way).
 */
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { isCompanyAdmin } from "@/lib/auth/permissions";
import { DiagramShell } from "@/components/diagrams/diagram-shell";
import { RefundsCompanyDiagram } from "@/components/diagrams/refunds-company-diagram";
import { pageTitle } from "@/lib/i18n/page-title";

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = pageTitle("diagrams.refunds.pageTitle");

export default async function CompanyRefundsDiagramPage({ searchParams }: PageProps) {
  const locale = await getLocale();
  const session = await getSession();
  if (!session) redirect(`/${locale}/login`);

  const asked = (await searchParams).company;
  const companies = session.user.companies ?? [];
  const admins = companies.filter((c) => c.role === "admin");
  const company =
    typeof asked === "string"
      ? companies.find((c) => c.id === asked)
      : (admins.find((c) => c.is_primary) ?? admins[0]);
  if (!company || !isCompanyAdmin(companies, company.id, session.user.permissions)) {
    redirect(`/${locale}/billing/refundable-invoices`);
  }

  return (
    <DiagramShell>
      <RefundsCompanyDiagram key={company.id} companyId={company.id} companyName={company.legal_name} />
    </DiagramShell>
  );
}
