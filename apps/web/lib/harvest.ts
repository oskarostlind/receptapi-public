/**
 * Harvest detection: is a key being used to copy the whole recipe bank?
 *
 * Fed by api_call_log (90 days) and api_key_recipes (durable), see lib/call-log.ts.
 * The scoring is pure (scoreHarvest, maxContiguousRange) and unit-tested; the
 * SQL below only aggregates. Everything tolerates the tables not existing yet
 * (migration 0010 not run): `migrated: false` and no scores.
 *
 * Signals per key:
 * - unique_recipes_30d / unique_recipes_total and coverage = total / published.
 * - sweep_share_30d: share of list/search calls that are unfiltered and continue
 *   exactly where the key's previous unfiltered list call ended (offset ==
 *   previous offset + previous limit). A real app searches and filters; a
 *   harvester pages through everything.
 * - repeat_ratio_30d: detail hits / unique recipes. Apps re-fetch popular
 *   recipes (high ratio); harvesters fetch each once (≈ 1).
 * - sweep_coverage_30d: the longest contiguous offset range the key's
 *   unfiltered list calls covered in 30 days, as a share of the bank.
 */
import { inArray, sql, type SQL } from "drizzle-orm";
import { apiCallLog, apiKeyRecipes, getDb, recipes } from "@receptapi/db";
import { errorMessage, isMissingTable } from "./db-errors";
import { HARVEST_COVERAGE_TOTAL, HARVEST_REPEAT_RATIO_MAX, HARVEST_SWEEP_COVERAGE, HARVEST_UNIQUE_30D } from "./site";

export type KeyCallStats = {
  /** Distinct recipes fetched in full (200) in the last 30 days. */
  uniqueRecipes30d: number;
  /** Full-recipe fetches (200) in the last 30 days. */
  detailHits30d: number;
  /** Distinct recipes ever fetched in full (api_key_recipes). */
  uniqueRecipesTotal: number;
  /** recipes.list + search calls (200) in the last 30 days. */
  listCalls30d: number;
  /** Of those: unfiltered calls continuing from the previous unfiltered call. */
  sweepCalls30d: number;
  /** Item ranges [start, end) of unfiltered recipes.list calls in the last 30 days. */
  intervals: [number, number][];
};

export type HarvestScore = {
  unique_recipes_30d: number;
  unique_recipes_total: number;
  /** 0–1 */
  coverage_total: number;
  /** 0–1; null without list/search calls. */
  sweep_share_30d: number | null;
  /** Detail hits per unique recipe; null without detail calls. */
  repeat_ratio_30d: number | null;
  /** 0–1 */
  sweep_coverage_30d: number;
  harvest_suspect: boolean;
  harvest_reason: string | null;
};

export const emptyStats = (): KeyCallStats => ({
  uniqueRecipes30d: 0,
  detailHits30d: 0,
  uniqueRecipesTotal: 0,
  listCalls30d: 0,
  sweepCalls30d: 0,
  intervals: [],
});

/** Length of the longest contiguous range covered by the union of [start, end) intervals. */
export function maxContiguousRange(intervals: readonly (readonly [number, number])[]): number {
  const list = intervals.filter(([s, e]) => e > s).map(([s, e]) => [s, e] as [number, number]);
  list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let best = 0;
  let curS = -1;
  let curE = -1;
  for (const [s, e] of list) {
    if (curE < 0 || s > curE) {
      curS = s;
      curE = e;
    } else if (e > curE) {
      curE = e;
    }
    best = Math.max(best, curE - curS);
  }
  return best;
}

const pct = (x: number) => `${(x * 100).toLocaleString("sv-SE", { maximumFractionDigits: 1 })} %`;
const nf = (n: number) => n.toLocaleString("sv-SE");

export function scoreHarvest(s: KeyCallStats, published: number): HarvestScore {
  const coverage = published > 0 ? Math.min(1, s.uniqueRecipesTotal / published) : 0;
  const repeat = s.uniqueRecipes30d > 0 ? s.detailHits30d / s.uniqueRecipes30d : null;
  const sweepShare = s.listCalls30d > 0 ? s.sweepCalls30d / s.listCalls30d : null;
  const sweepRange = maxContiguousRange(s.intervals);
  const sweepCoverage = published > 0 ? Math.min(1, sweepRange / published) : 0;

  const reasons: string[] = [];
  if (published > 0 && coverage >= HARVEST_COVERAGE_TOTAL) {
    reasons.push(`har hämtat ${pct(coverage)} av banken (${nf(s.uniqueRecipesTotal)} recept)`);
  }
  if (s.uniqueRecipes30d >= HARVEST_UNIQUE_30D && repeat != null && repeat < HARVEST_REPEAT_RATIO_MAX) {
    reasons.push(
      `${nf(s.uniqueRecipes30d)} unika recept på 30 d nästan utan omhämtningar (${repeat.toLocaleString("sv-SE", { maximumFractionDigits: 2 })} per recept)`,
    );
  }
  if (published > 0 && sweepCoverage >= HARVEST_SWEEP_COVERAGE) {
    reasons.push(`bläddrar igenom listan utan filter: ${pct(sweepCoverage)} av banken i följd på 30 d`);
  }
  const reason = reasons.length ? reasons.join(" · ").replace(/^./, (c) => c.toUpperCase()) : null;

  return {
    unique_recipes_30d: s.uniqueRecipes30d,
    unique_recipes_total: s.uniqueRecipesTotal,
    coverage_total: coverage,
    sweep_share_30d: sweepShare,
    repeat_ratio_30d: repeat,
    sweep_coverage_30d: sweepCoverage,
    harvest_suspect: reasons.length > 0,
    harvest_reason: reason,
  };
}

