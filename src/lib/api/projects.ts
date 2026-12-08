import type { Project, ProjectListResponse, ProjectUser, ProjectUsersResponse } from "@/types/project";
import { api } from "@/lib/api/http";

export async function fetchProjects(): Promise<Project[]> {
  const data = await api.get<ProjectListResponse>("/projects");
  return data.projects;
}

export interface CreateProjectPayload {
  /** Site address — mandatory, it identifies the project. */
  address: string;
  /** Optional label; omitted, the backend labels the project by its address. */
  name?: string;
  /** Budget amount in EUR (≥ 0). Omit to leave unset. */
  budget?: number;
  /** Funding source description (≤ 120 chars). Omit to leave unset. */
  budget_source?: string;
  /** Company to attach the project to. Optional — omit for a single-company admin (backend defaults to their one company); required to pick a target when the caller administers more than one. */
  company_id?: string;
}

export async function createProject(payload: CreateProjectPayload): Promise<Project> {
  return api.post<Project, CreateProjectPayload>("/projects", payload);
}

export interface UpdateProjectPayload {
  /** Send "" to label the project by its address again. */
  name?: string;
  /** Cannot be blanked — the backend rejects an empty address. */
  address?: string;
  invoice_prefix?: string | null;
  /** Budget amount in EUR (≥ 0). Send null to clear. Omit to leave unchanged. */
  budget?: number | null;
  /** Funding source description (≤ 120 chars). Send null to clear. Omit to leave unchanged. */
  budget_source?: string | null;
}

export async function updateProject(
  id: string,
  payload: UpdateProjectPayload,
): Promise<Project> {
  return api.put<Project, UpdateProjectPayload>(`/projects/${encodeURIComponent(id)}`, payload);
}

export async function deleteProject(id: string): Promise<void> {
  await api.delete(`/projects/${encodeURIComponent(id)}`);
}

export async function fetchProjectById(id: string): Promise<Project> {
  return api.get<Project>(`/projects/${encodeURIComponent(id)}`);
}

/** People on a project with their company role — read from /members, which
 * (unlike /users) carries the role and display name the team panel shows. */
export async function fetchProjectUsers(projectId: string): Promise<ProjectUsersResponse> {
  const res = await api.get<{
    members: {
      user_id: string;
      /** null for a worker reading another member's row (D1), as is the phone. */
      email: string | null;
      display_name: string | null;
      phone?: string | null;
      role_name: ProjectUser["role_name"];
    }[];
    total: number;
  }>(`/projects/${encodeURIComponent(projectId)}/members`);
  return {
    users: res.members.map((m) => ({
      id: m.user_id,
      email: m.email,
      display_name: m.display_name,
      phone: m.phone ?? null,
      role_name: m.role_name,
    })),
    total: res.total,
  };
}

// Member REMOVAL has a single path: removeMemberAction (server action, in
// projects/[id]/members/actions.ts — assignment DELETE with a legacy
// /users/<id> fallback on 404), used by both the members page and the
// projects list team panel. No client-side removeUserFromProject here.
