/**
 * POST /api/account/project  { project_name?, website?, description? }  (signed in)
 * Creates or updates what the signed-in user is building (key_projects).
 * 503 before migration 0010.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { currentEmail } from "@/lib/auth";
import { saveProject, validateProject } from "@/lib/projects";
import { clientIp, rateLimited } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const email = await currentEmail();
  if (!email) return NextResponse.json({ error: "Logga in först." }, { status: 401 });
  if (!hasDatabase()) return NextResponse.json({ error: "Databasen är inte konfigurerad." }, { status: 503 });
  if (rateLimited(`project:${email}:${clientIp(req)}`, 30, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök. Vänta en kvart." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const project = validateProject(body && typeof body === "object" ? (body as Record<string, unknown>) : {});
  if (!project.ok) return NextResponse.json({ error: project.error }, { status: 400 });
  if (!project.value) return NextResponse.json({ error: "Fyll i minst ett fält." }, { status: 400 });
  const value = project.value;

  try {
    if ((await saveProject(email, value)) === "not_migrated") {
      return NextResponse.json({ error: "Det går inte att spara projektet just nu. Försök igen senare." }, { status: 503 });
    }
  } catch (e) {
    console.error("[account/project]", e);
    return NextResponse.json({ error: "Något gick fel. Försök igen." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, project: { project_name: value.projectName, website: value.website, description: value.description } });
}
