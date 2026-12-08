/**
 * Documents page — server component.
 * Documents are admin/manager-only: the backend requires effective
 * `project:update` on EVERY documents route, list and download included, so
 * the project is resolved first and the rest of the data is only fetched for
 * a caller who may actually read it. A member gets a calm "not available"
 * panel instead of a wall of 403 toasts.
 */

import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Lock } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import {
  listProjectDocuments,
  listDocumentTags,
  listDocumentUploaders,
} from "@/lib/api/project-documents";
import { listMembers } from "@/lib/api/members";
import { loadProjectForPage } from "@/lib/api/project-load";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import { can, isPlatformOps } from "@/lib/auth/permissions";
import { realEmail, userDisplayName } from "@/lib/auth/user-display";
import { DocumentsPanel } from "./documents-panel";
import { pageTitle } from "@/lib/i18n/page-title";
import { MediaTabs } from "@/components/layout/media-tabs";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("navigation.documents");

export default async function DocumentsPage({ params }: PageProps) {
  const { id: projectId } = await params;
  const locale = await getLocale();

  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/login`);
  }

  // Only 403/404 is "no access" (the redirect below); an outage or a timeout
  // keeps the URL and offers "Thử lại" (J1-035).
  const load = await loadProjectForPage(projectId);
  if (load.kind === "unauthenticated") redirect(`/${locale}/login`);
  if (load.kind === "error") return <ProjectLoadError />;
  const project = load.kind === "ok" ? load.project : null;

  // Membership gate: platform ops or project member (non-null project means
  // access granted by BE). Use the project's EFFECTIVE permissions (global ∪
  // membership-role perms) so a project admin/manager sees the same controls
  // as platform ops.
  const effectivePerms = project?.my_permissions ?? session.user.permissions;
  const hasAdminPermission = isPlatformOps(effectivePerms);

  // If the project fetch failed entirely (403/404), redirect
  if (!project && !hasAdminPermission) {
    redirect(`/${locale}/projects`);
  }

  // No owner_id bypass (D6, owner bypass removed) — read AND edit rights both
  // follow the project:update permission admins/managers get from the matrix.
  const isAdminOrOwner =
    hasAdminPermission ||
    can("project:update", session.user.permissions, project?.my_permissions);

  if (!isAdminOrOwner) {
    const t = await getTranslations("documents.restricted");
    return (
      <div className="px-6 py-6">
        <MediaTabs projectId={projectId} />
        <div className="flex flex-col items-center gap-2 py-16 text-center">
          <Lock className="size-7 text-muted-foreground" aria-hidden />
          <p className="text-sm font-medium">{t("title")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("body")}</p>
        </div>
      </div>
    );
  }

  // Parallel fetch — members, documents, tags and uploaders. The uploader
  // filter is built from the documents' actual uploaders (former members and
  // unassigned company admins included), not from the assignments; null tells
  // the panel the list could not be read so it retries on the client.
  const [members, docsResult, tags, uploaders] = await Promise.all([
    listMembers(projectId).catch(() => []),
    // null, not an empty page: the panel shows an error with a retry instead
    // of "no documents yet".
    listProjectDocuments(projectId).catch(() => null),
    listDocumentTags(projectId).catch(() => [] as string[]),
    listDocumentUploaders(projectId).catch(() => null),
  ]);

  // Adapt ProjectMember[] to the shape the panel/list components expect. A
  // phone-only account's synthetic address is never shown: it reads by its phone.
  const adaptedMembers = members.map((m) => ({
    id: m.user_id,
    firstName: userDisplayName(m) || undefined,
    email: realEmail(m) || undefined,
  }));

  return (
    <div className="px-6 py-6">
      <MediaTabs projectId={projectId} />
      <DocumentsPanel
        projectId={projectId}
        initialDocuments={docsResult?.items ?? []}
        initialTotal={docsResult?.total ?? 0}
        initialLoadFailed={docsResult === null}
        initialTags={tags}
        initialUploaders={uploaders}
        members={adaptedMembers}
        currentUserId={session.user.id}
        isAdminOrOwner={isAdminOrOwner}
      />
    </div>
  );
}
