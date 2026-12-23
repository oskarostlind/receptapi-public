/**
 * collectStats() — aggregerade tal för Mission Control (ARCHITECTURE.md §1, §4.4).
 * Inga personuppgifter: bara count/sum. Läser inte Request; auth görs i route.ts.
 *
 * Anonyma anropare har syntetiska api_keys-rader (key_prefix "anon", en per IP-hash).
 * De räknas inte som nycklar (samma som GET /api/admin/keys), men deras anrop ingår i
 * api_requests/requests_30d. api_usage.day är UTC-dagar (lib/api.ts).
 * api_requests = levererade anrop; nekade (429) ligger i api_rejected
 * (api_usage.rejected + anon_net_usage.rejected).
 */
import { accounts, anonNetUsage, apiKeys, apiUsage, getDb, hasDatabase } from "@receptapi/db";
import { and, count, gt, gte, ne, sql } from "drizzle-orm";
import {
  addDays,
  fillSeries,
  startOfStockholmDay,
  stockholmDay,
  STATS_TZ,
  STATS_VERSION,
  type Kpi,
  type Series,
  type StatsResponse,
  type UsersBlock,
} from "./contract";
import { getStripeRevenue } from "./revenue-stripe";

const PROJECT = "receptapi";
const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_ANON = sql`${apiKeys.keyPrefix} <> 'anon'`;

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

type DbPart = { users: UsersBlock; kpis: Kpi[]; series: Series[] };

