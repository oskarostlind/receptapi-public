// stats-contract.ts — Mission Control stats-kontrakt v1. Inga personuppgifter: bara aggregerade tal.
// Kopia av marketing-portalens src/lib/mission/stats-contract.ts (ARCHITECTURE.md §1).
// En ändring = bump av `version` och uppdatering i alla kopior.
export const STATS_VERSION = 1 as const;

export const STATS_TZ = "Europe/Stockholm" as const;

/** "YYYY-MM-DD" i Europe/Stockholm. */
export type Day = string;

export type SeriesPoint = { day: Day; value: number };

export type Unit = "count" | "minor" | "pct";

export type Series = {
  /** Stabil nyckel, snake_case, t.ex. "users_new", "quotes", "revenue_gross". */
  key: string;
  label: string; // svensk visningstext
  unit?: Unit; // default "count". "minor" = minsta valutaenhet (öre) för intäkter.
  /** Exakt 31 punkter: de senaste 30 hela Stockholm-dagarna + dagens (partiella) dag, stigande, noll-fyllda. */
  points: SeriesPoint[];
};

export type Kpi = {
  key: string; // t.ex. "premium_users", "cards_claimed", "quotes_new_status", "mrr"
  label: string; // "Premium-användare"
  value: number; // alltid ett tal; valuta i minor units (öre)
  unit?: Unit;
  hint?: string; // kort förklaring, visas som title/underrad
};

export type UsersBlock = {
  /** Vad "användare" betyder i det här projektet: "Användare", "Prenumeranter", "API-konton", "Konton". */
  noun: string;
  total: number;
  new1d: number; // registrerade idag (Stockholm-dag, partiell)
  new7d: number; // rullande: createdAt >= now − 7×24 h (samma som adminpanelerna)
  new30d: number; // rullande: createdAt >= now − 30×24 h
  active7d: number | null; // null = mäts inte
  active30d: number | null;
};

export type RevenueSource = "stripe" | "admob" | "appstore";

export type RevenueBlock = {
  currency: "SEK"; // allt konverteras till SEK
  gross31d: number; // minor units (öre), summa av series.points (gross)
  net31d: number | null; // efter avgifter/återbetalningar
  mrr: number | null; // minor units, från aktiva prenumerationer (Stripe); null om inga prenumerationsprodukter
  activeSubscriptions: number | null;
  bySource: { source: RevenueSource; gross31d: number; net31d: number | null; lagDays: number; hint?: string }[];
  /** Per-dag-serier, nycklar: "revenue_gross", "revenue_net", och per källa "revenue_stripe" | "revenue_admob" | "revenue_appstore". unit "minor". */
  series: Series[];
};

export type StatsResponse = {
  version: typeof STATS_VERSION;
  /** Vercel-projektnamnet, t.ex. "nextwatch". För SiteCMS: "sitecms". */
  project: string;
  generatedAt: string; // ISO-8601
  tz: typeof STATS_TZ;
  users: UsersBlock | null; // null när projektet saknar användarbegrepp
  kpis: Kpi[]; // 2–6 projektspecifika tal
  series: Series[]; // alltid: "users_new" när users != null; plus projektspecifika
  revenue: RevenueBlock | null; // null när projektet saknar intäktskällor
  /** Valfritt: tal per "under-projekt" som portalen mappar till ANDRA Vercel-projekt. */
  sites?: Record<string, { users: null; kpis: Kpi[]; series: Series[] }>;
  /** Ickefatala fel per källa (t.ex. "stripe: timeout"). Bara fasta texter/felkoder. */
  warnings?: string[];
};

/* ------------------------------------------------------------------ */
/* Stockholm-dagar                                                     */
/* ------------------------------------------------------------------ */

export const SERIES_DAYS = 31;

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: STATS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "YYYY-MM-DD" för tidpunkten `d` i Europe/Stockholm. */
export const stockholmDay = (d: Date): Day => dayFormat.format(d);

/** Kalenderaritmetik på en "YYYY-MM-DD"-sträng (tidszonsoberoende). */
export function addDays(day: Day, delta: number): Day {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

/** De 31 dagarna idag − 30 … idag (Stockholm), stigande. */
export function seriesDays(now = new Date()): Day[] {
  const today = stockholmDay(now);
  return Array.from({ length: SERIES_DAYS }, (_, i) => addDays(today, i - (SERIES_DAYS - 1)));
}

/** 31 dagar: idag − 30 … idag (Stockholm), noll-fyllda. */
export function emptySeries(now = new Date()): SeriesPoint[] {
  return seriesDays(now).map((day) => ({ day, value: 0 }));
}

const offsetFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: STATS_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Stockholms avvikelse från UTC (ms) vid tidpunkten `at` (+1 h vintertid, +2 h sommartid). */
function stockholmOffsetMs(at: Date): number {
  const parts = offsetFormat.formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** Start av Stockholm-dag som UTC-Date (för WHERE created_at >= …). */
export function startOfStockholmDay(day: Day): Date {
  const [y, m, d] = day.split("-").map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  const first = midnightUtc - stockholmOffsetMs(new Date(midnightUtc));
  const second = midnightUtc - stockholmOffsetMs(new Date(first));
  return new Date(second);
}

/**
 * Bygger en 31-punktsserie ur glesa rader { day, n } (t.ex. GROUP BY day i SQL).
 * Dagar utanför fönstret ignoreras; saknade dagar blir 0.
 */
export function fillSeries(
  rows: Iterable<{ day: string | null; n: number | string | null }>,
  now = new Date(),
): SeriesPoint[] {
  const points = emptySeries(now);
  const index = new Map(points.map((p, i) => [p.day, i]));
  for (const r of rows) {
    if (!r.day) continue;
    const i = index.get(r.day);
    if (i === undefined) continue;
    points[i].value += Number(r.n ?? 0);
  }
  return points;
}

export const sumPoints = (points: SeriesPoint[]): number => points.reduce((s, p) => s + p.value, 0);
