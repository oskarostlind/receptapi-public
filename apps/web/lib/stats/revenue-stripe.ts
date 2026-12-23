/**
 * Stripe-intäkter för Mission Control (ARCHITECTURE.md §3.4).
 *
 * Läser bara balance transactions (amount/net/type/created/currency) och
 * prenumerationspriser — inga kunduppgifter. Resultatet cachas i processen
 * 1 h; vid fel används cache upp till 24 h gammal. Ett fel här fäller aldrig
 * hela /api/stats-svaret: källan utelämnas och en warning läggs till.
 */
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import {
  addDays,
  fillSeries,
  startOfStockholmDay,
  stockholmDay,
  sumPoints,
  type Day,
  type RevenueBlock,
  type Series,
} from "./contract";

/* ------------------------------------------------------------------ */
/* Rena hjälpare (testade i stats.test.ts)                             */
/* ------------------------------------------------------------------ */

export type BalanceTxLite = { amount: number; net: number; type: string; created: number; currency: string };

const INCOME_TYPES = new Set(["charge", "payment"]);
const NEGATIVE_TYPES = new Set(["refund", "payment_refund", "payment_failure_refund", "adjustment", "dispute"]);

export type DayTotals = Record<Day, { gross: number; net: number }>;

/**
 * Summerar balance transactions per Stockholm-dag (öre).
 * charge/payment → gross += amount, net += net; refund/dispute/adjustment → samma (negativa belopp);
 * övriga typer (payout, transfer, stripe_fee, …) ignoreras. Annan valuta än SEK räknas inte med.
 */
export function aggregateBalanceTransactions(txs: Iterable<BalanceTxLite>): {
  byDay: DayTotals;
  otherCurrencies: string[];
} {
  const byDay: DayTotals = {};
  const other = new Set<string>();
  for (const bt of txs) {
    if (!INCOME_TYPES.has(bt.type) && !NEGATIVE_TYPES.has(bt.type)) continue;
    if (bt.currency.toLowerCase() !== "sek") {
      other.add(bt.currency.toLowerCase());
      continue;
    }
    const day = stockholmDay(new Date(bt.created * 1000));
    const t = (byDay[day] ??= { gross: 0, net: 0 });
    t.gross += bt.amount;
    t.net += bt.net;
  }
  return { byDay, otherCurrencies: [...other].sort() };
}

export type SubscriptionItemLite = {
  unitAmount: number | null;
  quantity: number | null;
  currency: string;
  interval: "day" | "week" | "month" | "year" | null;
  intervalCount: number | null;
};

/** Ett prenumerationsobjekts månadsvärde i öre (exkl. moms – Stripe-priser är exkl. moms). */
export function monthlyAmount(item: SubscriptionItemLite): number {
  if (!item.interval || item.unitAmount == null) return 0;
  const perPeriod = item.unitAmount * (item.quantity ?? 1);
  const count = Math.max(1, item.intervalCount ?? 1);
  const perMonth: Record<NonNullable<SubscriptionItemLite["interval"]>, number> = {
    day: 365 / 12,
    week: 52 / 12,
    month: 1,
    year: 1 / 12,
  };
  return (perPeriod * perMonth[item.interval]) / count;
}

/** MRR (öre, avrundat) över aktiva prenumerationer; trialing räknas som aktiv men med 0 kr. */
export function computeMrr(subs: { status: string; items: SubscriptionItemLite[] }[]): {
  mrr: number;
  active: number;
  otherCurrencies: string[];
} {
  let mrr = 0;
  let active = 0;
  const other = new Set<string>();
  for (const s of subs) {
    if (s.status !== "active" && s.status !== "trialing") continue;
    active += 1;
    if (s.status === "trialing") continue;
    for (const it of s.items) {
      if (it.currency.toLowerCase() !== "sek") {
        other.add(it.currency.toLowerCase());
        continue;
      }
      mrr += monthlyAmount(it);
    }
  }
  return { mrr: Math.round(mrr), active, otherCurrencies: [...other].sort() };
}

const STRIPE_HINT = "inkl. moms (MRR exkl. moms)";

/** Bygger revenue-blocket ur dagssummor (+ MRR). Ren funktion. */
export function buildRevenueBlock(
  data: { byDay: DayTotals; mrr: number | null; activeSubscriptions: number | null } | null,
  now = new Date(),
): RevenueBlock {
  const entries = data ? Object.entries(data.byDay) : [];
  const gross = fillSeries(
    entries.map(([day, t]) => ({ day, n: t.gross })),
    now,
  );
  const net = fillSeries(
    entries.map(([day, t]) => ({ day, n: t.net })),
    now,
  );
  const gross31d = sumPoints(gross);
  const net31d = sumPoints(net);
  const series: Series[] = [
    { key: "revenue_gross", label: "Intäkter (brutto)", unit: "minor", points: gross },
    { key: "revenue_net", label: "Intäkter (netto)", unit: "minor", points: net },
  ];
  if (data) {
    series.push({ key: "revenue_stripe", label: "Stripe", unit: "minor", points: gross.map((p) => ({ ...p })) });
  }
  return {
    currency: "SEK",
    gross31d,
    net31d: data ? net31d : null,
    mrr: data ? data.mrr : null,
    activeSubscriptions: data ? data.activeSubscriptions : null,
    bySource: data ? [{ source: "stripe", gross31d, net31d, lagDays: 0, hint: STRIPE_HINT }] : [],
    series,
  };
}

