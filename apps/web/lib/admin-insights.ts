/**
 * Range-, country- and per-user queries for /konto/admin (not part of the
 * Mission Control contract in lib/stats). All days are UTC days, like api_usage.
 *
 * Countries: anonymous calls use the country on their synthetic api_keys row
 * (first seen); keyed calls use api_usage_geo, recorded from 2026-11-30.
 */
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@receptapi/db";

export const GEO_SINCE = "2026-11-30";
const DAY_MS = 24 * 3600 * 1000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const PRESETS = [
  { key: "7", label: "7 d", days: 7 },
  { key: "30", label: "30 d", days: 30 },
  { key: "90", label: "90 d", days: 90 },
  { key: "365", label: "12 mån", days: 365 },
  { key: "allt", label: "Allt", days: 0 },
] as const;

export type Bucket = "day" | "week" | "month";
export type Range = { from: string; to: string; preset: string | null; days: number; bucket: Bucket };

export const utcToday = () => new Date().toISOString().slice(0, 10);
export const addDaysUtc = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const spanDays = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;

async function rows<T>(q: SQL): Promise<T[]> {
  const res = (await getDb().execute(q)) as unknown as { rows: T[] };
  return res.rows;
}

async function firstUsageDay(): Promise<string> {
  const [r] = await rows<{ d: string | null }>(sql`select to_char(min(day), 'YYYY-MM-DD') as d from api_usage`);
  return r?.d ?? utcToday();
}

/** Reads ?p=7|30|90|365|allt or ?from=&to= (YYYY-MM-DD). Default: 30 days. */
export async function parseRange(sp: { p?: string; from?: string; to?: string }): Promise<Range> {
  const today = utcToday();
  let from: string;
  let to = today;
  let preset: string | null = null;
  if (sp.from && DAY_RE.test(sp.from) && !Number.isNaN(Date.parse(sp.from))) {
    from = sp.from;
    if (sp.to && DAY_RE.test(sp.to) && !Number.isNaN(Date.parse(sp.to))) to = sp.to;
    if (to > today) to = today;
    if (from > to) [from, to] = [to, from];
  } else {
    const p = PRESETS.find((x) => x.key === sp.p) ?? PRESETS[1];
    preset = p.key;
    from = p.days ? addDaysUtc(today, -(p.days - 1)) : await firstUsageDay();
  }
  const days = spanDays(from, to);
  const bucket: Bucket = days > 400 ? "month" : days > 120 ? "week" : "day";
  return { from, to, preset, days, bucket };
}

export type Point = { day: string; served: number; rejected: number; newUsers: number };

