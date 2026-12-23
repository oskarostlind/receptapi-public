/**
 * Per-call log for real API keys (api_call_log) and the durable set of full
 * recipes each key has fetched (api_key_recipes). See migration 0010.
 *
 * Best effort, like recordKeyGeo in lib/api.ts: the writes run in after(), once
 * the response has been sent, and errors are only logged. Anonymous calls and
 * demo mode are never logged (demo mode never touches Postgres). If the tables
 * do not exist yet (migration not run) logging pauses for a while instead of
 * failing every call.
 */
import { lt, sql } from "drizzle-orm";
import { apiCallLog, apiKeyRecipes, getDb } from "@receptapi/db";
import { after } from "next/server";
import { realKeyId, type AuthResult } from "./api";
import { errorMessage, isMissingTable } from "./db-errors";
import { CALL_LOG_RETENTION_DAYS } from "./site";

export const CALL_ENDPOINTS = [
  "recipes.list",
  "recipes.detail",
  "recipes.removed",
  "search",
  "ingredients.list",
  "ingredients.detail",
] as const;
export type CallEndpoint = (typeof CALL_ENDPOINTS)[number];

export type CallInfo = {
  endpoint: CallEndpoint;
  /** 200, 404 or 410. Other statuses are ignored (429s are counted in api_usage). */
  status: number;
  /** Recipe or ingredient slug (detail calls). */
  slug?: string | null;
  /** recipes.id of a served recipe detail; records it in api_key_recipes. */
  recipeId?: number | null;
  offset?: number | null;
  limit?: number | null;
  hasFilter?: boolean;
  resultCount?: number | null;
};

const LOGGED_STATUSES = new Set([200, 404, 410]);
const PAUSE_MS = 10 * 60 * 1000;
let pausedUntil = 0;

/** The row to insert, or null when the call is not logged. Pure; exported for tests. */
export function callLogRow(auth: AuthResult & { ok: true }, info: CallInfo) {
  const keyId = realKeyId(auth);
  if (keyId == null || !LOGGED_STATUSES.has(info.status)) return null;
  const int = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.max(0, Math.min(Math.trunc(n), 2_147_483_647)));
  return {
    apiKeyId: keyId,
    endpoint: info.endpoint,
    status: info.status,
    slug: info.slug ? info.slug.slice(0, 200) : null,
    pageOffset: int(info.offset),
    pageLimit: int(info.limit),
    hasFilter: Boolean(info.hasFilter),
    resultCount: int(info.resultCount),
  };
}

/**
 * Logs one API call after the response is sent. Never awaits, never throws.
 * Call it right before returning the response from a v1 route.
 */
export function logCall(auth: AuthResult & { ok: true }, info: CallInfo): void {
  const row = callLogRow(auth, info);
  if (!row || Date.now() < pausedUntil) return;
  const recipe =
    info.endpoint === "recipes.detail" && info.status === 200 && info.recipeId != null && row.slug
      ? { apiKeyId: row.apiKeyId, recipeId: info.recipeId, slug: row.slug }
      : null;
  const work = async () => {
    try {
      const db = getDb();
      await Promise.all([
        db.insert(apiCallLog).values(row),
        recipe
          ? db
              .insert(apiKeyRecipes)
              .values(recipe)
              .onConflictDoUpdate({
                target: [apiKeyRecipes.apiKeyId, apiKeyRecipes.recipeId],
                set: { lastSeen: sql`now()`, hits: sql`${apiKeyRecipes.hits} + 1`, slug: recipe.slug },
              })
          : Promise.resolve(),
      ]);
    } catch (e) {
      if (isMissingTable(e)) {
        pausedUntil = Date.now() + PAUSE_MS;
        console.error("[api] call log: tables missing (run migration 0010); pausing 10 min");
      } else {
        console.error("[api] call log", errorMessage(e));
      }
    }
  };
  try {
    after(work);
  } catch {
    // Outside a request scope (tests/scripts): skip.
  }
}

export type PurgeResult = { migrated: true; deleted: number; more: boolean; retention_days: number } | { migrated: false; deleted: 0; retention_days: number };

/**
 * Deletes api_call_log rows older than CALL_LOG_RETENTION_DAYS, in batches so a
 * single call stays within the function time limit. `more` = rows are left;
 * call again. api_key_recipes is never purged here.
 */
export async function purgeCallLog({ batch = 50_000, maxBatches = 20 } = {}): Promise<PurgeResult> {
  const db = getDb();
  const cutoff = new Date(Date.now() - CALL_LOG_RETENTION_DAYS * 24 * 3600 * 1000);
  let deleted = 0;
  try {
    for (let i = 0; i < maxBatches; i++) {
      const res = (await db.execute(sql`
        with d as (
          delete from ${apiCallLog}
          where ${apiCallLog.id} in (
            select ${apiCallLog.id} from ${apiCallLog} where ${lt(apiCallLog.ts, cutoff)} limit ${batch}
          )
          returning 1
        )
        select count(*)::int as n from d`)) as unknown as { rows: { n: number }[] };
      const n = Number(res.rows[0]?.n ?? 0);
      deleted += n;
      if (n < batch) return { migrated: true, deleted, more: false, retention_days: CALL_LOG_RETENTION_DAYS };
    }
    return { migrated: true, deleted, more: true, retention_days: CALL_LOG_RETENTION_DAYS };
  } catch (e) {
    if (isMissingTable(e)) return { migrated: false, deleted: 0, retention_days: CALL_LOG_RETENTION_DAYS };
    throw e;
  }
}
