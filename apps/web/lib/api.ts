/**
 * API v1 helpers: authentication, rate limiting, response envelope.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { anonNetUsage, apiKeys, apiUsage, apiUsageGeo, getDb, hasDatabase, type Plan } from "@receptapi/db";
import { after, NextResponse } from "next/server";
import { DemoLimiter } from "./demo";
import { variantsForPlan, type ImageAccess } from "./image-access";
import { ANON_COUNTRIES, ANON_COUNTRIES_LABEL, ANON_DAILY_LIMIT, ANON_NET_DAILY_LIMIT, ATTRIBUTION, DEMO_DAILY_LIMIT, DEMO_SLUGS, PLAN_LIMITS, SITE_URL } from "./site";

export type AuthResult =
  | { ok: true; tier: Plan | "anonymous"; keyId: number | null; limit: number; used: number; demo?: boolean }
  | { ok: false; status: 401 | 403 | 429 | 503; error: string; tier?: Plan | "anonymous"; limit?: number; used?: number };

export function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

/** Generates a new plaintext key. Format: rapi_<40 hex>. */
export function generateApiKey(): { plaintext: string; hash: string; prefix: string } {
  const plaintext = `rapi_${randomBytes(20).toString("hex")}`;
  return { plaintext, hash: sha256(plaintext), prefix: plaintext.slice(0, 12) };
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function clientIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("cf-connecting-ip") ??
    "0.0.0.0"
  );
}

/**
 * The caller's network: IPv4 /24 ("203.0.113.0/24") or IPv6 /48
 * ("2001:db8:1::/48"). Used to group IPs and for the per-network limit.
 */
export function clientNet(ip: string): string {
  const v4 = ip.replace(/^::ffff:/i, "");
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(v4);
  if (m) return v4 === "0.0.0.0" ? "unknown" : `${m[1]}.${m[2]}.${m[3]}.0/24`;
  if (ip.includes(":")) {
    const [head, tail = ""] = ip.toLowerCase().split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const fill = Array(Math.max(0, 8 - left.length - right.length)).fill("0");
    const groups = [...left, ...fill, ...right].map((g) => g.replace(/^0+(?=.)/, "") || "0");
    return `${groups.slice(0, 3).join(":")}::/48`;
  }
  return "unknown";
}

type Bump = { accepted: boolean; used: number };

/**
 * Counts one call against a daily budget in a single round-trip.
 * Only calls within the limit increment `count`; calls over it increment
 * `rejected`, so usage figures show what was actually served.
 *
 * Accepted iff the old count was below the limit. From the returned row:
 * new count < limit → accepted; count == limit → accepted unless a rejection
 * has already been recorded today (rejections only happen once count == limit).
 * Exact as long as the limit doesn't change mid-day (plan change): then at most
 * one call is misjudged.
 */
function decide(row: { count: number; rejected: number }, limit: number): Bump {
  const accepted = row.count < limit || (row.count === limit && row.rejected === 0);
  return { accepted, used: accepted ? row.count : row.count + row.rejected };
}

async function bumpUsage(keyId: number, limit: number): Promise<Bump> {
  const db = getDb();
  const [row] = await db
    .insert(apiUsage)
    .values({ apiKeyId: keyId, day: today(), count: 1, rejected: 0 })
    .onConflictDoUpdate({
      target: [apiUsage.apiKeyId, apiUsage.day],
      set: {
        count: sql`case when ${apiUsage.count} < ${limit} then ${apiUsage.count} + 1 else ${apiUsage.count} end`,
        rejected: sql`case when ${apiUsage.count} < ${limit} then ${apiUsage.rejected} else ${apiUsage.rejected} + 1 end`,
      },
    })
    .returning({ count: apiUsage.count, rejected: apiUsage.rejected });
  return decide(row, limit);
}

