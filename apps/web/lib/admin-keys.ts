/**
 * Key listing shared by GET /api/admin/keys and the /konto/admin dashboard.
 * Never returns the key itself (only its prefix).
 */
import { and, desc, gte, inArray, ne, sql } from "drizzle-orm";
import { accounts, anonNetUsage, apiKeys, apiUsage, getDb } from "@receptapi/db";
import { harvestSafe, type HarvestScore } from "./harvest";
import { projectsByEmail } from "./projects";

export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function listKeys({ includeAnon = false, includeNets = false } = {}) {
  const db = getDb();

  const rows = await db
    .select({
      id: apiKeys.id,
      keyPrefix: apiKeys.keyPrefix,
      ownerEmail: apiKeys.ownerEmail,
      plan: apiKeys.plan,
      status: apiKeys.status,
      active: apiKeys.active,
      dailyLimit: apiKeys.dailyLimit,
      hasKey: sql<boolean>`${apiKeys.keyHash} is not null`,
      hasSubscription: sql<boolean>`${apiKeys.stripeSubscriptionId} is not null`,
      clientNet: apiKeys.clientNet,
      userAgent: apiKeys.userAgent,
      country: apiKeys.country,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(includeAnon ? undefined : ne(apiKeys.keyPrefix, "anon"))
    .orderBy(desc(apiKeys.createdAt));

  const today = isoDay(new Date());
  const since = isoDay(new Date(Date.now() - 29 * 24 * 3600 * 1000));
  const usage =
    rows.length === 0
      ? []
      : await db
          .select({
            keyId: apiUsage.apiKeyId,
            total: sql<number>`coalesce(sum(${apiUsage.count}), 0)::int`,
            today: sql<number>`coalesce(sum(case when ${apiUsage.day} = ${today} then ${apiUsage.count} else 0 end), 0)::int`,
            rejected: sql<number>`coalesce(sum(${apiUsage.rejected}), 0)::int`,
            rejectedToday: sql<number>`coalesce(sum(case when ${apiUsage.day} = ${today} then ${apiUsage.rejected} else 0 end), 0)::int`,
            lastDay: sql<string | null>`max(${apiUsage.day})`,
          })
          .from(apiUsage)
          .where(and(inArray(apiUsage.apiKeyId, rows.map((r) => r.id)), gte(apiUsage.day, since)))
          .groupBy(apiUsage.apiKeyId);
  const byKey = new Map(usage.map((u) => [u.keyId, u]));

  // Call log / harvest detection (migration 0010). Tolerates the tables missing.
  const [harvest, projects] = await Promise.all([
    harvestSafe(rows.filter((r) => r.keyPrefix !== "anon").map((r) => r.id)),
    projectsByEmail(),
  ]);
  const noHarvest: HarvestScore = {
    unique_recipes_30d: 0,
    unique_recipes_total: 0,
    coverage_total: 0,
    sweep_share_30d: null,
    repeat_ratio_30d: null,
    sweep_coverage_30d: 0,
    harvest_suspect: false,
    harvest_reason: null,
  };

  const data = rows.map((r) => {
    const u = byKey.get(r.id);
    const usedToday = Number(u?.today ?? 0);
    const rejectedToday = Number(u?.rejectedToday ?? 0);
    const anon = r.keyPrefix === "anon";
    return {
      id: r.id,
      key_prefix: r.keyPrefix,
      owner_email: r.ownerEmail,
      plan: r.plan,
      status: r.status,
      active: r.active,
      pending: !r.hasKey,
      has_subscription: r.hasSubscription,
      daily_limit: r.dailyLimit,
      used_today: usedToday,
      used_30d: Number(u?.total ?? 0),
      rejected_today: rejectedToday,
      rejected_30d: Number(u?.rejected ?? 0),
      last_used_day: u?.lastDay ?? null,
      over_limit_today: rejectedToday > 0,
      ...(anon ? { client_net: r.clientNet, user_agent: r.userAgent, country: r.country } : {}),
      created_at: r.createdAt,
      ...(anon ? {} : (harvest.byKey.get(r.id) ?? noHarvest)),
      ...(anon ? {} : projectFields(projects, r.ownerEmail)),
    };
  });

  let nets: AdminNet[] | undefined;
  if (includeNets) {
    const ipsPerNet = db
      .select({
        net: apiKeys.clientNet,
        ips: sql<number>`count(*)::int`.as("ips"),
        uas: sql<string[]>`(array_agg(distinct ${apiKeys.userAgent}) filter (where ${apiKeys.userAgent} is not null))[1:3]`.as("uas"),
      })
      .from(apiKeys)
      .where(sql`${apiKeys.keyPrefix} = 'anon' and ${apiKeys.clientNet} is not null`)
      .groupBy(apiKeys.clientNet)
      .as("ipn");
    const rowsNets = await db
      .select({
        net: anonNetUsage.net,
        served: anonNetUsage.count,
        rejected: anonNetUsage.rejected,
        ips: ipsPerNet.ips,
        uas: ipsPerNet.uas,
      })
      .from(anonNetUsage)
      .leftJoin(ipsPerNet, sql`${ipsPerNet.net} = ${anonNetUsage.net}`)
      .where(sql`${anonNetUsage.day} = ${today}`)
      .orderBy(desc(sql`${anonNetUsage.count} + ${anonNetUsage.rejected}`))
      .limit(50);
    nets = rowsNets.map((n) => ({
      net: n.net,
      served_today: n.served,
      rejected_today: n.rejected,
      ips_total: n.ips ?? 0,
      user_agents: n.uas ?? [],
    }));
  }

  return {
    data,
    count: data.length,
    today,
    /** false until migration 0010 is run (harvest fields are then zero/null). */
    call_log_migrated: harvest.migrated,
    /** false until migration 0010 is run (project fields are then null). */
    projects_migrated: projects.migrated,
    published_recipes: harvest.published,
    ...(nets ? { nets } : {}),
  };
}

/** The owner's project (key_projects); untrusted text. project_missing is null before migration 0010. */
function projectFields(projects: Awaited<ReturnType<typeof projectsByEmail>>, email: string) {
  const p = projects.byEmail.get(email.toLowerCase());
  return {
    project_name: p?.projectName || null,
    project_website: p?.website || null,
    project_description: p?.description || null,
    project_missing: projects.migrated ? !p : null,
  };
}

export type AdminKey = Awaited<ReturnType<typeof listKeys>>["data"][number];
export type AdminNet = {
  net: string;
  served_today: number;
  rejected_today: number;
  ips_total: number;
  user_agents: string[];
};

/** Accounts (signed-up e-mails) with whether a password is set. */
export async function listAccounts() {
  return getDb()
    .select({
      email: accounts.email,
      hasPassword: sql<boolean>`${accounts.passwordHash} is not null`,
      hasGoogle: sql<boolean>`${accounts.googleSub} is not null`,
      createdAt: accounts.createdAt,
    })
    .from(accounts)
    .orderBy(desc(accounts.createdAt));
}
