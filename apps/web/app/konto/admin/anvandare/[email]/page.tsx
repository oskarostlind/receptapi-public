/**
 * /konto/admin/anvandare/<email> — one user: account, sign-in methods, keys,
 * usage per day and countries for the chosen period (same URL params as /konto/admin).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasDatabase } from "@receptapi/db";
import { AdminFilters } from "@/components/admin/filters";
import { UsageChart } from "@/components/admin/usage-chart";
import { isAdminEmail } from "@/lib/admin";
import {
  countryName,
  flag,
  GEO_SINCE,
  parseRange,
  PRESETS,
  userAccount,
  userCountries,
  userKeys,
  userSeries,
} from "@/lib/admin-insights";
import { currentEmail } from "@/lib/auth";
import { coverageLabel, harvestSafe, uniqueRecipesByUser, userCallLog, type HarvestResult } from "@/lib/harvest";
import { getProject, isSafeWebsite } from "@/lib/projects";

export const metadata: Metadata = { title: "Användare – Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TZ = "Europe/Stockholm";
const PLAN_NAMES: Record<string, string> = { free: "Free", indie: "Indie", pro: "Pro", business: "Business" };
const STATUS: Record<string, string> = { active: "Aktiv", past_due: "Betalning saknas", canceled: "Avslutad" };
const nf = (n: number) => n.toLocaleString("sv-SE");
const dt = (d: string | null | undefined, time = false) =>
  d
    ? new Date(d).toLocaleString("sv-SE", {
        timeZone: TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "–";

type SP = { p?: string; from?: string; to?: string };

export default async function AdminUserPage({
  params,
  searchParams,
}: {
  params: Promise<{ email: string }>;
  searchParams: Promise<SP>;
}) {
  const me = await currentEmail();
  if (!isAdminEmail(me)) notFound();
  if (!hasDatabase()) notFound();

  const email = decodeURIComponent((await params).email).trim().toLowerCase();
  const sp = await searchParams;
  const range = await parseRange(sp);

  const [account, keys, series, countries] = await Promise.all([
    userAccount(email),
    userKeys(range, email),
    userSeries(range, email),
    userCountries(range, email),
  ]);
  if (!account && keys.length === 0) notFound();

  const [harvest, calls, uniqueRes, projectRes] = await Promise.all([
    harvestSafe(keys.map((k) => k.id)),
    userCallLog(email, 50),
    uniqueRecipesByUser(),
    getProject(email),
  ]);
  const project = projectRes.project;

  const back = new URLSearchParams();
  if (range.preset && range.preset !== "30") back.set("p", range.preset);
  if (!range.preset) {
    back.set("from", range.from);
    back.set("to", range.to);
  }
  const backHref = `/konto/admin${back.toString() ? `?${back}` : ""}`;

  const served = keys.reduce((s, k) => s + k.served, 0);
  const rejected = keys.reduce((s, k) => s + k.rejected, 0);
  const paying = keys.some((k) => k.plan !== "free" && k.status === "active");
  const lastDay = keys.map((k) => k.lastDay).filter(Boolean).sort().pop() ?? null;
  const customers = [...new Set(keys.map((k) => k.stripeCustomerId).filter((c): c is string => Boolean(c)))];
  const totalCountry = Math.max(1, countries.reduce((s, c) => s + c.served, 0));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <Link href={backHref} className="text-sm text-muted hover:text-ink underline underline-offset-4">
        ← Alla användare
      </Link>
      <div className="mt-3 flex flex-wrap items-baseline gap-3">
        <h1 className="text-3xl sm:text-4xl break-all">{email}</h1>
        {paying ? <span className="rounded bg-moss-soft px-2 py-0.5 text-sm text-moss">Betalande</span> : null}
      </div>
      <p className="mt-2 text-sm text-muted">
        <a href={`mailto:${email}`} className="text-accent underline underline-offset-4">Mejla</a>
        {customers.map((c) => (
          <span key={c}>
            {" · "}
            <a
              href={`https://dashboard.stripe.com/customers/${c}`}
              target="_blank"
              rel="noreferrer"
              className="text-accent underline underline-offset-4"
            >
              Stripe-kund {c.slice(0, 12)}…
            </a>
          </span>
        ))}
      </p>

      <AdminFilters presets={PRESETS} preset={range.preset} from={range.from} to={range.to} country={null} countries={[]} showCountry={false} />

      <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile label="Anrop i perioden" value={nf(served)} />
        <Tile label="Nekade i perioden" value={nf(rejected)} tone={rejected ? "text-accent" : undefined} />
        <Tile label="Senast aktiv" value={lastDay ?? "–"} />
        <Tile label="Nycklar" value={nf(keys.length)} sub={keys.length ? `${nf(keys.filter((k) => k.active && k.status === "active").length)} aktiva` : undefined} />
      </div>

      <div className="mt-6">
        <UsageChart points={series} bucket={range.bucket} title="Anrop" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-md border border-line bg-surface p-5">
          <h2 className="font-display text-xl">Konto och inloggning</h2>
          <dl className="mt-3 grid grid-cols-[10rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted">Konto skapat</dt>
            <dd>{account ? dt(account.createdAt, true) : "Inget konto (bara nyckel)"}</dd>
            <dt className="text-muted">Lösenord</dt>
            <dd>
              {account?.hasPassword ? (
                <span className="text-moss">Ja{account.passwordChangedAt ? `, satt ${dt(account.passwordChangedAt, true)}` : ""}</span>
              ) : (
                <span className="text-muted">Nej</span>
              )}
            </dd>
            <dt className="text-muted">Google</dt>
            <dd>
              {account?.googleEmail ? (
                <span className="text-moss">
                  {account.googleEmail}
                  {account.googleLinkedAt ? `, kopplat ${dt(account.googleLinkedAt, true)}` : ""}
                </span>
              ) : (
                <span className="text-muted">Inte kopplat</span>
              )}
            </dd>
          </dl>
        </section>

        <section className="rounded-md border border-line bg-surface p-5">
          <h2 className="font-display text-xl">Länder</h2>
          {countries.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Inga anrop med land under perioden (mäts från {GEO_SINCE}).</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {countries.map((c) => (
                <li key={c.country}>
                  <div className="flex justify-between gap-3">
                    <span>
                      {flag(c.country)} {countryName(c.country)}
                    </span>
                    <span className="tabular-nums text-muted">
                      {nf(c.served)}
                      {c.rejected ? <span className="text-accent"> + {nf(c.rejected)} nekade</span> : null} · {c.first}
                      {c.last !== c.first ? ` – ${c.last}` : ""}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded bg-surface-2 overflow-hidden">
                    <div className="h-full bg-moss" style={{ width: `${(c.served / totalCountry) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-6 rounded-md border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-display text-xl">Projekt</h2>
          {projectRes.migrated && !project ? (
            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-accent">Projekt saknas</span>
          ) : null}
        </div>
        {!projectRes.migrated ? (
          <p className="mt-3 text-sm text-muted">Projektuppgifterna är ej migrerade (migrering 0010).</p>
        ) : project ? (
          <dl className="mt-3 grid grid-cols-[10rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted">Namn</dt>
            <dd className="break-words">{project.projectName}</dd>
            <dt className="text-muted">Hemsida</dt>
            <dd className="break-all">
              {isSafeWebsite(project.website) ? (
                <a href={project.website} target="_blank" rel="noopener noreferrer nofollow" className="text-accent underline underline-offset-4">
                  {project.website}
                </a>
              ) : (
                <span className="text-muted">–</span>
              )}
            </dd>
            <dt className="text-muted">Vad bygger du?</dt>
            <dd className="whitespace-pre-line break-words">{project.description}</dd>
            <dt className="text-muted">Uppdaterat</dt>
            <dd>{dt(project.updatedAt.toISOString(), true)}</dd>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted">Användaren har inte berättat vad den bygger.</p>
        )}
      </section>

      <CallLogSection
        harvest={harvest}
        calls={calls}
        keys={keys.map((k) => ({ id: k.id, label: k.pending ? "(ej hämtad)" : `${k.keyPrefix}…` }))}
        uniqueAll={uniqueRes.byEmail.get(email) ?? 0}
      />

      <section className="mt-6">
        <h2 className="font-display text-2xl">Nycklar</h2>
        {keys.length === 0 ? (
          <p className="mt-3 text-muted">Inga nycklar.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-md border border-line bg-surface">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted border-b border-line">
                <tr>
                  <th className="px-4 py-3 font-medium">Nyckel</th>
                  <th className="px-3 py-3 font-medium">Plan</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Skapad</th>
                  <th className="px-3 py-3 font-medium">Hämtad</th>
                  <th className="px-3 py-3 font-medium text-right">I dag</th>
                  <th className="px-3 py-3 font-medium text-right">Perioden</th>
                  <th className="px-3 py-3 font-medium text-right">Nekade</th>
                  <th className="px-4 py-3 font-medium">Senast</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{k.pending ? "(ej hämtad)" : `${k.keyPrefix}…`}</td>
                    <td className="px-3 py-2.5">{PLAN_NAMES[k.plan] ?? k.plan}</td>
                    <td className={`px-3 py-2.5 ${k.status === "active" && k.active ? "text-moss" : "text-accent"}`}>
                      {k.active ? (STATUS[k.status] ?? k.status) : "Inaktiv"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">{dt(k.createdAt)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                      {k.pending ? <span className="text-accent">Nej</span> : k.claimedAt ? dt(k.claimedAt) : "Ja"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {nf(k.usedToday)}/{nf(k.dailyLimit)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{nf(k.served)}</td>
                    <td className={`px-3 py-2.5 text-right tabular-nums ${k.rejected ? "text-accent" : ""}`}>{nf(k.rejected)}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{k.lastDay ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

const ENDPOINT_LABELS: Record<string, string> = {
  "recipes.list": "GET /recipes",
  "recipes.detail": "GET /recipes/{slug}",
  "recipes.removed": "GET /recipes/removed",
  search: "GET /search",
  "ingredients.list": "GET /ingredients",
  "ingredients.detail": "GET /ingredients/{slug}",
};
const pctOrDash = (x: number | null) =>
  x == null ? "–" : `${(x * 100).toLocaleString("sv-SE", { maximumFractionDigits: 1 })} %`;

function CallLogSection({
  harvest,
  calls,
  keys,
  uniqueAll,
}: {
  harvest: HarvestResult & { error?: string };
  calls: Awaited<ReturnType<typeof userCallLog>>;
  keys: { id: number; label: string }[];
  uniqueAll: number;
}) {
  const migrated = harvest.migrated && calls.migrated;
  return (
    <section className="mt-6 rounded-md border border-line bg-surface p-5">
      <h2 className="font-display text-xl">API-anrop och avtappning</h2>
      {!migrated ? (
        <p className="mt-3 text-sm text-muted">
          {harvest.error || calls.error
            ? "Anropsloggen kunde inte läsas just nu."
            : "Anropsloggen är ej migrerad (migrering 0010). Kör POST /api/admin/migrate."}
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            Alla nycklar tillsammans har hämtat <strong className="text-ink">{nf(uniqueAll)}</strong> hela recept av{" "}
            {nf(harvest.published)} publicerade
            {harvest.published ? ` (${pctOrDash(uniqueAll / harvest.published)})` : ""}. Anrop loggas för nycklar, inte
            anonyma anrop, och sparas i 90 dagar.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted border-b border-line">
                <tr>
                  <th className="py-2 pr-3 font-medium">Nyckel</th>
                  <th className="px-3 py-2 font-medium text-right">Unika recept</th>
                  <th className="px-3 py-2 font-medium text-right">Unika 30 d</th>
                  <th className="px-3 py-2 font-medium text-right" title="Detaljhämtningar per unikt recept, 30 d">Omhämtning</th>
                  <th className="px-3 py-2 font-medium text-right" title="Andel list-/sökanrop som ofiltrerat fortsätter där förra slutade">Svep</th>
                  <th className="px-3 py-2 font-medium text-right" title="Längsta sammanhängande ofiltrerade offsetintervall, andel av banken">Svept i följd</th>
                  <th className="py-2 pl-3 font-medium">Bedömning</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => {
                  const h = harvest.byKey.get(k.id);
                  return (
                    <tr key={k.id} className="border-b border-line last:border-0 align-top">
                      <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap">{k.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{h ? coverageLabel(h) : "–"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{h ? nf(h.unique_recipes_30d) : "–"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {h?.repeat_ratio_30d != null ? h.repeat_ratio_30d.toLocaleString("sv-SE", { maximumFractionDigits: 2 }) : "–"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{pctOrDash(h?.sweep_share_30d ?? null)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{h ? pctOrDash(h.sweep_coverage_30d) : "–"}</td>
                      <td className="py-2 pl-3">
                        {h?.harvest_suspect ? (
                          <>
                            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-accent">Misstänkt avtappning</span>
                            <p className="mt-1 text-xs text-accent">{h.harvest_reason}</p>
                          </>
                        ) : (
                          <span className="text-xs text-muted">Inget avvikande</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid gap-6 lg:grid-cols-[18rem_1fr]">
            <div>
              <h3 className="text-sm font-medium">Anrop per endpoint, 30 d</h3>
              {calls.perEndpoint.length === 0 ? (
                <p className="mt-2 text-sm text-muted">Inga loggade anrop.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {calls.perEndpoint.map((p) => (
                    <li key={p.endpoint} className="flex justify-between gap-3">
                      <code className="text-xs">{ENDPOINT_LABELS[p.endpoint] ?? p.endpoint}</code>
                      <span className="tabular-nums text-muted">
                        {nf(p.calls)}
                        {p.notFound ? ` · ${nf(p.notFound)}×404` : ""}
                        {p.gone ? ` · ${nf(p.gone)}×410` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-medium">Senaste {calls.latest.length} anropen</h3>
              {calls.latest.length === 0 ? (
                <p className="mt-2 text-sm text-muted">Inga loggade anrop.</p>
              ) : (
                <div className="mt-2 max-h-96 overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="text-left text-muted border-b border-line">
                      <tr>
                        <th className="py-1.5 pr-2 font-medium">Tid</th>
                        <th className="px-2 py-1.5 font-medium">Nyckel</th>
                        <th className="px-2 py-1.5 font-medium">Endpoint</th>
                        <th className="px-2 py-1.5 font-medium text-right">Status</th>
                        <th className="py-1.5 pl-2 font-medium">Detalj</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calls.latest.map((c, i) => (
                        <tr key={i} className="border-b border-line last:border-0">
                          <td className="py-1 pr-2 whitespace-nowrap tabular-nums">{dt(c.ts, true)}</td>
                          <td className="px-2 py-1 font-mono whitespace-nowrap">{c.keyPrefix}…</td>
                          <td className="px-2 py-1 whitespace-nowrap">{ENDPOINT_LABELS[c.endpoint] ?? c.endpoint}</td>
                          <td className={`px-2 py-1 text-right tabular-nums ${c.status === 200 ? "" : "text-accent"}`}>{c.status}</td>
                          <td className="py-1 pl-2 text-muted break-all">
                            {c.slug ??
                              (c.offset != null
                                ? `offset ${nf(c.offset)}, limit ${nf(c.limit ?? 0)}${c.resultCount != null ? `, ${nf(c.resultCount)} träffar` : ""}${c.hasFilter ? ", filtrerat" : ", ofiltrerat"}`
                                : "–")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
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
