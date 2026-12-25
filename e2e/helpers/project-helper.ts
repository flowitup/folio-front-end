import type { Page } from "@playwright/test";
import { apiAs } from "./auth-helper";
import { API_URL, type Persona } from "./stack";

/** The id of a seeded project. */
export async function projectId(name: string, persona: Persona = "admin"): Promise<string> {
  const api = await apiAs(persona);
  const { projects } = (await (await api.get(`${API_URL}/projects`)).json()) as {
    projects: Array<{ id: string; name: string }>;
  };
  await api.dispose();
  const project = projects.find((p) => p.name === name);
  if (!project) throw new Error(`No project "${name}" for ${persona}: is the database seeded?`);
  return project.id;
}

/**
 * Makes a seeded project the active one before the app loads (the app keeps the choice in
 * localStorage) and returns its id. Call it before the first `page.goto`.
 */
export async function selectProject(page: Page, name: string): Promise<string> {
  const id = await projectId(name);
  await page.addInitScript((value) => {
    if (!localStorage.getItem("selectedProjectId")) localStorage.setItem("selectedProjectId", value);
  }, id);
  return id;
}
