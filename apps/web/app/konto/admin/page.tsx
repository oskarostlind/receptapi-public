/**
 * /konto/admin — owner dashboard: users, keys, usage, countries, revenue and anonymous traffic.
 *
 * Access: signed in on /konto with an address in ADMIN_EMAILS (lib/admin.ts).
 * Everyone else gets a plain 404, so the page's existence isn't revealed.
 *
 * URL: ?p=7|30|90|365|allt  or  ?from=YYYY-MM-DD&to=YYYY-MM-DD, plus ?land=SE.
 * A user row opens /konto/admin/anvandare/<email> with the same period.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasDatabase } from "@receptapi/db";
import { AdminFilters } from "@/components/admin/filters";
import { UsageChart } from "@/components/admin/usage-chart";
import { UsersTable, type UserRow } from "@/components/admin/users-table";
import { isAdminEmail } from "@/lib/admin";
import {
  countries,
  countryName,
  flag,
  GEO_SINCE,
  mainCountryByUser,
  parseRange,
  PRESETS,
  usageByUser,
  usageSeries,
  usersInCountry,
  type CountryRow,
  type Range,
} from "@/lib/admin-insights";
import { listAccounts, listKeys, type AdminKey, type AdminNet } from "@/lib/admin-keys";
import { coverageLabel, uniqueRecipesByUser } from "@/lib/harvest";
import { isSafeWebsite } from "@/lib/projects";
import { HARVEST_COVERAGE_TOTAL } from "@/lib/site";
import { currentEmail } from "@/lib/auth";
import { getStripeRevenue } from "@/lib/stats/revenue-stripe";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TZ = "Europe/Stockholm";
const PLAN_NAMES: Record<string, string> = { free: "Free", indie: "Indie", pro: "Pro", business: "Business" };
const PLAN_ORDER: Record<string, number> = { business: 0, pro: 1, indie: 2, free: 3 };

const nf = (n: number) => n.toLocaleString("sv-SE");
const kr = (minor: number) => `${Math.round(minor / 100).toLocaleString("sv-SE")} kr`;
const date = (d: Date | string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("sv-SE", { timeZone: TZ }) : "–";

type User = {
  email: string;
  keys: AdminKey[];
  hasPassword: boolean;
  hasGoogle: boolean;
  createdAt: Date;
  topPlan: string;
  paying: boolean;
  usedToday: number;
  flags: string[];
  harvestReasons: string[];
  project: { name: string; website: string | null; description: string } | null;
};

function buildUsers(
  keys: AdminKey[],
  accounts: Awaited<ReturnType<typeof listAccounts>>,
  harvest: { uniqueByUser: Map<string, number>; published: number },
): User[] {
  const byEmail = new Map<string, User>();
  const get = (email: string, createdAt: Date) => {
    const k = email.toLowerCase();
    let u = byEmail.get(k);
    if (!u) {
      u = { email: k, keys: [], hasPassword: false, hasGoogle: false, createdAt, topPlan: "free", paying: false, usedToday: 0, flags: [], harvestReasons: [], project: null };
      byEmail.set(k, u);
    }
    if (createdAt < u.createdAt) u.createdAt = createdAt;
    return u;
  };
  for (const k of keys) {
    const u = get(k.owner_email, new Date(k.created_at));
    u.keys.push(k);
    if (!u.project && (k.project_name || k.project_website || k.project_description)) {
      u.project = { name: k.project_name ?? "(namn saknas)", website: isSafeWebsite(k.project_website) ? k.project_website : null, description: k.project_description ?? "" };
    }
    u.usedToday += k.used_today;
    if ((PLAN_ORDER[k.plan] ?? 9) < (PLAN_ORDER[u.topPlan] ?? 9)) u.topPlan = k.plan;
    if (k.plan !== "free" && k.status === "active") u.paying = true;
  }
  for (const a of accounts) {
    const u = get(a.email, new Date(a.createdAt));
    u.hasPassword = Boolean(a.hasPassword);
    u.hasGoogle = Boolean(a.hasGoogle);
  }
  for (const u of byEmail.values()) {
    if (u.keys.some((k) => k.over_limit_today)) u.flags.push("Över gränsen i dag");
    if (u.keys.some((k) => k.status === "past_due")) u.flags.push("Betalning saknas");
    if (u.keys.some((k) => k.pending)) u.flags.push("Nyckel ej hämtad");
    if (u.keys.length === 0) u.flags.push("Konto utan nyckel");
    for (const k of u.keys) {
      if (k.harvest_suspect && k.harvest_reason) u.harvestReasons.push(u.keys.length > 1 ? `${k.key_prefix}…: ${k.harvest_reason}` : k.harvest_reason);
    }
    // Across all of the owner's keys (rotating keys must not split the count).
    const unique = harvest.uniqueByUser.get(u.email) ?? 0;
    if (u.harvestReasons.length === 0 && harvest.published > 0 && unique / harvest.published >= HARVEST_COVERAGE_TOTAL) {
      u.harvestReasons.push(`Alla nycklar tillsammans har hämtat ${coverageLabel({ unique_recipes_total: unique, coverage_total: unique / harvest.published })} av banken`);
    }
    if (u.harvestReasons.length) u.flags.push("Misstänkt avtappning");
    if (u.keys.length > 0 && !u.project && u.keys.some((k) => k.project_missing === true)) u.flags.push("Projekt saknas");
  }
  return [...byEmail.values()].sort(
    (a, b) => Number(b.paying) - Number(a.paying) || b.createdAt.getTime() - a.createdAt.getTime(),
  );
}

function rangeLabel(r: Range): string {
  const p = PRESETS.find((x) => x.key === r.preset);
  if (p) return p.key === "allt" ? "allt" : p.label;
  return r.from === r.to ? r.from : `${r.from} – ${r.to}`;
}

type SP = { p?: string; from?: string; to?: string; land?: string };

export default async function AdminPage({ searchParams }: { searchParams: Promise<SP> }) {
  const email = await currentEmail();
  if (!isAdminEmail(email)) notFound();

  if (!hasDatabase()) {
    return (
      <Shell>
        <p className="mt-6 text-muted">DATABASE_URL saknas.</p>
      </Shell>
    );
  }

  const sp = await searchParams;
  const range = await parseRange(sp);
  const land = sp.land && /^[A-Z]{2}$/.test(sp.land) ? sp.land : null;

  const [keysRes, accounts, revenue, byUser, countryRows, mainCountry, landUsers, uniqueRes] = await Promise.all([
    listKeys({ includeNets: true }),
    listAccounts(),
    getStripeRevenue().catch((e: unknown) => {
      console.error("[admin] stripe", e);
      return null;
    }),
    usageByUser(range),
    countries(range),
    mainCountryByUser(),
    land ? usersInCountry(range, land) : Promise.resolve(null),
    uniqueRecipesByUser(),
  ]);
  const published = keysRes.published_recipes;
  const callLogMigrated = keysRes.call_log_migrated && uniqueRes.migrated;
  const users = buildUsers(keysRes.data, accounts, { uniqueByUser: uniqueRes.byEmail, published });
  const newUserDays = users.filter((u) => u.keys.length > 0).map((u) => u.createdAt.toISOString().slice(0, 10));
  const series = await usageSeries(range, land, newUserDays);
  const nets = keysRes.nets ?? [];
  const label = rangeLabel(range);

  const periodQuery = new URLSearchParams();
  if (range.preset) {
    if (range.preset !== "30") periodQuery.set("p", range.preset);
  } else {
    periodQuery.set("from", range.from);
    periodQuery.set("to", range.to);
  }
  const query = periodQuery.toString() ? `?${periodQuery}` : "";

  const rows: UserRow[] = users
    .filter((u) => !landUsers || landUsers.has(u.email))
    .map((u) => {
      const usage = byUser.get(u.email);
      const cc = mainCountry.get(u.email) ?? null;
      return {
        email: u.email,
        plan: PLAN_NAMES[u.topPlan] ?? u.topPlan,
        paying: u.paying,
        keys: u.keys.map((k) => ({
          id: k.id,
          label: k.pending ? "(ej hämtad)" : `${k.key_prefix}…`,
          detail: `${PLAN_NAMES[k.plan] ?? k.plan} · ${nf(k.used_today)}/${nf(k.daily_limit)}${
            !k.active || k.status !== "active" ? ` · ${k.active ? k.status : "inaktiv"}` : ""
          }`,
        })),
        hasPassword: u.hasPassword,
        google: u.hasGoogle,
        createdAt: date(u.createdAt),
        lastUsed: usage?.lastDay ?? u.keys.map((k) => k.last_used_day).filter(Boolean).sort().pop() ?? null,
        usedToday: u.usedToday,
        served: usage?.served ?? 0,
        rejected: usage?.rejected ?? 0,
        country: cc,
        countryLabel: cc ? `${flag(cc)} ${countryName(cc)}` : null,
        flags: u.flags,
        harvestReasons: u.harvestReasons,
        project: u.project,
        uniqueRecipes: callLogMigrated ? (uniqueRes.byEmail.get(u.email) ?? 0) : null,
        uniqueRecipesLabel: callLogMigrated
          ? coverageLabel({
              unique_recipes_total: uniqueRes.byEmail.get(u.email) ?? 0,
              coverage_total: published ? (uniqueRes.byEmail.get(u.email) ?? 0) / published : 0,
            })
          : null,
      };
    });

  const withKeys = users.filter((u) => u.keys.length > 0);
  const newInRange = newUserDays.filter((d) => d >= range.from && d <= range.to).length;
  const activeInRange = [...byUser.values()].filter((u) => u.served > 0).length;
  const served = series.reduce((s, p) => s + p.served, 0);
  const rejected = series.reduce((s, p) => s + p.rejected, 0);

  return (
    <Shell>
      <p className="mt-2 text-sm text-muted">
        Inloggad som <strong className="text-ink">{email}</strong> · uppdaterad{" "}
        {new Date().toLocaleTimeString("sv-SE", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })} · UTC-dagar
      </p>

      <AdminFilters
        presets={PRESETS}
        preset={range.preset}
        from={range.from}
        to={range.to}
        country={land}
        countries={countryRows.filter((c) => c.country !== "XX").map((c) => ({ code: c.country, label: `${flag(c.country)} ${countryName(c.country)}` }))}
      />
      {land ? (
        <p className="mt-3 text-sm">
          Visar bara <strong>{flag(land)} {countryName(land)}</strong>.{" "}
          <Link href={`/konto/admin${query}`} scroll={false} className="text-accent underline underline-offset-4">
            Alla länder
          </Link>
        </p>
      ) : null}

      <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Tile label="Användare" value={nf(withKeys.length)} sub={`+${nf(newInRange)} under ${label}`} />
        <Tile label="Betalande" value={nf(users.filter((u) => u.paying).length)} />
        <Tile
          label="MRR"
          value={revenue?.revenue?.mrr != null ? kr(revenue.revenue.mrr) : "–"}
          sub={revenue?.revenue ? `Intäkt 31 d: ${kr(revenue.revenue.gross31d)}` : "Stripe ej tillgängligt"}
        />
        <Tile label={`Aktiva, ${label}`} value={nf(activeInRange)} sub="användare med anrop" />
        <Tile label={`Anrop, ${label}`} value={nf(served)} sub={land ? `från ${countryName(land)}` : "levererade, inkl. anonyma"} />
        <Tile label={`Nekade, ${label}`} value={nf(rejected)} sub={land ? "429" : "429 + nätverksspärr"} tone={rejected ? "text-accent" : undefined} />
      </div>

      <div className="mt-6">
        <UsageChart points={series} bucket={range.bucket} title={land ? `Anrop från ${countryName(land)}` : "Anrop"} />
      </div>

      <section className="mt-10">
        <h2 className="font-display text-2xl">Länder ({nf(countryRows.length)})</h2>
        <p className="mt-1 text-sm text-muted">
          Klicka på ett land för att filtrera allt ovan och nedan. Anonyma anrop har land sedan start; anrop med nyckel
          mäts per land från {GEO_SINCE}.
        </p>
        <CountriesTable rows={countryRows} land={land} query={periodQuery} />
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl">
          Användare ({nf(rows.length)}){land ? ` med anrop från ${countryName(land)}` : ""}
        </h2>
        <p className="mt-1 text-sm text-muted">
          En rad per e-postadress. Klicka för detaljer. Kolumnerna går att sortera. Land = flest anrop med nyckel.
          Unika recept = hela recept hämtade med användarens nycklar, och andel av banken
          {callLogMigrated ? "" : " (anropsloggen är ej migrerad – kör migrering 0010)"}.
        </p>
        <UsersTable users={rows} rangeLabel={label} query={query} />
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl">Anonyma nätverk i dag</h2>
        <p className="mt-1 text-sm text-muted">
          Anrop utan nyckel per nätverk (/24 eller /48). Rader <code>geo:XX</code> = demoläge utanför Norden.
        </p>
        <NetsTable nets={nets} />
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-4xl sm:text-5xl">
          <Link href="/konto/admin">Admin</Link>
        </h1>
        <Link href="/konto" className="pt-2 text-sm text-muted hover:text-ink underline underline-offset-4">
          Till mitt konto
        </Link>
      </div>
      {children}
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface p-4">
      <p className="text-xs uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl tabular-nums ${tone ?? ""}`}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-muted">{sub}</p> : null}
    </div>
  );
}

function CountriesTable({ rows, land, query }: { rows: CountryRow[]; land: string | null; query: URLSearchParams }) {
  if (rows.length === 0) return <p className="mt-4 text-muted">Inga anrop under perioden.</p>;
  const total = Math.max(1, rows.reduce((s, r) => s + r.served, 0));
  const max = Math.max(1, ...rows.map((r) => r.served + r.rejected));
  const href = (cc: string) => {
    const q = new URLSearchParams(query);
    if (cc !== land && cc !== "XX") q.set("land", cc);
    const s = q.toString();
    return `/konto/admin${s ? `?${s}` : ""}`;
  };
  return (
    <div className="mt-4 overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted border-b border-line">
          <tr>
            <th className="px-4 py-3 font-medium">Land</th>
            <th className="px-3 py-3 font-medium w-[30%]">Andel</th>
            <th className="px-3 py-3 font-medium text-right">Levererade</th>
            <th className="px-3 py-3 font-medium text-right">Nekade</th>
            <th className="px-3 py-3 font-medium text-right">Med nyckel</th>
            <th className="px-3 py-3 font-medium text-right">Användare</th>
            <th className="px-4 py-3 font-medium text-right">Anonyma IP</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.country} className={`border-b border-line last:border-0 ${r.country === land ? "bg-surface-2" : "hover:bg-surface-2"}`}>
              <td className="px-4 py-2.5 whitespace-nowrap">
                {r.country === "XX" ? (
                  <span className="text-muted">🌐 Okänt</span>
                ) : (
                  <Link href={href(r.country)} scroll={false} className="font-medium hover:underline underline-offset-4">
                    {flag(r.country)} {countryName(r.country)}
                  </Link>
                )}
              </td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 rounded bg-surface-2 overflow-hidden flex">
                    <div className="h-full bg-moss" style={{ width: `${(r.served / max) * 100}%` }} />
                    <div className="h-full bg-accent" style={{ width: `${(r.rejected / max) * 100}%` }} />
                  </div>
                  <span className="w-10 text-right text-xs text-muted tabular-nums">{Math.round((r.served / total) * 100)} %</span>
                </div>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{nf(r.served)}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums ${r.rejected ? "text-accent" : ""}`}>{nf(r.rejected)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{nf(r.keyServed)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{r.users ? nf(r.users) : "–"}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{r.ips ? nf(r.ips) : "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NetsTable({ nets }: { nets: AdminNet[] }) {
  if (nets.length === 0) return <p className="mt-4 text-muted">Inga anonyma anrop i dag.</p>;
  const shown = nets.slice(0, 20);
  return (
    <div className="mt-4 overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted border-b border-line">
          <tr>
            <th className="px-4 py-3 font-medium">Nätverk</th>
            <th className="px-3 py-3 font-medium text-right">Levererade</th>
            <th className="px-3 py-3 font-medium text-right">Nekade</th>
            <th className="px-3 py-3 font-medium text-right">IP totalt</th>
            <th className="px-4 py-3 font-medium">User-agent</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((n) => (
            <tr key={n.net} className="border-b border-line last:border-0 align-top">
              <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{n.net}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{nf(n.served_today)}</td>
              <td className={`px-3 py-2.5 text-right tabular-nums ${n.rejected_today ? "text-accent" : ""}`}>
                {nf(n.rejected_today)}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{nf(n.ips_total)}</td>
              <td className="px-4 py-2.5 text-xs text-muted max-w-[28rem] truncate" title={n.user_agents.join("\n")}>
                {n.user_agents[0] ?? "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {nets.length > shown.length ? (
        <p className="px-4 py-2 text-xs text-muted border-t border-line">
          Visar 20 av {nets.length}. Hela listan: <code>/api/admin/keys?nets=1</code>.
        </p>
      ) : null}
    </div>
  );
}
