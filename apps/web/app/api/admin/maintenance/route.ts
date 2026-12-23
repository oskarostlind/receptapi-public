/**
 * POST /api/admin/maintenance
 * Header: authorization: Bearer <ADMIN_TOKEN>
 *
 * Housekeeping the nightly run calls once per run:
 * - deletes api_call_log rows older than CALL_LOG_RETENTION_DAYS (90), in
 *   batches; `more: true` = rows are left, call again.
 * api_key_recipes (which full recipes a key has fetched) is never purged here.
 *
 * Returns { call_log: { migrated, deleted, more?, retention_days }, ms }.
 * Before migration 0010: { call_log: { migrated: false, deleted: 0, ... } }.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";
import { purgeCallLog } from "@/lib/call-log";
import { errorMessage } from "@/lib/db-errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  const started = Date.now();
  try {
    const callLog = await purgeCallLog();
    return NextResponse.json({ call_log: callLog, ms: Date.now() - started });
  } catch (e) {
    console.error("[admin/maintenance]", e);
    return NextResponse.json({ error: `Rensningen misslyckades: ${errorMessage(e)}` }, { status: 500 });
  }
}