async function bumpNet(net: string): Promise<Bump> {
  const db = getDb();
  const [row] = await db
    .insert(anonNetUsage)
    .values({ net, day: today(), count: 1, rejected: 0 })
    .onConflictDoUpdate({
      target: [anonNetUsage.net, anonNetUsage.day],
      set: {
        count: sql`case when ${anonNetUsage.count} < ${ANON_NET_DAILY_LIMIT} then ${anonNetUsage.count} + 1 else ${anonNetUsage.count} end`,
        rejected: sql`case when ${anonNetUsage.count} < ${ANON_NET_DAILY_LIMIT} then ${anonNetUsage.rejected} else ${anonNetUsage.rejected} + 1 end`,
      },
    })
    .returning({ count: anonNetUsage.count, rejected: anonNetUsage.rejected });
  return decide(row, ANON_NET_DAILY_LIMIT);
}

/**
 * Takes back one counted call when the network limit refuses it. The refusal is
 * recorded on the network row (anon_net_usage.rejected), not here, so the
 * invariant decide() relies on (rejected > 0 only once count == limit) holds.
 */
async function unbumpUsage(keyId: number): Promise<void> {
  await getDb()
    .update(apiUsage)
    .set({ count: sql`greatest(${apiUsage.count} - 1, 0)` })
    .where(and(eq(apiUsage.apiKeyId, keyId), eq(apiUsage.day, today())));
}

/**
 * Counts a keyed call per country (api_usage_geo) after the response is sent.
 * Best effort: never delays or fails the API call.
 */
function recordKeyGeo(keyId: number, country: string | null, accepted: boolean): void {
  const cc = (country || "XX").slice(0, 8);
  const work = () =>
    getDb()
      .insert(apiUsageGeo)
      .values({ apiKeyId: keyId, day: today(), country: cc, count: accepted ? 1 : 0, rejected: accepted ? 0 : 1 })
      .onConflictDoUpdate({
        target: [apiUsageGeo.apiKeyId, apiUsageGeo.day, apiUsageGeo.country],
        set: accepted ? { count: sql`${apiUsageGeo.count} + 1` } : { rejected: sql`${apiUsageGeo.rejected} + 1` },
      })
      .then(() => undefined)
      .catch((e: unknown) => console.error("[api] geo", e instanceof Error ? e.message : e));
  try {
    after(work);
  } catch {
    // Outside a request scope (tests/scripts): skip.
  }
}

/**
 * Anonymous callers get a synthetic api_keys row keyed by a hash of their IP.
 * This keeps the rate-limit logic uniform. The row also records the caller's
 * network and first-seen User-Agent (never the full IP).
 */
async function anonymousKeyId(ip: string, net: string, userAgent: string | null, country: string | null): Promise<number> {
  const db = getDb();
  const hash = sha256(`anon:${ip}`);
  const [existing] = await db.select({ id: apiKeys.id }).from(apiKeys).where(eq(apiKeys.keyHash, hash)).limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(apiKeys)
    .values({
      keyHash: hash,
      keyPrefix: "anon",
      ownerEmail: "anonymous@receptapi.se",
      plan: "free",
      dailyLimit: ANON_DAILY_LIMIT,
      active: true,
      clientNet: net,
      userAgent: userAgent ? userAgent.slice(0, 200) : null,
      country,
    })
    .onConflictDoNothing()
    .returning({ id: apiKeys.id });
  if (row) return row.id;
  const [again] = await db.select({ id: apiKeys.id }).from(apiKeys).where(eq(apiKeys.keyHash, hash)).limit(1);
  return again.id;
}

