/** Data for the signed-in /konto dashboard. */
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { apiKeys, apiUsage, getDb, type KeyStatus, type Plan } from "@receptapi/db";

export type AccountKey = {
  id: number;
  plan: Plan;
  status: KeyStatus;
  active: boolean;
  dailyLimit: number;
  keyPrefix: string;
  pending: boolean;
  hasSubscription: boolean;
  createdAt: Date;
  usedToday: number;
  used30d: number;
};

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function accountKeys(email: string): Promise<AccountKey[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: apiKeys.id,
      plan: apiKeys.plan,
      status: apiKeys.status,
      active: apiKeys.active,
      dailyLimit: apiKeys.dailyLimit,
      keyPrefix: apiKeys.keyPrefix,
      keyHash: apiKeys.keyHash,
      subscriptionId: apiKeys.stripeSubscriptionId,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.ownerEmail, email), ne(apiKeys.keyPrefix, "anon")))
    .orderBy(desc(apiKeys.createdAt));
  if (rows.length === 0) return [];

  const today = isoDay(new Date());
  const since = isoDay(new Date(Date.now() - 29 * 24 * 3600 * 1000));
  const usage = await db
    .select({
      keyId: apiUsage.apiKeyId,
      total: sql<number>`coalesce(sum(${apiUsage.count}), 0)::int`,
      today: sql<number>`coalesce(sum(case when ${apiUsage.day} = ${today} then ${apiUsage.count} else 0 end), 0)::int`,
    })
    .from(apiUsage)
    .where(and(inArray(apiUsage.apiKeyId, rows.map((r) => r.id)), gte(apiUsage.day, since)))
    .groupBy(apiUsage.apiKeyId);
  const byKey = new Map(usage.map((u) => [u.keyId, u]));

  return rows.map((r) => ({
    id: r.id,
    plan: r.plan,
    status: r.status,
    active: r.active,
    dailyLimit: r.dailyLimit,
    keyPrefix: r.keyPrefix,
    pending: r.keyHash === null,
    hasSubscription: r.subscriptionId !== null,
    createdAt: r.createdAt,
    usedToday: Number(byKey.get(r.id)?.today ?? 0),
    used30d: Number(byKey.get(r.id)?.total ?? 0),
  }));
}
