"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

export type ChartPoint = { day: string; served: number; rejected: number; newUsers?: number };

const nf = (n: number) => n.toLocaleString("sv-SE");

function bucketEnd(day: string, bucket: "day" | "week" | "month"): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (bucket === "week") d.setUTCDate(d.getUTCDate() + 6);
  if (bucket === "month") d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
}

function label(day: string, bucket: "day" | "week" | "month"): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (bucket === "month") return d.toLocaleDateString("sv-SE", { month: "short", year: "numeric", timeZone: "UTC" });
  const s = d.toLocaleDateString("sv-SE", { day: "numeric", month: "short", timeZone: "UTC" });
  return bucket === "week" ? `v. fr. ${s}` : s;
}

/**
 * Stacked bars (served + rejected) with a hover readout. Clicking a week/month
 * bar zooms the page to that period; clicking a day bar shows that day.
 */
export function UsageChart({
  points,
  bucket,
  title,
  zoom = true,
}: {
  points: ChartPoint[];
  bucket: "day" | "week" | "month";
  title: string;
  zoom?: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return null;

  const max = Math.max(1, ...points.map((p) => p.served + p.rejected));
  const totalServed = points.reduce((s, p) => s + p.served, 0);
  const totalRejected = points.reduce((s, p) => s + p.rejected, 0);
  const shown = hover != null ? points[hover] : null;
  const unit = bucket === "day" ? "dag" : bucket === "week" ? "vecka" : "månad";

  function open(p: ChartPoint) {
    if (!zoom) return;
    const next = new URLSearchParams(sp.toString());
    next.delete("p");
    next.set("from", p.day);
    next.set("to", bucketEnd(p.day, bucket));
    router.push(`?${next.toString()}`, { scroll: false });
  }

  return (
    <div className="rounded-md border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-xl">
          {title} <span className="text-sm font-sans text-muted">per {unit}</span>
        </p>
        <p className="text-xs text-muted flex gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-moss" /> Levererade
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> Nekade
          </span>
        </p>
      </div>
      <p className="mt-1 h-5 text-sm tabular-nums">
        {shown ? (
          <>
            <strong>{label(shown.day, bucket)}</strong>
            <span className="text-muted">
              {" · "}
              {nf(shown.served)} levererade · {nf(shown.rejected)} nekade
              {shown.newUsers ? ` · ${nf(shown.newUsers)} nya användare` : ""}
            </span>
          </>
        ) : (
          <span className="text-muted">
            Totalt {nf(totalServed)} levererade · {nf(totalRejected)} nekade
            {zoom && points.length > 1 ? " · klicka på en stapel för att zooma" : ""}
          </span>
        )}
      </p>
      <div
        className="mt-3 flex items-end gap-[2px] h-44"
        role="img"
        aria-label={`Stapeldiagram: ${title}`}
        onMouseLeave={() => setHover(null)}
      >
        {points.map((p, i) => {
          const total = p.served + p.rejected;
          return (
            <button
              type="button"
              key={p.day}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onClick={() => open(p)}
              className={`group flex-1 flex flex-col justify-end h-full min-w-0 ${zoom ? "cursor-pointer" : "cursor-default"}`}
              aria-label={`${label(p.day, bucket)}: ${p.served} levererade, ${p.rejected} nekade`}
            >
              <div
                className={`flex flex-col justify-end w-full ${hover === i ? "opacity-100" : hover != null ? "opacity-60" : ""}`}
                style={{ height: `${(total / max) * 100}%`, minHeight: total > 0 ? 2 : 0 }}
              >
                {p.rejected > 0 ? (
                  <div className="bg-accent rounded-t-[2px]" style={{ height: `${(p.rejected / total) * 100}%` }} />
                ) : null}
                <div
                  className={`bg-moss ${p.rejected > 0 ? "" : "rounded-t-[2px]"}`}
                  style={{ height: `${(p.served / Math.max(1, total)) * 100}%` }}
                />
              </div>
              <span className={`mt-0.5 h-1 w-1 shrink-0 self-center rounded-full ${p.newUsers ? "bg-ink" : "bg-transparent"}`} />
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-muted tabular-nums">
        <span>{label(points[0].day, bucket)}</span>
        {points.length > 2 ? <span>{label(points[Math.floor(points.length / 2)].day, bucket)}</span> : null}
        <span>{label(points[points.length - 1].day, bucket)}</span>
      </div>
      {points.some((p) => p.newUsers) ? (
        <p className="mt-1 text-[11px] text-muted">• = nya användare den perioden</p>
      ) : null}
    </div>
  );
}
