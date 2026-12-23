/**
 * GET  /api/admin/keys            Lista alla nycklar med förbrukning (aldrig själva nyckeln).
 *                                  Per nyckel även avtappningsdetektering (lib/harvest.ts):
 *                                  unique_recipes_30d, unique_recipes_total, coverage_total (0–1),
 *                                  sweep_share_30d, repeat_ratio_30d, sweep_coverage_30d,
 *                                  harvest_suspect, harvest_reason. `call_log_migrated: false`
 *                                  = migrering 0010 ej körd (fälten är då 0/null).
 *                                  Projekt (key_projects): project_name, project_website,
 *                                  project_description, project_missing (null före 0010).
 *      ?anon=1                     Ta med anonyma IP-rader (med nätverk /24 och user-agent).
 *      ?nets=1                     Lägg till `nets`: anonyma anrop per nätverk i dag (topp 50).
 *                                  Rader "geo:<land>" = anrop som spärrats för att de kom utanför Norden.
 * POST /api/admin/keys  { owner_email, plan? , daily_limit? }
 * Header: authorization: Bearer <ADMIN_TOKEN>
 * POST returns the plaintext key exactly once.
 */
import { apiKeys, getDb, hasDatabase, PLANS, type Plan } from "@receptapi/db";
import { NextResponse } from "next/server";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";
import { listKeys } from "@/lib/admin-keys";
import { generateApiKey, PLAN_LIMITS } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  const params = new URL(req.url).searchParams;
  return NextResponse.json(await listKeys({ includeAnon: params.get("anon") === "1", includeNets: params.get("nets") === "1" }));
}

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  let body: { owner_email?: string; plan?: string; daily_limit?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const ownerEmail = body.owner_email?.trim();
  if (!ownerEmail || !ownerEmail.includes("@")) {
    return NextResponse.json({ error: "owner_email krävs" }, { status: 400 });
  }
  const plan = (PLANS as readonly string[]).includes(body.plan ?? "") ? (body.plan as Plan) : "free";
  const dailyLimit = Number.isFinite(body.daily_limit) && (body.daily_limit as number) > 0 ? Math.floor(body.daily_limit as number) : PLAN_LIMITS[plan];

  const { plaintext, hash, prefix } = generateApiKey();
  const [row] = await getDb()
    .insert(apiKeys)
    .values({ keyHash: hash, keyPrefix: prefix, ownerEmail, plan, dailyLimit, active: true })
    .returning({ id: apiKeys.id, createdAt: apiKeys.createdAt });

  return NextResponse.json(
    {
      data: { id: row.id, key: plaintext, key_prefix: prefix, owner_email: ownerEmail, plan, daily_limit: dailyLimit, created_at: row.createdAt },
      note: "Spara nyckeln nu – den visas bara en gång.",
    },
    { status: 201 },
  );
}
