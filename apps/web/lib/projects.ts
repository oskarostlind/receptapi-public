/**
 * What each key holder is building (key_projects, migration 0010): project
 * name, website and a short description, keyed by owner e-mail (lower-case).
 * Asked for, optionally, at free sign-up and on /konto. Every field is optional;
 * a missing name or description is stored as "" (the columns are NOT NULL).
 *
 * The fields are untrusted text: render them escaped (React does) and only link
 * the website after isSafeWebsite(). Everything tolerates the table missing
 * (migration not run): reads return `migrated: false`, writes are skipped.
 */
import { eq, sql } from "drizzle-orm";
import { getDb, keyProjects, type KeyProject } from "@receptapi/db";
import { errorMessage, isMissingTable } from "./db-errors";

export const PROJECT_NAME_MAX = 80;
export const PROJECT_WEBSITE_MAX = 200;
export const PROJECT_DESCRIPTION_MAX = 500;

export type ProjectInput = { projectName: string; website: string | null; description: string };

const chars = (s: string) => [...s].length;

/** Removes control characters (keeps newlines in multi-line text) and trims. */
function clean(s: string, multiline: boolean): string {
  const noCtl = s.replace(/\r\n?/g, "\n").replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, multiline ? "" : " ");
  return multiline ? noCtl.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : noCtl.replace(/\s+/g, " ").trim();
}

/**
 * Accepts "example.se", "www.example.se/app", "https://example.se". Bare
 * domains get https://; an explicit http:// is kept. Returns the URL, null for
 * empty input, or an error message.
 */
export function normalizeWebsite(raw: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const bad = { ok: false as const, error: "Ange en giltig hemsida eller domän, t.ex. minapp.se." };
  let s = raw.trim();
  if (!s) return { ok: true, value: null };
  if (chars(s) > PROJECT_WEBSITE_MAX) return { ok: false, error: `Hemsidan får vara högst ${PROJECT_WEBSITE_MAX} tecken.` };
  if (/\s/.test(s)) return bad;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (scheme && !/^[a-z][a-z0-9+.-]*:\d/i.test(s)) {
    // Has a scheme (not just host:port): only http(s):// is allowed.
    if (!/^https?:\/\//i.test(s)) return bad;
  } else {
    s = `https://${s}`;
  }
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return bad;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return bad;
  if (url.username || url.password) return bad;
  const host = url.hostname.toLowerCase();
  const labels = host.split(".");
  if (labels.length < 2 || host.endsWith(".")) return bad;
  if (!labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return bad;
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) return bad; // also rejects IPv4 addresses
  const href = url.pathname === "/" && !url.search && !url.hash ? `${url.protocol}//${url.host}` : url.href;
  if (chars(href) > PROJECT_WEBSITE_MAX + 20) return bad;
  return { ok: true, value: href };
}

/** Only http(s) URLs are ever rendered as links. */
export function isSafeWebsite(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * Validates the optional { project_name?, website?, description? } in a request
 * body. value is null when every field is empty (nothing to store).
 */
export function validateProject(
  body: Record<string, unknown>,
): { ok: true; value: ProjectInput | null } | { ok: false; error: string } {
  if (body.project_name != null && typeof body.project_name !== "string") return { ok: false, error: "Ogiltigt projektnamn." };
  const name = typeof body.project_name === "string" ? clean(body.project_name, false) : "";
  if (chars(name) > PROJECT_NAME_MAX) return { ok: false, error: `Projektnamnet får vara högst ${PROJECT_NAME_MAX} tecken.` };

  if (body.website != null && typeof body.website !== "string") return { ok: false, error: "Ogiltig hemsida." };
  const site = normalizeWebsite(typeof body.website === "string" ? body.website : "");
  if (!site.ok) return site;

  if (body.description != null && typeof body.description !== "string") return { ok: false, error: "Ogiltig beskrivning." };
  const description = typeof body.description === "string" ? clean(body.description, true) : "";
  if (chars(description) > PROJECT_DESCRIPTION_MAX) {
    return { ok: false, error: `Beskrivningen får vara högst ${PROJECT_DESCRIPTION_MAX} tecken.` };
  }
  if (!name && !site.value && !description) return { ok: true, value: null };
  return { ok: true, value: { projectName: name, website: site.value, description } };
}

// ---- Database -------------------------------------------------------------------------

export async function getProject(email: string): Promise<{ migrated: boolean; project: KeyProject | null }> {
  try {
    const [row] = await getDb().select().from(keyProjects).where(eq(keyProjects.ownerEmail, email.trim().toLowerCase())).limit(1);
    return { migrated: true, project: row ?? null };
  } catch (e) {
    if (!isMissingTable(e)) console.error("[projects] get", errorMessage(e));
    return { migrated: false, project: null };
  }
}

export async function projectsByEmail(): Promise<{ migrated: boolean; byEmail: Map<string, KeyProject> }> {
  try {
    const list = await getDb().select().from(keyProjects);
    return { migrated: true, byEmail: new Map(list.map((p) => [p.ownerEmail.toLowerCase(), p])) };
  } catch (e) {
    if (!isMissingTable(e)) console.error("[projects] list", errorMessage(e));
    return { migrated: false, byEmail: new Map() };
  }
}

/** Creates or replaces the owner's project. "not_migrated" when the table is missing. */
export async function saveProject(email: string, p: ProjectInput): Promise<"ok" | "not_migrated"> {
  try {
    await getDb()
      .insert(keyProjects)
      .values({ ownerEmail: email.trim().toLowerCase(), projectName: p.projectName, website: p.website, description: p.description })
      .onConflictDoUpdate({
        target: keyProjects.ownerEmail,
        set: { projectName: p.projectName, website: p.website, description: p.description, updatedAt: sql`now()` },
      });
    return "ok";
  } catch (e) {
    if (isMissingTable(e)) return "not_migrated";
    throw e;
  }
}
