/**
 * S3-WEB-19, "Lương: từ chấm công đến đã trả" of one site (sprint-3/po.md
 * §17.7 row 3): a read-only page with its own address, guarded on the
 * server (§17.2 rule 7).
 *
 * Who sees it: whoever sees "Lương chưa trả" of the site today, that is
 * whoever reads the site's wages in full (`project:manage_labor` or
 * `project:view_pay`, the server's unrestricted labor scope, as block 1 of
 * the site overview); a member with his own pay only and a worker are sent
 * to the projects list. No page links here yet: the link on Nhân công ›
 * Tổng hợp comes with the push of this page.
 */
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { loadProjectForPage } from "@/lib/api/project-load";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import { DiagramShell } from "@/components/diagrams/diagram-shell";
import { WagesDiagram } from "@/components/diagrams/wages-diagram";
import { pageTitle } from "@/lib/i18n/page-title";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("diagrams.wages.title");

export default async function SiteWagesPage({ params }: PageProps) {
  const { id: projectId } = await params;
  const locale = await getLocale();

  const session = await getSession();
  if (!session) redirect(`/${locale}/login`);

  const load = await loadProjectForPage(projectId);
  if (load.kind === "unauthenticated") redirect(`/${locale}/login`);
  if (load.kind === "error") return <ProjectLoadError />;
  const projectPerms = load.kind === "ok" ? load.project.my_permissions : undefined;
  const allowed =
    load.kind === "ok" &&
    (can("project:manage_labor", session.user.permissions, projectPerms) ||
      can("project:view_pay", session.user.permissions, projectPerms));
  if (!allowed || load.kind !== "ok") redirect(`/${locale}/projects`);

  return (
    <DiagramShell>
      <WagesDiagram key={projectId} projectId={projectId} siteName={load.project.name} />
    </DiagramShell>
  );
}
