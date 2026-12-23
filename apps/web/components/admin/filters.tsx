"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type Preset = { key: string; label: string };
type CountryOption = { code: string; label: string };

/** Period presets, custom from/to and country filter. Everything lives in the URL. */
export function AdminFilters({
  presets,
  preset,
  from,
  to,
  country,
  countries,
  showCountry = true,
}: {
  presets: readonly Preset[];
  preset: string | null;
  from: string;
  to: string;
  country: string | null;
  countries: CountryOption[];
  showCountry?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);
  useEffect(() => {
    setF(from);
    setT(to);
  }, [from, to]);

  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v == null || v === "") next.delete(k);
      else next.set(k, v);
    }
    const q = next.toString();
    return q ? `${pathname}?${q}` : pathname;
  };

  const btn = "rounded-md border px-3 py-1.5 text-sm tabular-nums";
  const on = "border-ink bg-ink text-bg";
  const off = "border-line bg-surface hover:border-ink";
  const input = "rounded-md border border-line bg-bg px-2 py-1.5 text-sm text-ink focus:outline-none focus:border-accent";

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2">
      {presets.map((p) => (
        <Link
          key={p.key}
          href={href({ p: p.key === "30" ? null : p.key, from: null, to: null })}
          scroll={false}
          className={`${btn} ${preset === p.key ? on : off}`}
        >
          {p.label}
        </Link>
      ))}
      <form
        className="flex flex-wrap items-center gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(href({ p: null, from: f, to: t }), { scroll: false });
        }}
      >
        <input type="date" value={f} max={t} onChange={(e) => setF(e.target.value)} className={input} aria-label="Från" />
        <span className="text-muted">–</span>
        <input type="date" value={t} min={f} onChange={(e) => setT(e.target.value)} className={input} aria-label="Till" />
        <button type="submit" className={`${btn} ${preset ? off : on}`}>
          Visa
        </button>
      </form>
      {showCountry ? (
        <select
          value={country ?? ""}
          onChange={(e) => router.push(href({ land: e.target.value || null }), { scroll: false })}
          className={`${input} ml-auto`}
          aria-label="Land"
        >
          <option value="">Alla länder</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      ) : null}
    </div>
  );
}
