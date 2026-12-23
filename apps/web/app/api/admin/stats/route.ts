/**
 * GET /api/admin/stats
 * Header: authorization: Bearer <ADMIN_TOKEN>
 *
 * Counts for scheduled-run reports:
 * {
 *   recipes: { total, by_text_status: {..}, by_verified: { true, false }, by_source: {..} },
 *   ingredients: { total, aliases },
 *   crawl_log: { total, by_source: { ica: { fetched, failed, ... }, ... }, last_fetched_at },
 *   harvest_suspects: [{ key_prefix, email, reason }],   // keys flagged by lib/harvest.ts; [] before migration 0010
 *   ms
 * }
 */
import { apiKeys, crawlLog, getDb, hasDatabase, ingredientAliases, ingredients, recipes, sources } from "@receptapi/db";
import { count, desc, eq, inArray, isNotNull, max } from "drizzle-orm";
import { NextResponse } from "next/server";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";
import { harvestSafe } from "@/lib/harvest";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();

  const started = Date.now();
  const db = getDb();

  const [
    [recipeTotal],
    [imageTotal],
    byTextStatus,
    byVerified,
    bySourceRecipes,
    [ingredientTotal],
    [aliasTotal],
    [crawlTotal],
    crawlBySourceStatus,
    harvestSuspects,
  ] = await Promise.all([
    db.select({ n: count() }).from(recipes),
    db.select({ n: count() }).from(recipes).where(isNotNull(recipes.imageKey)),
    db.select({ key: recipes.textStatus, n: count() }).from(recipes).groupBy(recipes.textStatus),
    db.select({ key: recipes.verified, n: count() }).from(recipes).groupBy(recipes.verified),
    db
      .select({ key: sources.name, n: count() })
      .from(recipes)
      .leftJoin(sources, eq(recipes.sourceId, sources.id))
      .groupBy(sources.name)
      .orderBy(desc(count())),
    db.select({ n: count() }).from(ingredients),
    db.select({ n: count() }).from(ingredientAliases),
    db.select({ n: count(), last: max(crawlLog.fetchedAt) }).from(crawlLog),
    db
      .select({ source: crawlLog.source, status: crawlLog.status, n: count(), last: max(crawlLog.fetchedAt) })
      .from(crawlLog)
      .groupBy(crawlLog.source, crawlLog.status),
    suspects(),
  ]);

  const crawlBySource: Record<string, Record<string, number> & { last_fetched_at?: string | null }> = {};
  for (const row of crawlBySourceStatus) {
    const bucket = (crawlBySource[row.source] ??= {});
    bucket[row.status] = Number(row.n);
    const last = row.last ? new Date(row.last).toISOString() : null;
    if (last && (!bucket.last_fetched_at || last > bucket.last_fetched_at)) bucket.last_fetched_at = last;
  }

  return NextResponse.json({
    recipes: {
      total: Number(recipeTotal?.n ?? 0),
      with_image: Number(imageTotal?.n ?? 0),
      by_text_status: toRecord(byTextStatus),
      by_verified: toRecord(byVerified.map((r) => ({ key: String(r.key), n: r.n }))),
      by_source: toRecord(bySourceRecipes.map((r) => ({ key: r.key ?? "(okänd)", n: r.n }))),
    },
    ingredients: {
      total: Number(ingredientTotal?.n ?? 0),
      aliases: Number(aliasTotal?.n ?? 0),
    },
    crawl_log: {
      total: Number(crawlTotal?.n ?? 0),
      last_fetched_at: crawlTotal?.last ? new Date(crawlTotal.last).toISOString() : null,
      by_source: crawlBySource,
    },
    harvest_suspects: harvestSuspects,
    ms: Date.now() - started,
  });
}

/** Keys flagged as possible harvesters (best effort: [] on any error or before migration 0010). */
async function suspects(): Promise<{ key_prefix: string; email: string; reason: string }[]> {
  try {
    const h = await harvestSafe();
    const flagged = [...h.byKey.entries()].filter(([, s]) => s.harvest_suspect);
    if (flagged.length === 0) return [];
    const keys = await getDb()
      .select({ id: apiKeys.id, prefix: apiKeys.keyPrefix, email: apiKeys.ownerEmail })
      .from(apiKeys)
      .where(inArray(apiKeys.id, flagged.map(([id]) => id)));
    const byId = new Map(keys.map((k) => [k.id, k]));
    return flagged
      .sort(([, a], [, b]) => b.coverage_total - a.coverage_total)
      .map(([id, s]) => ({ key_prefix: byId.get(id)?.prefix ?? `#${id}`, email: byId.get(id)?.email ?? "", reason: s.harvest_reason ?? "" }));
  } catch (e) {
    console.error("[admin/stats] harvest", e);
    return [];
  }
}

function toRecord(rows: { key: string; n: number | string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[r.key] = Number(r.n);
  return out;
}
