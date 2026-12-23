/**
 * GET /api/v1/recipes/removed?since=<ISO 8601>&limit=&offset=
 *
 * Recipes taken out of the bank, oldest first. Customers who store recipes
 * (meal plans, favourites) poll this and delete their copies within 30 days
 * (see /villkor#lagring).
 */
import { and, asc, count, gt, type SQL } from "drizzle-orm";
import { getDb, hasDatabase, removedRecipes } from "@receptapi/db";
import { NextResponse } from "next/server";
import { ATTRIBUTION } from "@/lib/site";
import { authenticate, badRequest, fail, ok, options, parsePaging } from "@/lib/api";
import { logCall } from "@/lib/call-log";
import { demoRemoved } from "@/lib/demo-data";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return options();
}

export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return fail(auth);
  const sp = new URL(req.url).searchParams;
  const paging = parsePaging(sp, 100, 1000);
  if ("error" in paging) return badRequest(paging.error, auth);
  const { limit, offset } = paging;

  const rawSince = sp.get("since")?.trim();
  let since: Date | undefined;
  if (rawSince) {
    since = new Date(rawSince);
    if (Number.isNaN(since.getTime())) {
      return badRequest(`Ogiltigt datum i since: "${rawSince}". Använd ISO 8601, t.ex. 2026-11-01 eller 2026-11-01T00:00:00Z.`, auth);
    }
  }

  if (!hasDatabase()) return ok([], auth, { total: 0, limit, offset, since: since?.toISOString() ?? null });

  if (auth.demo) {
    // Demo mode: in memory over the cached list (tag "removed", 1 h), never a live query.
    let res: Awaited<ReturnType<typeof demoRemoved>>;
    try {
      res = await demoRemoved(since, limit, offset);
    } catch (e) {
      console.error("[recipes/removed]", e);
      return unavailable();
    }
    return ok(
      res.rows.map((r) => ({ slug: r.slug, title: r.title, reason: r.reason, removed_at: r.removedAt.toISOString() })),
      auth,
      { total: res.total, limit, offset, since: since?.toISOString() ?? null },
    );
  }

  const db = getDb();
  const conds: SQL[] = [];
  if (since) conds.push(gt(removedRecipes.removedAt, since));
  const where = conds.length ? and(...conds) : undefined;

  let rows: { slug: string; title: string | null; reason: string; removedAt: Date }[];
  let total: number;
  try {
    [rows, [{ total }]] = await Promise.all([
      db
        .select({
          slug: removedRecipes.slug,
          title: removedRecipes.title,
          reason: removedRecipes.reason,
          removedAt: removedRecipes.removedAt,
        })
        .from(removedRecipes)
        .where(where)
        .orderBy(asc(removedRecipes.removedAt), asc(removedRecipes.id))
        .limit(limit)
        .offset(offset),
      db.select({ total: count() }).from(removedRecipes).where(where),
    ]);
  } catch (e) {
    console.error("[recipes/removed]", e);
    return unavailable();
  }

  const res = ok(
    rows.map((r) => ({ slug: r.slug, title: r.title, reason: r.reason, removed_at: r.removedAt.toISOString() })),
    auth,
    { total, limit, offset, since: since?.toISOString() ?? null },
  );
  logCall(auth, { endpoint: "recipes.removed", status: 200, offset, limit, hasFilter: Boolean(since), resultCount: rows.length });
  return res;
}

function unavailable() {
  return NextResponse.json(
    { error: "Listan över borttagna recept är inte tillgänglig just nu. Försök igen senare.", meta: { attribution: ATTRIBUTION } },
    { status: 503, headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
