/**
 * S3-WEB-19 part 1: the refunds diagram of one site, a read-only page with
 * its own address (po.md §17.7), guarded on the server (§17.2 rule 7: the
 * server refuses, hiding in the client alone fails).
 *
 * Who sees it in this part: administrators of the site's company (owner
 * included), as the Hoàn tiền page today. A site manager and a worker are
 * sent to the projects list, as on the other project tabs. Rule 7 lets a
 * site manager see each lane whose figure he sees today: that comes with
 * the lane-by-lane rights in part 2, never by hiding in the client. No page
 * links here yet: the lane that owns the host page adds that one line after
 * this is pushed (plan §13.1 item 5).
 */
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { isCompanyAdmin } from "@/lib/auth/permissions";
import { loadProjectForPage } from "@/lib/api/project-load";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import { DiagramShell } from "@/components/diagrams/diagram-shell";
import { RefundsDiagram } from "@/components/diagrams/refunds-diagram";
import { pageTitle } from "@/lib/i18n/page-title";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("diagrams.refunds.pageTitle");

export default async function SiteRefundsDiagramPage({ params }: PageProps) {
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
      <RefundsDiagram key={projectId} projectId={projectId} siteName={load.project.name} />
    </DiagramShell>
  );
}