export async function authenticate(req: Request): Promise<AuthResult> {
  if (!hasDatabase()) {
    return { ok: false, status: 503, error: "Databasen är inte konfigurerad." };
  }
  const db = getDb();
  const key = req.headers.get("x-api-key")?.trim();

  if (key) {
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.keyHash, sha256(key))).limit(1);
    if (!row) {
      return { ok: false, status: 401, error: "Ogiltig API-nyckel." };
    }
    if (!row.active || row.status !== "active") {
      return { ok: false, status: 401, error: "Nyckeln är inaktiv.", tier: row.plan };
    }
    const { accepted, used } = await bumpUsage(row.id, row.dailyLimit);
    recordKeyGeo(row.id, req.headers.get("x-vercel-ip-country")?.trim().toUpperCase() || null, accepted);
    if (!accepted) {
      return {
        ok: false,
        status: 429,
        error: `Dagsgränsen (${row.dailyLimit} anrop) är nådd. Uppgradera på ${SITE_URL}/priser.`,
        tier: row.plan,
        limit: row.dailyLimit,
        used,
      };
    }
    return { ok: true, tier: row.plan, keyId: row.id, limit: row.dailyLimit, used };
  }

  // Vercel sets x-vercel-ip-country on every request; it is absent only locally.
  // Outside the Nordics, keyless calls run in demo mode: a fixed sample of
  // recipes (DEMO_SLUGS) and a lower daily limit. A free key works everywhere.
  const country = req.headers.get("x-vercel-ip-country")?.trim().toUpperCase() || null;
  const demo = !!country && !(ANON_COUNTRIES as readonly string[]).includes(country);
  if (demo) return authenticateDemo(req, country);
  const anonLimit = ANON_DAILY_LIMIT;

  const ip = clientIp(req);
  const net = clientNet(ip);
  const keyId = await anonymousKeyId(ip, net, req.headers.get("user-agent"), country);
  const { accepted, used } = await bumpUsage(keyId, anonLimit);
  if (!accepted) {
    return {
      ok: false,
      status: 429,
      error: `Anonym dagsgräns (${anonLimit} anrop) är nådd. Skaffa en gratis nyckel: ${SITE_URL}/priser.`,
      tier: "anonymous",
      limit: anonLimit,
      used,
    };
  }
  if (net !== "unknown") {
    const netBump = await bumpNet(net);
    if (!netBump.accepted) {
      await unbumpUsage(keyId);
      return {
        ok: false,
        status: 429,
        error: `Dagsgränsen för anonyma anrop från ditt nätverk (${ANON_NET_DAILY_LIMIT} anrop) är nådd. Skaffa en gratis nyckel: ${SITE_URL}/priser.`,
        tier: "anonymous",
        limit: anonLimit,
        used: anonLimit,
      };
    }
  }
  return { ok: true, tier: "anonymous", keyId, limit: anonLimit, used };
}

/**
 * Demo mode never touches Postgres: no api_keys/api_usage rows, no geo:<CC>
 * counters in anon_net_usage, no network limit. The daily limit per IP is kept
 * in memory (best effort per function instance, see DemoLimiter), and the
 * routes answer from cached data (lib/demo-data.ts). Each call is logged as
 * "[demo] <country> <path>" (with " 429" when refused) instead of counted;
 * grep the Vercel logs for "[demo]". The IP is never logged.
 */
const demoLimiter = new DemoLimiter(DEMO_DAILY_LIMIT);

function authenticateDemo(req: Request, country: string): AuthResult {
  const cc = country.slice(0, 8);
  const path = (() => {
    try {
      return new URL(req.url).pathname;
    } catch {
      return "?";
    }
  })();
  const { accepted, used } = demoLimiter.hit(clientIp(req), today());
  if (!accepted) {
    console.log(`[demo] ${cc} ${path} 429`);
    return {
      ok: false,
      status: 429,
      error: `Anonym dagsgräns (${DEMO_DAILY_LIMIT} anrop) är nådd. Skaffa en gratis nyckel: ${SITE_URL}/priser.`,
      tier: "anonymous",
      limit: DEMO_DAILY_LIMIT,
      used,
    };
  }
  console.log(`[demo] ${cc} ${path}`);
  return { ok: true, tier: "anonymous", keyId: null, limit: DEMO_DAILY_LIMIT, used, demo: true };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-api-key",
};

function rateHeaders(a: { tier?: string; limit?: number; used?: number }): Record<string, string> {
  const h: Record<string, string> = { ...CORS, "x-receptapi-tier": a.tier ?? "anonymous" };
  if (a.limit != null) {
    h["x-ratelimit-limit"] = String(a.limit);
    h["x-ratelimit-remaining"] = String(Math.max(0, a.limit - (a.used ?? 0)));
  }
  return h;
}

export type Meta = {
  attribution: string;
  source?: string | { name: string | null; url: string } | null;
  total?: number;
  limit?: number;
  offset?: number;
  tier?: string;
  [k: string]: unknown;
};

export function ok(data: unknown, auth: AuthResult & { ok: true }, meta: Partial<Meta> = {}, status = 200) {
  return NextResponse.json(
    { data, meta: { attribution: ATTRIBUTION, ...meta, tier: auth.tier, ...(auth.demo ? { demo: DEMO_NOTE } : {}) } },
    { status, headers: rateHeaders(auth) },
  );
}

