/**
 * Labor page — thin server component.
 *
 * The page itself is almost entirely client-driven (tabs, attendance,
 * summary, roster — see labor-page-client.tsx), but the roster tab's
 * initial date must be computed server-side and handed down as a plain
 * string: a client component's `useState(() => new Date())` initializer
 * runs during BOTH the server render pass and the browser hydration pass,
 * and those two clocks can disagree (container UTC vs. a browser in a
 * different timezone), producing a React #418 hydration mismatch right
 * around midnight. Computing it once here and passing it as a prop makes
 * the server-rendered HTML and the hydrated client agree by construction.
 *
 * Access gate, as on the other project tabs: someone who cannot see the
 * project (the API answers 403 or 404) goes back to the projects list instead
 * of a manager shell full of "Failed to load" and 0,00 € figures. Any other
 * failure (an outage, a timeout) keeps the URL and offers "Thử lại" (J1-035).
 */

import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { getSession } from "@/lib/auth/session";
import { loadProjectForPage } from "@/lib/api/project-load";
import { ProjectLoadError } from "@/components/projects/project-load-error";
import { isPlatformOps } from "@/lib/auth/permissions";
import { parisDayKey } from "@/lib/utils/paris-day";
import { LaborPageClient } from "./labor-page-client";
import { pageTitle } from "@/lib/i18n/page-title";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const generateMetadata = pageTitle("navigation.labor");

export default async function LaborPage({ params }: PageProps) {
  const { id: projectId } = await params;
  const locale = await getLocale();

  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/login`);
  }

  const load = await loadProjectForPage(projectId);
  if (load.kind === "unauthenticated") redirect(`/${locale}/login`);
  if (load.kind === "error") return <ProjectLoadError />;
  if (load.kind === "notFound" && !isPlatformOps(session.user.permissions)) {
    redirect(`/${locale}/projects`);
  }

  // Today in Paris: the UTC day is still yesterday between 00:00 and 02:00.
  const initialDate = parisDayKey();
  return <LaborPageClient initialDate={initialDate} />;
}
