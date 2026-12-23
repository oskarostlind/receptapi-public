/**
 * POST /api/admin/migrate
 * Header: authorization: Bearer <ADMIN_TOKEN>
 * Body (optional): { "baseline": true }   -> mark all pending migrations as
 *                                            applied WITHOUT running them (use
 *                                            when the schema was created with
 *                                            `drizzle-kit push` earlier).
 *
 * Applies the drizzle-kit migrations bundled in @receptapi/db/migrations.
 * Each migration runs as one non-interactive Neon HTTP transaction together
 * with its row in `receptapi_migrations`, so a failed migration leaves nothing
 * behind. Idempotent: already-applied migrations are skipped.
 *
 * Returns { applied: string[], skipped: string[], pending?: string[], error? }.
 */
import { getSql, hasDatabase } from "@receptapi/db";
import { migrations, splitStatements } from "@receptapi/db/migrations";
import { NextResponse } from "next/server";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TRACKING_TABLE = "receptapi_migrations";

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();

  let baseline = false;
  try {
    const text = await req.text();
    if (text.trim()) baseline = Boolean((JSON.parse(text) as { baseline?: boolean }).baseline);
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }

  // Raw Neon HTTP client – needed for sql.transaction() and plain DDL.
  const sql = getSql();

  await sql.query(
    `CREATE TABLE IF NOT EXISTS "${TRACKING_TABLE}" (
       "name" text PRIMARY KEY,
       "applied_at" timestamptz NOT NULL DEFAULT now()
     )`,
  );

  const appliedRows = (await sql.query(`SELECT "name" FROM "${TRACKING_TABLE}"`)) as { name: string }[];
  const already = new Set(appliedRows.map((r) => r.name));

  const applied: string[] = [];
  const skipped: string[] = [];

  for (const m of migrations) {
    if (already.has(m.name)) {
      skipped.push(m.name);
      continue;
    }
    const statements = baseline ? [] : splitStatements(m.sql);
    try {
      await sql.transaction([
        ...statements.map((s) => sql.query(s)),
        sql.query(`INSERT INTO "${TRACKING_TABLE}" ("name") VALUES ($1)`, [m.name]),
      ]);
      applied.push(m.name);
    } catch (e) {
      const pending = migrations.filter((x) => !already.has(x.name) && !applied.includes(x.name)).map((x) => x.name);
      return NextResponse.json(
        {
          applied,
          skipped,
          pending,
          error: `Migration ${m.name} misslyckades: ${e instanceof Error ? e.message : String(e)}`,
        },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ applied, skipped, baseline });
}
