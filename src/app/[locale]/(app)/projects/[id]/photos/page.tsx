/**
 * Photos page — server component.
 * Parallel fetches: project metadata + first page of photos.
 * Auth-gated via getSession(); project access checked server-side.
 */

import { redirect, notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { getProjectById } from "@/lib/api/projects-server";
import { listProjectPhotos } from "@/lib/api/project-photos";
import { can, isPlatformOps } from "@/lib/auth/permissions";
import { PhotosGallery } from "./photos-gallery";
import { pageTitle } from "@/lib/i18n/page-title";
import { MediaTabs } from "@/components/layout/media-tabs";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("navigation.photos");

export default async function PhotosPage({ params }: PageProps) {
  const { id: projectId } = await params;
  const locale = await getLocale();

  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/login`);
  }

  // Parallel fetch — project metadata + initial photo list. A failed list is
  // null, not an empty one: the gallery must not claim the project has no media.
  const [project, photosResult] = await Promise.all([
    getProjectById(projectId).catch(() => null),
    listProjectPhotos(projectId, { page: 1, perPage: 50 }).catch(() => null),
  ]);

  // Project not found or no access → 404
  if (!project) {
    notFound();
  }

  // Effective per-project perms (global ∪ membership-role) so a project
  // admin/manager gets edit access. No owner_id bypass (D6, removed).
  const effectivePerms = project.my_permissions ?? session.user.permissions;
  const hasAdminPermission = isPlatformOps(effectivePerms);
  const canEdit = hasAdminPermission || can("project:update", session.user.permissions, project.my_permissions);

  return (
    <div className="px-6 py-6">
      <MediaTabs projectId={projectId} />
      <PhotosGallery
        projectId={projectId}
        initialPhotos={photosResult?.items ?? []}
        initialTotal={photosResult?.total ?? 0}
        initialLoadFailed={photosResult === null}
        canEdit={canEdit}
      />
    </div>
  );
}