function bucketStart(day: string, bucket: Bucket): string {
  if (bucket === "day") return day;
  if (bucket === "month") return `${day.slice(0, 7)}-01`;
  const d = new Date(`${day}T00:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return addDaysUtc(day, -dow);
}

/** Calls per day (or week/month) in the range, optionally for one country. */
export async function usageSeries(r: Range, country: string | null, newUserDays: string[]): Promise<Point[]> {
  const parts = country
    ? await rows<{ d: string; s: number; j: number }>(sql`
        select to_char(u.day, 'YYYY-MM-DD') as d, sum(u.count)::int as s, sum(u.rejected)::int as j
        from api_usage u join api_keys k on k.id = u.api_key_id
        where k.key_prefix = 'anon' and k.country = ${country} and u.day between ${r.from} and ${r.to}
        group by u.day
        union all
        select to_char(day, 'YYYY-MM-DD'), sum(count)::int, sum(rejected)::int
        from api_usage_geo where country = ${country} and day between ${r.from} and ${r.to}
        group by day`).catch(() => [])
    : await rows<{ d: string; s: number; j: number }>(sql`
        select to_char(day, 'YYYY-MM-DD') as d, sum(count)::int as s, sum(rejected)::int as j
        from api_usage where day between ${r.from} and ${r.to} group by day
        union all
        select to_char(day, 'YYYY-MM-DD'), 0, sum(rejected)::int
        from anon_net_usage where day between ${r.from} and ${r.to} group by day`);
  return fill(r, parts, newUserDays);
}

function fill(r: Range, parts: { d: string; s: number; j: number }[], newUserDays: string[]): Point[] {
  const map = new Map<string, Point>();
  for (let d = r.from; d <= r.to; d = addDaysUtc(d, 1)) {
    const b = bucketStart(d, r.bucket);
    if (!map.has(b)) map.set(b, { day: b, served: 0, rejected: 0, newUsers: 0 });
  }
  for (const p of parts) {
    const pt = map.get(bucketStart(p.d, r.bucket));
    if (pt) {
      pt.served += Number(p.s);
      pt.rejected += Number(p.j);
    }
  }
  for (const d of newUserDays) {
    const pt = map.get(bucketStart(d, r.bucket));
    if (pt && d >= r.from && d <= r.to) pt.newUsers += 1;
  }
  return [...map.values()];
}

export type CountryRow = {
  country: string;
  served: number;
  rejected: number;
  anonServed: number;
  keyServed: number;
  ips: number;
  users: number;
};

export async function countries(r: Range): Promise<CountryRow[]> {
  const [anon, keyed] = await Promise.all([
    rows<{ c: string; s: number; j: number; n: number }>(sql`
      select coalesce(k.country, 'XX') as c, sum(u.count)::int as s, sum(u.rejected)::int as j,
             (count(distinct k.id) filter (where u.count > 0))::int as n
      from api_usage u join api_keys k on k.id = u.api_key_id
      where k.key_prefix = 'anon' and u.day between ${r.from} and ${r.to}
      group by 1`),
    rows<{ c: string; s: number; j: number; n: number }>(sql`
      select g.country as c, sum(g.count)::int as s, sum(g.rejected)::int as j,
             count(distinct lower(k.owner_email))::int as n
      from api_usage_geo g join api_keys k on k.id = g.api_key_id
      where k.key_prefix <> 'anon' and g.day between ${r.from} and ${r.to}
      group by 1`).catch(() => []),
  ]);
  const map = new Map<string, CountryRow>();
  const get = (c: string) => {
    let row = map.get(c);
    if (!row) map.set(c, (row = { country: c, served: 0, rejected: 0, anonServed: 0, keyServed: 0, ips: 0, users: 0 }));
    return row;
  };
  for (const a of anon) {
    const row = get(a.c);
    row.served += Number(a.s);
    row.rejected += Number(a.j);
    row.anonServed += Number(a.s);
    row.ips += Number(a.n);
  }
  for (const k of keyed) {
    const row = get(k.c);
    row.served += Number(k.s);
    row.rejected += Number(k.j);
    row.keyServed += Number(k.s);
    row.users += Number(k.n);
  }
  return [...map.values()]
    .filter((c) => c.served + c.rejected > 0)
    .sort((a, b) => b.served - a.served || b.rejected - a.rejected);
}

export type UserUsage = { served: number; rejected: number; lastDay: string | null };

/** Keyed usage per owner e-mail (lower-case) in the range. */
export async function usageByUser(r: Range): Promise<Map<string, UserUsage>> {
  const list = await rows<{ e: string; s: number; j: number; l: string | null }>(sql`
    select lower(k.owner_email) as e, sum(u.count)::int as s, sum(u.rejected)::int as j,
           to_char(max(u.day) filter (where u.count > 0), 'YYYY-MM-DD') as l
    from api_usage u join api_keys k on k.id = u.api_key_id
    where k.key_prefix <> 'anon' and u.day between ${r.from} and ${r.to}
    group by 1`);
  return new Map(list.map((x) => [x.e, { served: Number(x.s), rejected: Number(x.j), lastDay: x.l }]));
}

/** Owner e-mails with keyed calls from a country in the range. */
export async function usersInCountry(r: Range, country: string): Promise<Set<string>> {
  const list = await rows<{ e: string }>(sql`
    select distinct lower(k.owner_email) as e
    from api_usage_geo g join api_keys k on k.id = g.api_key_id
    where g.country = ${country} and g.day between ${r.from} and ${r.to}`).catch(() => []);
  return new Set(list.map((x) => x.e));
}

/** Main country per owner e-mail (most calls, all time). */
export async function mainCountryByUser(): Promise<Map<string, string>> {
  const list = await rows<{ e: string; c: string }>(sql`
    select distinct on (e) e, c from (
      select lower(k.owner_email) as e, g.country as c, sum(g.count + g.rejected) as n
      from api_usage_geo g join api_keys k on k.id = g.api_key_id
      group by 1, 2
    ) t order by e, n desc`).catch(() => []);
  return new Map(list.map((x) => [x.e, x.c]));
}

// ---- One user ---------------------------------------------------------------

export async function userSeries(r: Range, email: string): Promise<Point[]> {
  const parts = await rows<{ d: string; s: number; j: number }>(sql`
    select to_char(u.day, 'YYYY-MM-DD') as d, sum(u.count)::int as s, sum(u.rejected)::int as j
    from api_usage u join api_keys k on k.id = u.api_key_id
    where lower(k.owner_email) = ${email} and k.key_prefix <> 'anon' and u.day between ${r.from} and ${r.to}
    group by u.day`);
  return fill(r, parts, []);
}

export type UserCountry = { country: string; served: number; rejected: number; first: string; last: string };

export async function userCountries(r: Range, email: string): Promise<UserCountry[]> {
  const list = await rows<{ c: string; s: number; j: number; f: string; l: string }>(sql`
    select g.country as c, sum(g.count)::int as s, sum(g.rejected)::int as j,
           to_char(min(g.day), 'YYYY-MM-DD') as f, to_char(max(g.day), 'YYYY-MM-DD') as l
    from api_usage_geo g join api_keys k on k.id = g.api_key_id
    where lower(k.owner_email) = ${email} and g.day between ${r.from} and ${r.to}
    group by 1 order by 2 desc`).catch(() => []);
  return list.map((x) => ({ country: x.c, served: Number(x.s), rejected: Number(x.j), first: x.f, last: x.l }));
}

export type UserKeyDetail = {
  id: number;
  keyPrefix: string;
  plan: string;
  status: string;
  active: boolean;
  pending: boolean;
  dailyLimit: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  claimedAt: string | null;
  welcomeSentAt: string | null;
  createdAt: string;
  served: number;
  rejected: number;
  lastDay: string | null;
  usedToday: number;
};

export async function userKeys(r: Range, email: string): Promise<UserKeyDetail[]> {
  const today = utcToday();
  const list = await rows<{
    id: number;
    key_prefix: string;
    plan: string;
    status: string;
    active: boolean;
    pending: boolean;
    daily_limit: number;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    claimed_at: string | null;
    welcome_sent_at: string | null;
    created_at: string;
    s: number;
    j: number;
    l: string | null;
    t: number;
  }>(sql`
    select k.id, k.key_prefix, k.plan, k.status, k.active, (k.key_hash is null) as pending, k.daily_limit,
           k.stripe_customer_id, k.stripe_subscription_id, k.claimed_at, k.welcome_sent_at, k.created_at,
           coalesce((sum(u.count) filter (where u.day between ${r.from} and ${r.to})), 0)::int as s,
           coalesce(sum(u.rejected) filter (where u.day between ${r.from} and ${r.to}), 0)::int as j,
           to_char(max(u.day) filter (where u.count > 0), 'YYYY-MM-DD') as l,
           coalesce(sum(u.count) filter (where u.day = ${today}), 0)::int as t
    from api_keys k left join api_usage u on u.api_key_id = k.id
    where lower(k.owner_email) = ${email} and k.key_prefix <> 'anon'
    group by k.id order by k.created_at desc`);
  return list.map((k) => ({
    id: k.id,
    keyPrefix: k.key_prefix,
    plan: k.plan,
    status: k.status,
    active: k.active,
    pending: k.pending,
    dailyLimit: k.daily_limit,
    stripeCustomerId: k.stripe_customer_id,
    stripeSubscriptionId: k.stripe_subscription_id,
    claimedAt: k.claimed_at,
    welcomeSentAt: k.welcome_sent_at,
    createdAt: k.created_at,
    served: Number(k.s),
    rejected: Number(k.j),
    lastDay: k.l,
    usedToday: Number(k.t),
  }));
}

export type UserAccount = {
  email: string;
  hasPassword: boolean;
  passwordChangedAt: string | null;
  googleEmail: string | null;
  googleLinkedAt: string | null;
  createdAt: string;
};

export async function userAccount(email: string): Promise<UserAccount | null> {
  const [a] = await rows<{
    email: string;
    has_password: boolean;
    password_changed_at: string | null;
    google_email: string | null;
    google_linked: boolean;
    google_linked_at: string | null;
    created_at: string;
  }>(sql`
    select email, (password_hash is not null) as has_password, password_changed_at,
           google_email, (google_sub is not null) as google_linked, google_linked_at, created_at
    from accounts where lower(email) = ${email} limit 1`);
  if (!a) return null;
  return {
    email: a.email,
    hasPassword: a.has_password,
    passwordChangedAt: a.password_changed_at,
    googleEmail: a.google_linked ? (a.google_email ?? "(okänd adress)") : null,
    googleLinkedAt: a.google_linked_at,
    createdAt: a.created_at,
  };
}

// ---- Presentation helpers ----------------------------------------------------

const regionNames = new Intl.DisplayNames(["sv"], { type: "region" });

export function countryName(cc: string): string {
  if (cc === "XX" || !/^[A-Z]{2}$/.test(cc)) return "Okänt";
  try {
    return regionNames.of(cc) ?? cc;
  } catch {
    return cc;
  }
}

export function flag(cc: string): string {
  if (!/^[A-Z]{2}$/.test(cc) || cc === "XX") return "🌐";
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
