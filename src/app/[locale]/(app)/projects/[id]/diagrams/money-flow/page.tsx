/**
 * S3-WEB-19, "Tiền của công trình đi đâu" of one site (po.md §17.7 row 1): a
 * read-only page with its own address, guarded on the server (§17.2 rule 7).
 *
 * Who sees it: whoever sees the site's budget, that is the administrators of
 * the site's company (owner included); the server's `money_flow` is null for
 * anyone without `project:view_budget`. A site manager and a worker are sent
 * to the projects list, as on the refunds diagram. No page links here yet:
 * block 3 of the site overview ("Xem sơ đồ đầy đủ") is WA's one line once
 * this is in the build (po.md §17.6).
 */
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { isCompanyAdmin } from "@/lib/auth/permissions";
import { loadProjectForPage } from "@/lib/api/project-load";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import { DiagramShell } from "@/components/diagrams/diagram-shell";
import { MoneyFlowDiagram } from "@/components/diagrams/money-flow-diagram";
import { pageTitle } from "@/lib/i18n/page-title";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("diagrams.moneyFlow.title");

export default async function SiteMoneyFlowPage({ params }: PageProps) {
  const { id: projectId } = await params;
  const locale = await getLocale();

  const session = await getSession();
  if (!session) redirect(`/${locale}/login`);

  const load = await loadProjectForPage(projectId);
  if (load.kind === "unauthenticated") redirect(`/${locale}/login`);
  if (load.kind === "error") return <ProjectLoadError />;
  const companyId = load.kind === "ok" ? (load.project.company_id ?? null) : null;
  const allowed =
    load.kind === "ok" && companyId !== null && isCompanyAdmin(session.user.companies, companyId, session.user.permissions);
  if (!allowed || load.kind !== "ok") redirect(`/${locale}/projects`);

  return (
    <DiagramShell>
      <MoneyFlowDiagram key={projectId} projectId={projectId} siteName={load.project.name} />
    </DiagramShell>
  );
}