export function fail(auth: AuthResult & { ok: false }) {
  return NextResponse.json(
    { error: auth.error, meta: { attribution: ATTRIBUTION } },
    { status: auth.status, headers: rateHeaders(auth) },
  );
}

export function notFound(message = "Hittades inte.", auth?: AuthResult & { ok: true }) {
  return NextResponse.json(
    { error: message, meta: { attribution: ATTRIBUTION } },
    { status: 404, headers: auth ? rateHeaders(auth) : CORS },
  );
}

export const DEMO_NOTE = `Demoläge: utan nyckel utanför ${ANON_COUNTRIES_LABEL} visas ett urval på ${DEMO_SLUGS.length} recept. Hela banken med en gratis nyckel som fungerar överallt: ${SITE_URL}/priser`;

/** Demo-mode filter for recipe queries: the fixed sample, or undefined (everything). */
export function demoSlugs(auth: AuthResult & { ok: true }): readonly string[] | undefined {
  return auth.demo ? DEMO_SLUGS : undefined;
}

/** 403 for a recipe outside the demo sample. */
export function demoOnly(auth: AuthResult & { ok: true }) {
  return NextResponse.json(
    { error: `Receptet ingår inte i demourvalet. ${DEMO_NOTE}`, demo_slugs: DEMO_SLUGS, meta: { attribution: ATTRIBUTION, tier: auth.tier } },
    { status: 403, headers: rateHeaders(auth) },
  );
}

/** 410 Gone for a recipe that was removed from the bank (see removed_recipes). */
export function gone(message: string, removed: Record<string, unknown>, auth: AuthResult & { ok: true }) {
  return NextResponse.json(
    { error: message, removed, meta: { attribution: ATTRIBUTION, tier: auth.tier } },
    { status: 410, headers: rateHeaders(auth) },
  );
}

export function badRequest(message: string, auth?: AuthResult & { ok: true }) {
  return NextResponse.json(
    { error: message, meta: { attribution: ATTRIBUTION } },
    { status: 400, headers: auth ? rateHeaders(auth) : CORS },
  );
}

/**
 * Strict query-param parsing. Returns {error} on invalid input instead of clamping.
 */
export function parsePaging(sp: URLSearchParams, defLimit: number, maxLimit = 100): { limit: number; offset: number } | { error: string } {
  const rawL = sp.get("limit");
  const rawO = sp.get("offset");
  let limit = defLimit;
  let offset = 0;
  if (rawL !== null && rawL !== "") {
    if (!/^\d+$/.test(rawL)) return { error: "limit måste vara ett heltal." };
    limit = Number.parseInt(rawL, 10);
    if (limit < 1 || limit > maxLimit) return { error: `limit måste vara mellan 1 och ${maxLimit}.` };
  }
  if (rawO !== null && rawO !== "") {
    if (!/^\d+$/.test(rawO)) return { error: "offset måste vara ett icke-negativt heltal." };
    offset = Number.parseInt(rawO, 10);
  }
  return { limit, offset };
}

export function options() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function intParam(v: string | null, def: number, max: number): number {
  const n = Number.parseInt(v ?? "", 10);
  if (Number.isNaN(n)) return def;
  return Math.min(Math.max(n, 0), max);
}

/**
 * Bildåtkomst för anropet: null utan riktig nyckel (anonyma anrop får aldrig bilder),
 * annars nyckelns id och de bildvarianter planen ger.
 */
export function imageAccess(auth: AuthResult & { ok: true }): ImageAccess | null {
  if (auth.tier === "anonymous" || auth.keyId == null) return null;
  return { keyId: auth.keyId, variants: variantsForPlan(auth.tier) };
}

/**
 * The id of the caller's real API key (sent with x-api-key), or null for
 * anonymous calls (synthetic per-IP rows) and demo mode. Call logging and the
 * per-key watermark apply only to real keys.
 */
export function realKeyId(auth: AuthResult & { ok: true }): number | null {
  if (auth.demo || auth.tier === "anonymous" || auth.keyId == null) return null;
  return auth.keyId;
}

export { PLAN_LIMITS };
