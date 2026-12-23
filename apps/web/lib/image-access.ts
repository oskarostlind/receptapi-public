/**
 * Vilken bildåtkomst en API-nyckel har, och uppslag av nyckeln för /bilder.
 * Plannivåer: ingen nyckel = inga bilder, gratisnyckel = bara miniatyr, betalplan = stor bild + miniatyr.
 */
import { eq } from "drizzle-orm";
import { apiKeys, getDb } from "@receptapi/db";

export type ImageVariant = "full" | "thumb";

const FULL_PLANS = new Set(["indie", "pro", "business"]);

/** Tillåtna varianter för en plan. Okänd plan behandlas som gratis (stänger vid tvekan). */
export function variantsForPlan(plan: string): readonly ImageVariant[] {
  return FULL_PLANS.has(plan) ? ["full", "thumb"] : ["thumb"];
}

export type ImageAccess = { keyId: number; variants: readonly ImageVariant[] };

type Cached = { active: boolean; plan: string; until: number };
const cache = new Map<number, Cached>();
const TTL_MS = 60_000;

/** Aktiv, riktig (inte anonym) nyckel? Kort minnescache per instans. Kastar vid DB-fel. */
export async function lookupKey(id: number): Promise<{ active: boolean; plan: string }> {
  const hit = cache.get(id);
  const now = Date.now();
  if (hit && hit.until > now) return hit;
  const [row] = await getDb()
    .select({ plan: apiKeys.plan, active: apiKeys.active, status: apiKeys.status, prefix: apiKeys.keyPrefix, hash: apiKeys.keyHash })
    .from(apiKeys)
    .where(eq(apiKeys.id, id))
    .limit(1);
  const value: Cached = {
    active: !!row && row.active && row.status === "active" && row.prefix !== "anon" && row.hash !== null,
    plan: row?.plan ?? "free",
    until: now + TTL_MS,
  };
  if (cache.size > 5000) cache.clear();
  cache.set(id, value);
  return value;
}