async function collectDb(now: Date): Promise<DbPart> {
  const db = getDb();
  const today = stockholmDay(now);
  const frameStart = addDays(today, -30);
  const frameStartAt = startOfStockholmDay(frameStart);
  const todayStartAt = startOfStockholmDay(today);
  const since7d = new Date(now.getTime() - 7 * DAY_MS);
  const since30d = new Date(now.getTime() - 30 * DAY_MS);
  const utcToday = utcDay(now);
  // Samma fönster som /api/admin/keys (used_30d: idag − 29 … idag, UTC-dagar).
  const usage7dFrom = addDays(utcToday, -6);
  const usage30dFrom = addDays(utcToday, -29);

  const accountDay = sql<string>`to_char((${accounts.createdAt} AT TIME ZONE 'Europe/Stockholm')::date, 'YYYY-MM-DD')`;
  const keyDay = sql<string>`to_char((${apiKeys.createdAt} AT TIME ZONE 'Europe/Stockholm')::date, 'YYYY-MM-DD')`;
  const usageDay = sql<string>`to_char(${apiUsage.day}, 'YYYY-MM-DD')`;
  const netDay = sql<string>`to_char(${anonNetUsage.day}, 'YYYY-MM-DD')`;

  const [[acc], accountRows, keyRows, usageRows, [keys], [usage], [active], netRejectedRows] = await Promise.all([
    db
      .select({
        total: count(),
        new1d: sql<number>`(count(*) filter (where ${accounts.createdAt} >= ${todayStartAt.toISOString()}::timestamptz))::int`,
        new7d: sql<number>`(count(*) filter (where ${accounts.createdAt} >= ${since7d.toISOString()}::timestamptz))::int`,
        new30d: sql<number>`(count(*) filter (where ${accounts.createdAt} >= ${since30d.toISOString()}::timestamptz))::int`,
      })
      .from(accounts),
    db
      .select({ day: accountDay, n: count() })
      .from(accounts)
      .where(gte(accounts.createdAt, frameStartAt))
      .groupBy(accountDay),
    db
      .select({ day: keyDay, n: count() })
      .from(apiKeys)
      .where(and(gte(apiKeys.createdAt, frameStartAt), NOT_ANON))
      .groupBy(keyDay),
    db
      .select({
        day: usageDay,
        n: sql<number>`coalesce(sum(${apiUsage.count}), 0)::int`,
        rejected: sql<number>`coalesce(sum(${apiUsage.rejected}), 0)::int`,
      })
      .from(apiUsage)
      .where(gte(apiUsage.day, frameStart))
      .groupBy(usageDay),
    db
      .select({
        total: sql<number>`(count(*) filter (where ${apiKeys.active}))::int`,
        paying: sql<number>`(count(*) filter (where ${apiKeys.plan} <> 'free' and ${apiKeys.status} = 'active'))::int`,
        pastDue: sql<number>`(count(*) filter (where ${apiKeys.status} = 'past_due'))::int`,
        free: sql<number>`(count(*) filter (where ${apiKeys.plan} = 'free' and ${apiKeys.active}))::int`,
        unclaimedPaid: sql<number>`(count(*) filter (where ${apiKeys.keyHash} is null and ${apiKeys.plan} <> 'free'))::int`,
      })
      .from(apiKeys)
      .where(NOT_ANON),
    db
      .select({ n: sql<number>`coalesce(sum(${apiUsage.count}), 0)::int` })
      .from(apiUsage)
      .where(gte(apiUsage.day, usage30dFrom)),
    db
      .select({
        d7: sql<number>`(count(distinct ${apiUsage.apiKeyId}) filter (where ${apiUsage.day} >= ${usage7dFrom}))::int`,
        d30: sql<number>`(count(distinct ${apiUsage.apiKeyId}))::int`,
      })
      .from(apiUsage)
      .innerJoin(apiKeys, sql`${apiKeys.id} = ${apiUsage.apiKeyId}`)
      .where(and(gte(apiUsage.day, usage30dFrom), gt(apiUsage.count, 0), ne(apiKeys.keyPrefix, "anon"))),
    db
      .select({ day: netDay, n: sql<number>`coalesce(sum(${anonNetUsage.rejected}), 0)::int` })
      .from(anonNetUsage)
      .where(gte(anonNetUsage.day, frameStart))
      .groupBy(netDay),
  ]);

  const rejectedByDay = new Map<string, number>();
  for (const r of [...usageRows.map((u) => ({ day: u.day, n: u.rejected })), ...netRejectedRows]) {
    rejectedByDay.set(r.day, (rejectedByDay.get(r.day) ?? 0) + Number(r.n));
  }
  const rejectedRows = [...rejectedByDay].map(([day, n]) => ({ day, n }));

  const users: UsersBlock = {
    noun: "API-konton",
    total: Number(acc?.total ?? 0),
    new1d: Number(acc?.new1d ?? 0),
    new7d: Number(acc?.new7d ?? 0),
    new30d: Number(acc?.new30d ?? 0),
    active7d: Number(active?.d7 ?? 0),
    active30d: Number(active?.d30 ?? 0),
  };

  const kpis: Kpi[] = [
    { key: "api_keys_total", label: "Aktiva API-nycklar", value: Number(keys?.total ?? 0), unit: "count", hint: "exkl. anonyma" },
    { key: "paying_keys", label: "Betalande nycklar", value: Number(keys?.paying ?? 0), unit: "count", hint: "plan ≠ free, status active" },
    { key: "past_due_keys", label: "Förfallna betalningar", value: Number(keys?.pastDue ?? 0), unit: "count", hint: "status past_due" },
    { key: "free_keys", label: "Gratisnycklar", value: Number(keys?.free ?? 0), unit: "count" },
    { key: "requests_30d", label: "API-anrop 30 d", value: Number(usage?.n ?? 0), unit: "count", hint: "UTC-dagar, inkl. anonyma" },
    { key: "unclaimed_paid_keys", label: "Ej hämtade betalnycklar", value: Number(keys?.unclaimedPaid ?? 0), unit: "count", hint: "köpta men inte hämtade på /konto" },
  ];

  const series: Series[] = [
    { key: "users_new", label: "Nya API-konton", unit: "count", points: fillSeries(accountRows, now) },
    { key: "api_keys_new", label: "Nya API-nycklar", unit: "count", points: fillSeries(keyRows, now) },
    { key: "api_requests", label: "API-anrop (UTC-dag)", unit: "count", points: fillSeries(usageRows.map((u) => ({ day: u.day, n: u.n })), now) },
    { key: "api_rejected", label: "Nekade API-anrop (429, UTC-dag)", unit: "count", points: fillSeries(rejectedRows, now) },
  ];

  return { users, kpis, series };
}

export async function collectStats(now = new Date()): Promise<StatsResponse> {
  const warnings: string[] = [];

  const dbPromise: Promise<DbPart | null> = hasDatabase()
    ? collectDb(now).catch((e: unknown) => {
        console.error("[stats] db-fel", e);
        warnings.push("db: fel vid räkning");
        return null;
      })
    : (warnings.push("db: DATABASE_URL saknas"), Promise.resolve(null));

  const [dbPart, stripe] = await Promise.all([dbPromise, getStripeRevenue(now)]);
  warnings.push(...stripe.warnings);

  const body: StatsResponse = {
    version: STATS_VERSION,
    project: PROJECT,
    generatedAt: now.toISOString(),
    tz: STATS_TZ,
    users: dbPart?.users ?? null,
    kpis: dbPart?.kpis ?? [],
    series: dbPart?.series ?? [],
    revenue: stripe.revenue,
  };
  if (warnings.length) body.warnings = warnings;
  return body;
}