/** "312 · 2,8 %" for the admin tables. */
export function coverageLabel(h: Pick<HarvestScore, "unique_recipes_total" | "coverage_total">): string {
  return `${nf(h.unique_recipes_total)} · ${(h.coverage_total * 100).toLocaleString("sv-SE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
}

// ---- SQL --------------------------------------------------------------------------

async function rows<T>(q: SQL): Promise<T[]> {
  const res = (await getDb().execute(q)) as unknown as { rows: T[] };
  return res.rows;
}

export type HarvestResult = { migrated: boolean; published: number; byKey: Map<number, HarvestScore>; stats: Map<number, KeyCallStats> };

/**
 * Harvest scores for the given keys (or every key with logged calls when
 * `keyIds` is omitted). Keys without data get a zero score.
 */
export async function harvestForKeys(keyIds?: readonly number[]): Promise<HarvestResult> {
  const out: HarvestResult = { migrated: true, published: 0, byKey: new Map(), stats: new Map() };
  if (keyIds && keyIds.length === 0) return out;
  const ids = keyIds ? [...keyIds] : null;
  const logKeys = ids ? inArray(apiCallLog.apiKeyId, ids) : sql`true`;
  const recKeys = ids ? inArray(apiKeyRecipes.apiKeyId, ids) : sql`true`;
  const since = sql`now() - interval '30 days'`;

  let detail: { k: number; hits: number; uniq: number }[];
  let total: { k: number; n: number }[];
  let sweep: { k: number; calls: number; sweeps: number }[];
  let intervals: { k: number; s: number; e: number }[];
  let published: { n: number }[];
  try {
    [detail, total, sweep, intervals, published] = await Promise.all([
      rows<{ k: number; hits: number; uniq: number }>(sql`
        select ${apiCallLog.apiKeyId} as k, count(*)::int as hits, count(distinct ${apiCallLog.slug})::int as uniq
        from ${apiCallLog}
        where ${apiCallLog.endpoint} = 'recipes.detail' and ${apiCallLog.status} = 200 and ${apiCallLog.ts} >= ${since} and ${logKeys}
        group by 1`),
      rows<{ k: number; n: number }>(sql`
        select ${apiKeyRecipes.apiKeyId} as k, count(*)::int as n from ${apiKeyRecipes} where ${recKeys} group by 1`),
      // lag() partitioned by has_filter = the previous call of the same kind, so an
      // unfiltered call is compared with the key's previous unfiltered call.
      rows<{ k: number; calls: number; sweeps: number }>(sql`
        select k, count(*)::int as calls,
               (count(*) filter (where not f and prev_off is not null and off = prev_off + prev_lim))::int as sweeps
        from (
          select ${apiCallLog.apiKeyId} as k, ${apiCallLog.hasFilter} as f, ${apiCallLog.pageOffset} as off,
                 lag(${apiCallLog.pageOffset}) over w as prev_off, lag(${apiCallLog.pageLimit}) over w as prev_lim
          from ${apiCallLog}
          where ${apiCallLog.endpoint} in ('recipes.list', 'search') and ${apiCallLog.status} = 200
            and ${apiCallLog.ts} >= ${since} and ${logKeys}
          window w as (partition by ${apiCallLog.apiKeyId}, ${apiCallLog.hasFilter} order by ${apiCallLog.ts}, ${apiCallLog.id})
        ) t
        group by k`),
      rows<{ k: number; s: number; e: number }>(sql`
        select distinct ${apiCallLog.apiKeyId} as k, ${apiCallLog.pageOffset} as s,
               ${apiCallLog.pageOffset} + least(${apiCallLog.pageLimit}, coalesce(${apiCallLog.resultCount}, ${apiCallLog.pageLimit})) as e
        from ${apiCallLog}
        where ${apiCallLog.endpoint} = 'recipes.list' and ${apiCallLog.status} = 200 and not ${apiCallLog.hasFilter}
          and ${apiCallLog.pageOffset} is not null and ${apiCallLog.pageLimit} is not null
          and ${apiCallLog.ts} >= ${since} and ${logKeys}`),
      rows<{ n: number }>(sql`select count(*)::int as n from ${recipes}`),
    ]);
  } catch (e) {
    if (isMissingTable(e)) return { ...out, migrated: false };
    console.error("[harvest]", errorMessage(e));
    throw e;
  }

  out.published = Number(published[0]?.n ?? 0);
  const get = (k: number) => {
    let s = out.stats.get(k);
    if (!s) out.stats.set(k, (s = emptyStats()));
    return s;
  };
  for (const id of ids ?? []) get(id);
  for (const d of detail) Object.assign(get(Number(d.k)), { detailHits30d: Number(d.hits), uniqueRecipes30d: Number(d.uniq) });
  for (const t of total) get(Number(t.k)).uniqueRecipesTotal = Number(t.n);
  for (const s of sweep) Object.assign(get(Number(s.k)), { listCalls30d: Number(s.calls), sweepCalls30d: Number(s.sweeps) });
  for (const i of intervals) get(Number(i.k)).intervals.push([Number(i.s), Number(i.e)]);
  for (const [k, s] of out.stats) out.byKey.set(k, scoreHarvest(s, out.published));
  return out;
}

/** Same as harvestForKeys but never throws (admin views): errors count as not migrated. */
export async function harvestSafe(keyIds?: readonly number[]): Promise<HarvestResult & { error?: string }> {
  try {
    return await harvestForKeys(keyIds);
  } catch (e) {
    return { migrated: false, published: 0, byKey: new Map(), stats: new Map(), error: errorMessage(e) };
  }
}

// ---- One key / one user (admin) -------------------------------------------------------

export type EndpointCount = { endpoint: string; calls: number; notFound: number; gone: number };
export type LoggedCall = {
  keyPrefix: string;
  ts: string;
  endpoint: string;
  status: number;
  slug: string | null;
  offset: number | null;
  limit: number | null;
  hasFilter: boolean;
  resultCount: number | null;
};

/** Calls per endpoint (30 d) and the latest calls for an owner's keys. */
export async function userCallLog(
  email: string,
  latest = 50,
): Promise<{ migrated: boolean; perEndpoint: EndpointCount[]; latest: LoggedCall[]; error?: string }> {
  try {
    const [per, last] = await Promise.all([
      rows<{ endpoint: string; calls: number; nf: number; g: number }>(sql`
        select l.endpoint, count(*)::int as calls,
               (count(*) filter (where l.status = 404))::int as nf, (count(*) filter (where l.status = 410))::int as g
        from api_call_log l join api_keys k on k.id = l.api_key_id
        where lower(k.owner_email) = ${email} and l.ts >= now() - interval '30 days'
        group by 1 order by 2 desc`),
      rows<{
        key_prefix: string;
        ts: string;
        endpoint: string;
        status: number;
        slug: string | null;
        page_offset: number | null;
        page_limit: number | null;
        has_filter: boolean;
        result_count: number | null;
      }>(sql`
        select k.key_prefix, l.ts, l.endpoint, l.status, l.slug, l.page_offset, l.page_limit, l.has_filter, l.result_count
        from api_call_log l join api_keys k on k.id = l.api_key_id
        where lower(k.owner_email) = ${email}
        order by l.ts desc, l.id desc
        limit ${latest}`),
    ]);
    return {
      migrated: true,
      perEndpoint: per.map((p) => ({ endpoint: p.endpoint, calls: Number(p.calls), notFound: Number(p.nf), gone: Number(p.g) })),
      latest: last.map((l) => ({
        keyPrefix: l.key_prefix,
        ts: l.ts,
        endpoint: l.endpoint,
        status: Number(l.status),
        slug: l.slug,
        offset: l.page_offset,
        limit: l.page_limit,
        hasFilter: Boolean(l.has_filter),
        resultCount: l.result_count,
      })),
    };
  } catch (e) {
    if (!isMissingTable(e)) console.error("[harvest] userCallLog", errorMessage(e));
    return { migrated: false, perEndpoint: [], latest: [], ...(isMissingTable(e) ? {} : { error: errorMessage(e) }) };
  }
}

/**
 * Distinct recipes fetched in full per owner e-mail (lower-case), across all of
 * the owner's keys, so rotating keys does not split the count.
 */
export async function uniqueRecipesByUser(): Promise<{ migrated: boolean; byEmail: Map<string, number> }> {
  try {
    const list = await rows<{ e: string; n: number }>(sql`
      select lower(k.owner_email) as e, count(distinct r.recipe_id)::int as n
      from api_key_recipes r join api_keys k on k.id = r.api_key_id
      group by 1`);
    return { migrated: true, byEmail: new Map(list.map((x) => [x.e, Number(x.n)])) };
  } catch (e) {
    if (!isMissingTable(e)) console.error("[harvest] uniqueRecipesByUser", errorMessage(e));
    return { migrated: false, byEmail: new Map() };
  }
}
