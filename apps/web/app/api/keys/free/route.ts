/**
 * POST /api/keys/free  { email, project_name?, website?, description? }
 * Creates a Free-plan API key and returns the plaintext once.
 * Limits: one free key per e-mail (DB), 3 sign-ups per IP and day (in-memory).
 * The project fields (what the holder is building) are optional; when given they
 * are validated and stored in key_projects best effort (skipped before migration 0010).
 */
import { and, eq } from "drizzle-orm";
import { apiKeys, getDb, hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { generateApiKey, PLAN_LIMITS } from "@/lib/api";
import { createPasswordToken, WELCOME_TOKEN_DAYS } from "@/lib/auth";
import { freeKeyMail, mailConfigured, sendMail } from "@/lib/mail";
import { saveProject, validateProject } from "@/lib/projects";
import { SITE_URL } from "@/lib/site";
import { clientIp, rateLimited, validEmail } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "Databasen är inte konfigurerad." }, { status: 503 });

  let body: { email?: unknown; project_name?: unknown; website?: unknown; description?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") body = {};
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!validEmail(email)) return NextResponse.json({ error: "Ange en giltig e-postadress." }, { status: 400 });
  const project = validateProject(body);
  if (!project.ok) return NextResponse.json({ error: project.error }, { status: 400 });

  // After validation, so a typo in the form does not use up the day's attempts.
  if (rateLimited(`free:${clientIp(req)}`, 3, 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Max tre gratisnycklar per dag och IP-adress." }, { status: 429 });
  }

  const db = getDb();
  const [existing] = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(and(eq(apiKeys.ownerEmail, email), eq(apiKeys.plan, "free")))
    .limit(1);
  if (existing) {
    return NextResponse.json(
      { error: "Den här adressen har redan en gratisnyckel. Hör av dig om du tappat bort den." },
      { status: 409 },
    );
  }

  const { plaintext, hash, prefix } = generateApiKey();
  await db.insert(apiKeys).values({
    keyHash: hash,
    keyPrefix: prefix,
    ownerEmail: email,
    plan: "free",
    dailyLimit: PLAN_LIMITS.free,
    active: true,
    status: "active",
    claimedAt: new Date(),
  });

  // What the holder is building. Best effort: never blocks the sign-up.
  try {
    if (project.value) await saveProject(email, project.value);
  } catch (e) {
    console.error("[keys/free] could not save project", e);
  }

  // Confirmation with a "choose password" link (never the key itself). Best effort.
  try {
    if (mailConfigured()) {
      const token = await createPasswordToken(email, WELCOME_TOKEN_DAYS * 24 * 60);
      const passwordUrl = `${SITE_URL}/konto/losenord?token=${encodeURIComponent(token)}`;
      await sendMail({ to: email, ...freeKeyMail({ passwordUrl, days: WELCOME_TOKEN_DAYS }) });
    }
  } catch (e) {
    console.error("[keys/free] could not send confirmation", e);
  }

  return NextResponse.json(
    { data: { key: plaintext, plan: "free", daily_limit: PLAN_LIMITS.free }, note: "Spara nyckeln nu – den visas bara en gång." },
    { status: 201 },
  );
}