/* ------------------------------------------------------------------ */
/* Hämtning + cache                                                    */
/* ------------------------------------------------------------------ */

type StripeData = { byDay: DayTotals; mrr: number; activeSubscriptions: number; warnings: string[] };
type CacheEntry = { data: StripeData; fetchedAt: number };
type CacheState = { entry: CacheEntry | null; inflight: Promise<CacheEntry> | null };

const TTL_MS = 60 * 60 * 1000;
const STALE_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 4000;
const MAX_PAGES = 10;
const PAGE_SIZE = 100;

const g = globalThis as typeof globalThis & { __receptapiStatsStripe?: CacheState };
const cache: CacheState = (g.__receptapiStatsStripe ??= { entry: null, inflight: null });

const REQ_OPTS: Stripe.RequestOptions = { timeout: TIMEOUT_MS, maxNetworkRetries: 0 };

async function fetchStripeData(stripe: Stripe, now: Date): Promise<StripeData> {
  const warnings: string[] = [];
  const since = Math.floor(startOfStockholmDay(addDays(stockholmDay(now), -30)).getTime() / 1000);

  const loadTxs = async () => {
    const txs: BalanceTxLite[] = [];
    let truncated = false;
    for await (const bt of stripe.balanceTransactions.list({ created: { gte: since }, limit: PAGE_SIZE }, REQ_OPTS)) {
      if (txs.length >= MAX_PAGES * PAGE_SIZE) {
        truncated = true;
        break;
      }
      txs.push({ amount: bt.amount, net: bt.net, type: bt.type, created: bt.created, currency: bt.currency });
    }
    if (truncated) warnings.push("stripe: fler än 1000 transaktioner, serien är avkortad");
    return txs;
  };

  const loadSubs = async (status: "active" | "trialing") => {
    const out: { status: string; items: SubscriptionItemLite[] }[] = [];
    for await (const s of stripe.subscriptions.list({ status, limit: PAGE_SIZE }, REQ_OPTS)) {
      out.push({
        status: s.status,
        items: s.items.data.map((it) => ({
          unitAmount: it.price.unit_amount,
          quantity: it.quantity ?? 1,
          currency: it.price.currency,
          interval: it.price.recurring?.interval ?? null,
          intervalCount: it.price.recurring?.interval_count ?? null,
        })),
      });
      if (out.length >= MAX_PAGES * PAGE_SIZE) break;
    }
    return out;
  };

  const [txs, active, trialing] = await Promise.all([loadTxs(), loadSubs("active"), loadSubs("trialing")]);
  const agg = aggregateBalanceTransactions(txs);
  const mrr = computeMrr([...active, ...trialing]);
  for (const c of new Set([...agg.otherCurrencies, ...mrr.otherCurrencies])) {
    warnings.push(`stripe: valuta ${c} ej medräknad`);
  }
  return { byDay: agg.byDay, mrr: mrr.mrr, activeSubscriptions: mrr.active, warnings };
}

/** Felkod utan data: Stripe-feltyp/kod, "timeout" eller "fel". */
function errorCode(e: unknown): string {
  if (e instanceof Error && e.message === "timeout") return "timeout";
  const o = e as { code?: unknown; type?: unknown } | null;
  const raw = (typeof o?.code === "string" && o.code) || (typeof o?.type === "string" && o.type) || "fel";
  return raw.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40) || "fel";
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Stripe-delen av revenue-blocket. Returnerar alltid ett block (tomt utan Stripe)
 * plus eventuella warnings.
 */
export async function getStripeRevenue(now = new Date()): Promise<{ revenue: RevenueBlock; warnings: string[] }> {
  const stripe = getStripe();
  if (!stripe) return { revenue: buildRevenueBlock(null, now), warnings: ["stripe: ej konfigurerat"] };

  const fresh = cache.entry && Date.now() - cache.entry.fetchedAt < TTL_MS ? cache.entry : null;
  if (fresh) return { revenue: buildRevenueBlock(fresh.data, now), warnings: [...fresh.data.warnings] };

  if (!cache.inflight) {
    cache.inflight = fetchStripeData(stripe, now)
      .then((data) => {
        const entry = { data, fetchedAt: Date.now() };
        cache.entry = entry;
        return entry;
      })
      .finally(() => {
        cache.inflight = null;
      });
    // Undvik unhandled rejection om ingen väntar på svaret (timeout nedan).
    cache.inflight.catch(() => {});
  }

  try {
    const entry = await withTimeout(cache.inflight, TIMEOUT_MS);
    return { revenue: buildRevenueBlock(entry.data, now), warnings: [...entry.data.warnings] };
  } catch (e) {
    const code = errorCode(e);
    const stale = cache.entry && Date.now() - cache.entry.fetchedAt < STALE_MS ? cache.entry : null;
    if (stale) {
      return {
        revenue: buildRevenueBlock(stale.data, now),
        warnings: [...stale.data.warnings, `stripe: ${code}, visar cachade värden`],
      };
    }
    return { revenue: buildRevenueBlock(null, now), warnings: [`stripe: ${code}`] };
  }
}
