export const SITE_NAME = "ReceptAPI";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://receptapi.se").replace(/\/$/, "");
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hej@receptapi.se";
/**
 * Who provides the service (named in /villkor and /integritet as the contracting
 * party and data controller). Set NEXT_PUBLIC_LEGAL_NAME and NEXT_PUBLIC_ORG_NR
 * in Vercel to the company's registered name and organisationsnummer.
 */
export const LEGAL_NAME = process.env.NEXT_PUBLIC_LEGAL_NAME ?? "Oskar Östlind";
export const ORG_NR = process.env.NEXT_PUBLIC_ORG_NR ?? "";
/** Date the current /villkor and /integritet took effect. */
export const TERMS_UPDATED = "2026-12-11";
export const TERMS_UPDATED_LABEL = "11 december 2026";
export const ATTRIBUTION = "Data från ReceptAPI – receptapi.se";
export const SITE_DESCRIPTION =
  "Svenska recept som strukturerad JSON: normaliserade ingredienser, EU:s 14 allergener, steg med timers och portionsskalning. Testa API:t gratis utan nyckel.";

export const PAGE_SIZE = 48;

export const ANON_DAILY_LIMIT = 50;

/**
 * Anonymous calls per day shared by a whole network (IPv4 /24, IPv6 /48).
 * Stops scrapers that rotate IPs inside one network; a normal office NAT
 * rarely gets close. Anyone who needs more takes a free key.
 */
export const ANON_NET_DAILY_LIMIT = 200;

/**
 * Countries (x-vercel-ip-country) allowed to call the API without a key.
 * Everyone else gets 403 and a link to a free key, which works everywhere.
 * The website itself is never geo-blocked (search engines, AI crawlers).
 */
export const ANON_COUNTRIES = ["SE", "NO", "DK", "FI", "IS"] as const;
export const ANON_COUNTRIES_LABEL = "Norden (SE, NO, DK, FI, IS)";

/**
 * Demo mode: anonymous calls from outside ANON_COUNTRIES get 200 responses
 * limited to this fixed sample instead of 403, so API directories, uptime
 * monitors and developers trying the API see a working API, while scrapers get
 * nothing beyond a dozen recipes. Keep the docs example (kladdkaka-i-mikro) in.
 */
export const DEMO_SLUGS = [
  "kladdkaka-i-mikro",
  "kottbullar-fyllda-med-ost",
  "kanelbullar-med-rosa-parlsocker",
  "laxsoppa-med-savojkal",
  "asiatisk-kycklinggryta-med-ris",
  "vegetarisk-lasagne-med-basilikaricotta",
  "ugnsbakad-lax-med-fankal",
  "raggmunk-med-appelkompott-och-lingon",
  "pyttipanna",
  "aggsallad",
  "smoothie-med-apple-och-spenat",
  "grot-med-apple-och-kanel",
] as const;
/** Anonymous demo calls per day and IP (the network limit applies too). */
export const DEMO_DAILY_LIMIT = 20;

/** Days rows stay in api_call_log (purged by POST /api/admin/maintenance). */
export const CALL_LOG_RETENTION_DAYS = 90;

/**
 * Harvest detection (lib/harvest.ts). Example values, not the ones used in production. A key is flagged "Misstänkt avtappning"
 * when any rule matches:
 * - it has fetched at least HARVEST_COVERAGE_TOTAL of the published recipes in full,
 * - it fetched at least HARVEST_UNIQUE_30D distinct recipes in 30 days while
 *   re-fetching almost none (detail hits / unique < HARVEST_REPEAT_RATIO_MAX),
 * - its unfiltered list paging in 30 days covers a contiguous offset range of at
 *   least HARVEST_SWEEP_COVERAGE of the bank.
 */
export const HARVEST_COVERAGE_TOTAL = 0.5;
export const HARVEST_UNIQUE_30D = 5000;
export const HARVEST_REPEAT_RATIO_MAX = 1.5;
export const HARVEST_SWEEP_COVERAGE = 0.5;

export const PLAN_LIMITS = {
  free: 100,
  indie: 10_000,
  pro: 100_000,
  business: 1_000_000,
} as const;

export const CATEGORY_LABELS: Record<string, string> = {
  huvudratt: "Huvudrätt",
  forratt: "Förrätt",
  efterratt: "Efterrätt",
  bakning: "Bakning",
  sallad: "Sallad",
  soppa: "Soppa",
  tillbehor: "Tillbehör",
  dryck: "Dryck",
  frukost: "Frukost",
  mellanmal: "Mellanmål",
  ovrigt: "Övrigt",
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  latt: "Lätt",
  medel: "Medel",
  svar: "Svår",
};

export const INGREDIENT_CATEGORY_LABELS: Record<string, string> = {
  frukt_gront: "Frukt & grönt",
  kott_chark: "Kött & chark",
  fisk: "Fisk & skaldjur",
  mejeri: "Mejeri",
  skafferi: "Skafferi",
  frys: "Frys",
  brod: "Bröd",
  dryck: "Dryck",
  ovrigt: "Övrigt",
};

export const ALLERGEN_LABELS: Record<string, string> = {
  gluten: "Gluten",
  kraftdjur: "Kräftdjur",
  agg: "Ägg",
  fisk: "Fisk",
  jordnotter: "Jordnötter",
  soja: "Soja",
  mjolk: "Mjölk",
  notter: "Nötter",
  selleri: "Selleri",
  senap: "Senap",
  sesam: "Sesam",
  svaveldioxid: "Svaveldioxid/sulfit",
  lupin: "Lupin",
  blotdjur: "Blötdjur",
};

export function labelFor(map: Record<string, string>, key: string | null | undefined): string {
  if (!key) return "";
  return map[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, " ");
}

export function formatMinutes(min: number | null | undefined): string {
  if (!min) return "–";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** ISO 8601 duration for schema.org (PT45M). */
export function isoDuration(min: number | null | undefined): string | undefined {
  if (!min) return undefined;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `PT${h ? `${h}H` : ""}${m ? `${m}M` : ""}` || undefined;
}

/**
 * Per-page SEO metadata: self-referencing canonical, hreflang (sv + x-default)
 * and og:url. Next replaces (not merges) a page's `openGraph` object, so the
 * shared OG fields are repeated here instead of living in the root layout.
 */
export function pageSeo(path: string, og: { type?: "website" | "article"; title?: string; description?: string; images?: { url: string }[] } = {}) {
  const canonical = `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  return {
    alternates: { canonical, languages: { sv: canonical, "x-default": canonical } },
    openGraph: {
      type: og.type ?? "website",
      siteName: SITE_NAME,
      locale: "sv_SE",
      url: canonical,
      ...(og.title ? { title: og.title } : {}),
      ...(og.description ? { description: og.description } : {}),
      ...(og.images ? { images: og.images } : {}),
    },
  } as const;
}
