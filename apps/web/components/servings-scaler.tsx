"use client";

import { useState } from "react";

type Ing = {
  position: number;
  rawText: string;
  amount: number | null;
  unit: string | null;
  note: string | null;
  groupName: string | null;
  name: string | null;
  slug: string | null;
};

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  // Show common kitchen fractions for small amounts.
  const frac: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾", "0.33": "⅓", "0.67": "⅔" };
  const whole = Math.floor(r);
  const rest = Math.round((r - whole) * 100) / 100;
  const f = frac[String(rest)];
  if (f) return whole ? `${whole} ${f}` : f;
  return r.toLocaleString("sv-SE", { maximumFractionDigits: 2 });
}

export function ServingsScaler({ base, ingredients }: { base: number; ingredients: Ing[] }) {
  const [servings, setServings] = useState(base);
  const factor = servings / base;

  const groups = new Map<string | null, Ing[]>();
  for (const i of ingredients) {
    const g = i.groupName;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(i);
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-4">
        <span className="text-sm text-muted">Portioner</span>
        <div className="inline-flex items-center rounded-md border border-line overflow-hidden">
          <button
            type="button"
            onClick={() => setServings((s) => Math.max(1, s - 1))}
            className="px-3 py-1.5 hover:bg-surface-2"
            aria-label="Färre portioner"
          >
            −
          </button>
          <output className="px-3 py-1.5 min-w-10 text-center font-medium tabular-nums" aria-live="polite">
            {servings}
          </output>
          <button
            type="button"
            onClick={() => setServings((s) => Math.min(99, s + 1))}
            className="px-3 py-1.5 hover:bg-surface-2"
            aria-label="Fler portioner"
          >
            +
          </button>
        </div>
        {servings !== base ? (
          <button type="button" onClick={() => setServings(base)} className="text-xs text-muted underline">
            Återställ ({base})
          </button>
        ) : null}
      </div>

      {Array.from(groups.entries()).map(([g, list]) => (
        <div key={g ?? "_"} className="mb-4">
          {g ? <h3 className="font-medium text-sm mb-1">{g}</h3> : null}
          <ul className="divide-y divide-line">
            {list.map((i) => (
              <li key={i.position} className="py-2 flex gap-3 text-[15px]">
                <span className="amount w-24 shrink-0 text-right">
                  {i.amount != null ? `${fmt(i.amount * factor)}${i.unit ? ` ${i.unit}` : ""}` : ""}
                </span>
                <span>
                  {i.slug ? (
                    <a href={`/ingredienser/${i.slug}`} className="hover:text-accent underline-offset-4 hover:underline">
                      {i.name ?? i.rawText}
                    </a>
                  ) : (
                    i.amount != null ? i.rawText.replace(/^[\d.,/½¼¾\s]+[a-zåäö]*\s*/i, "") || i.rawText : i.rawText
                  )}
                  {i.note ? <span className="text-muted">, {i.note}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
