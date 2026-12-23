import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { RecipeCard } from "@/components/recipe-card";
import { imageCoverage, listCategories, listRecipes } from "@/lib/cached-queries";
import { CATEGORY_LABELS, PAGE_SIZE, labelFor, pageSeo } from "@/lib/site";

// Data comes from the tagged data cache (lib/cached-queries.ts) and is invalidated
// by tag when it changes; this is only a safety net for the page itself.
export const revalidate = 86400;

type Search = { sida?: string; kategori?: string; q?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const sp = await searchParams;
  const cat = sp.kategori ? labelFor(CATEGORY_LABELS, sp.kategori) : null;
  const page = Number(sp.sida ?? "1") || 1;
  const title = cat ? `${cat} – recept` : "Alla recept";
  return {
    title: page > 1 ? `${title}, sida ${page}` : title,
    description: cat
      ? `Svenska recept i kategorin ${cat.toLowerCase()} med ingredienser, allergener och steg.`
      : "Bläddra bland svenska recept med strukturerade ingredienser, allergener och steg.",
    ...pageSeo(`/recept${cat ? `?kategori=${sp.kategori}` : ""}${page > 1 ? `${cat ? "&" : "?"}sida=${page}` : ""}`),
    robots: sp.q ? { index: false, follow: true } : undefined,
  };
}

export default async function RecipesIndex({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sida ?? "1") || 1);
  const category = sp.kategori?.trim() || undefined;
  if (category && !(category in CATEGORY_LABELS)) notFound();
  const q = sp.q?.trim() || undefined;

  const [{ items, total }, categories, coverage] = await Promise.all([
    listRecipes({ category, q, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    listCategories(),
    imageCoverage(),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > pages) notFound();

  const href = (p: number) => {
    const u = new URLSearchParams();
    if (category) u.set("kategori", category);
    if (q) u.set("q", q);
    if (p > 1) u.set("sida", String(p));
    const s = u.toString();
    return `/recept${s ? `?${s}` : ""}`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl sm:text-5xl">{category ? labelFor(CATEGORY_LABELS, category) : "Recept"}</h1>
          <p className="mt-2 text-muted">{total.toLocaleString("sv-SE")} recept{q ? ` som matchar ”${q}”` : ""}</p>
        </div>
        <form action="/recept" className="flex gap-2 w-full sm:w-auto">
          {category ? <input type="hidden" name="kategori" value={category} /> : null}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Sök recept eller ingrediens"
            className="flex-1 sm:w-64 rounded-md border border-line bg-surface px-3 py-2 text-sm"
            aria-label="Sök recept"
          />
          <button type="submit" className="rounded-md bg-ink text-bg px-4 py-2 text-sm font-medium">Sök</button>
        </form>
      </div>

      {coverage.withImage > 0 ? (
        <p className="mt-4 text-sm text-muted">
          Bilder finns för {coverage.withImage.toLocaleString("sv-SE")} av {coverage.total.toLocaleString("sv-SE")} recept och fylls på löpande. Alla bilder är AI-genererade.
        </p>
      ) : null}

      {categories.length > 0 ? (
        <nav aria-label="Kategorier" className="mt-6 flex flex-wrap gap-2 text-sm">
          <Link
            href={q ? `/recept?q=${encodeURIComponent(q)}` : "/recept"}
            className={`rounded-full border px-3 py-1 ${!category ? "bg-ink text-bg border-ink" : "border-line hover:bg-surface-2"}`}
          >
            Alla
          </Link>
          {categories.map((c) => (
            <Link
              key={c.category}
              href={`/recept?kategori=${encodeURIComponent(c.category)}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
              className={`rounded-full border px-3 py-1 ${
                category === c.category ? "bg-ink text-bg border-ink" : "border-line hover:bg-surface-2"
              }`}
            >
              {labelFor(CATEGORY_LABELS, c.category)} <span className="text-muted">{c.count}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      {items.length === 0 ? (
        <EmptyState title="Inga recept här ännu">
          {q || category ? (
            <p>Prova en annan sökning eller <Link href="/recept" className="text-accent underline">visa alla recept</Link>.</p>
          ) : (
            <p>Receptbanken fylls på. Kom tillbaka snart eller läs <Link href="/docs" className="text-accent underline">dokumentationen</Link> så länge.</p>
          )}
        </EmptyState>
      ) : (
        <ul className="mt-8 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((r) => (
            <RecipeCard key={r.slug} r={r} />
          ))}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Sidor" className="mt-10 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={href(page - 1)} className="text-accent underline underline-offset-4">Föregående</Link> : <span />}
          <span className="text-muted">Sida {page} av {pages}</span>
          {page < pages ? <Link href={href(page + 1)} className="text-accent underline underline-offset-4">Nästa</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
