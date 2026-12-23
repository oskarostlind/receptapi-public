"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

export type UserRow = {
  email: string;
  plan: string;
  paying: boolean;
  keys: { id: number; label: string; detail: string }[];
  hasPassword: boolean;
  google: boolean;
  createdAt: string;
  lastUsed: string | null;
  usedToday: number;
  served: number;
  rejected: number;
  country: string | null;
  countryLabel: string | null;
  flags: string[];
  /** Why the user is flagged "Misstänkt avtappning" (lib/harvest.ts). */
  harvestReasons: string[];
  /** Distinct recipes fetched in full; null = call log not migrated. */
  uniqueRecipes: number | null;
  uniqueRecipesLabel: string | null;
  /** What the user is building (untrusted text; website already checked to be http(s)). */
  project: { name: string; website: string | null; description: string } | null;
};

type SortKey = "email" | "plan" | "createdAt" | "lastUsed" | "usedToday" | "served" | "rejected" | "uniqueRecipes";
const PLAN_RANK: Record<string, number> = { Business: 0, Pro: 1, Indie: 2, Free: 3 };
const nf = (n: number) => n.toLocaleString("sv-SE");

/** Searchable, sortable user list. A row opens /konto/admin/anvandare/<email>. */
export function UsersTable({ users, rangeLabel, query }: { users: UserRow[]; rangeLabel: string; query: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"alla" | "betalande" | "aktiva" | "flaggade">("alla");
  const [sort, setSort] = useState<{ key: SortKey | null; dir: 1 | -1 }>({ key: null, dir: -1 });

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let list = users.filter(
      (u) => !needle || u.email.toLowerCase().includes(needle) || (u.project?.name.toLowerCase().includes(needle) ?? false),
    );
    if (filter === "betalande") list = list.filter((u) => u.paying);
    if (filter === "aktiva") list = list.filter((u) => u.served > 0);
    if (filter === "flaggade") list = list.filter((u) => u.flags.length > 0);
    if (sort.key) {
      const k = sort.key;
      list = [...list].sort((a, b) => {
        const va = k === "plan" ? PLAN_RANK[a.plan] ?? 9 : a[k] ?? "";
        const vb = k === "plan" ? PLAN_RANK[b.plan] ?? 9 : b[k] ?? "";
        return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
      });
    }
    return list;
  }, [users, q, filter, sort]);

  const open = (email: string) => router.push(`/konto/admin/anvandare/${encodeURIComponent(email)}${query}`);
  const th = (key: SortKey, text: string, right = false) => (
    <th className={`px-3 py-3 font-medium ${right ? "text-right" : ""}`}>
      <button
        type="button"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "email" || key === "plan" ? 1 : -1 }))}
        className="uppercase tracking-wide hover:text-ink"
      >
        {text}
        {sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
      </button>
    </th>
  );

  const chip = "rounded-md border px-2.5 py-1 text-xs";
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Sök e-post eller projekt…"
          className="w-64 rounded-md border border-line bg-bg px-3 py-1.5 text-sm text-ink placeholder:text-muted focus:outline-none focus:border-accent"
        />
        {(["alla", "betalande", "aktiva", "flaggade"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`${chip} ${filter === f ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:border-ink"}`}
          >
            {f === "aktiva" ? `aktiva ${rangeLabel}` : f}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">{nf(shown.length)} visas</span>
      </div>
      <div className="mt-3 overflow-x-auto rounded-md border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted border-b border-line">
            <tr>
              <th className="px-4 py-3 font-medium">
                <button type="button" onClick={() => setSort((s) => ({ key: "email", dir: s.key === "email" && s.dir === 1 ? -1 : 1 }))} className="uppercase tracking-wide hover:text-ink">
                  E-post{sort.key === "email" ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                </button>
              </th>
              {th("plan", "Plan")}
              <th className="px-3 py-3 font-medium uppercase tracking-wide">Projekt</th>
              <th className="px-3 py-3 font-medium uppercase tracking-wide">Nycklar</th>
              <th className="px-3 py-3 font-medium uppercase tracking-wide">Inlogg</th>
              <th className="px-3 py-3 font-medium uppercase tracking-wide">Land</th>
              {th("createdAt", "Skapad")}
              {th("lastUsed", "Senast aktiv")}
              {th("usedToday", "I dag", true)}
              {th("served", rangeLabel, true)}
              {th("rejected", "Nekade", true)}
              {th("uniqueRecipes", "Unika recept", true)}
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => (
              <tr
                key={u.email}
                onClick={() => open(u.email)}
                className="border-b border-line last:border-0 align-top cursor-pointer hover:bg-surface-2"
              >
                <td className="px-4 py-3">
                  <a
                    href={`/konto/admin/anvandare/${encodeURIComponent(u.email)}${query}`}
                    onClick={(e) => e.stopPropagation()}
                    className="font-medium hover:underline underline-offset-4 break-all"
                  >
                    {u.email}
                  </a>
                  {u.flags.length ? (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {u.flags.map((f) => (
                        <span key={f} className="rounded bg-surface-2 px-1.5 py-0.5 text-[11px] text-accent">
                          {f}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {u.harvestReasons.map((r) => (
                    <p key={r} className="mt-1 text-[11px] text-accent">
                      {r}
                    </p>
                  ))}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className={u.paying ? "text-moss font-medium" : ""}>{u.plan}</span>
                </td>
                <td className="px-3 py-3 min-w-[12rem] max-w-[18rem]">
                  {u.project ? (
                    <>
                      <p className="font-medium break-words">{u.project.name}</p>
                      {u.project.website ? (
                        <a
                          href={u.project.website}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs text-accent underline underline-offset-4 break-all"
                        >
                          {u.project.website.replace(/^https?:\/\//, "")}
                        </a>
                      ) : null}
                      <p className="mt-0.5 text-xs text-muted line-clamp-2 break-words" title={u.project.description}>
                        {u.project.description}
                      </p>
                    </>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  {u.keys.length === 0 ? (
                    <span className="text-muted">–</span>
                  ) : (
                    <ul className="space-y-0.5">
                      {u.keys.map((k) => (
                        <li key={k.id} className="whitespace-nowrap text-xs">
                          <code className="font-mono">{k.label}</code> <span className="text-muted">{k.detail}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-xs">
                  {u.hasPassword || u.google ? (
                    <span className="text-moss">
                      {[u.hasPassword ? "Lösenord" : null, u.google ? "Google" : null].filter(Boolean).join(" + ")}
                    </span>
                  ) : (
                    <span className="text-muted">Ingen</span>
                  )}
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-xs" title={u.countryLabel ?? undefined}>
                  {u.countryLabel ?? <span className="text-muted">–</span>}
                </td>
                <td className="px-3 py-3 whitespace-nowrap tabular-nums">{u.createdAt}</td>
                <td className="px-3 py-3 whitespace-nowrap tabular-nums">{u.lastUsed ?? "–"}</td>
                <td className="px-3 py-3 text-right tabular-nums">{nf(u.usedToday)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{nf(u.served)}</td>
                <td className={`px-3 py-3 text-right tabular-nums ${u.rejected ? "text-accent" : ""}`}>{nf(u.rejected)}</td>
                <td
                  className={`px-3 py-3 text-right tabular-nums whitespace-nowrap ${u.harvestReasons.length ? "text-accent" : ""}`}
                  title={u.uniqueRecipes == null ? "Anropsloggen är ej migrerad" : undefined}
                >
                  {u.uniqueRecipesLabel ?? <span className="text-muted">–</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 ? <p className="px-4 py-6 text-sm text-muted">Inga träffar.</p> : null}
      </div>
    </>
  );
}
