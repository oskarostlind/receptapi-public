import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/empty-state";
import { RecipeCard } from "@/components/recipe-card";
import { getIngredientBySlug, listIngredientSlugs, listRecipesForIngredient } from "@/lib/cached-queries";
import { ALLERGEN_LABELS, INGREDIENT_CATEGORY_LABELS, PAGE_SIZE, labelFor, pageSeo } from "@/lib/site";

// Data: tag ingredient:<slug> + "ingredients", 7-day safety net (the recipe list may age).
export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams() {
  if (!process.env.DATABASE_URL) return [];
  const slugs = await listIngredientSlugs();
  return slugs.slice(0, 500).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const ing = await getIngredientBySlug(slug).catch(() => null);
  if (!ing) return { title: "Ingrediensen hittades inte" };
  return {
    title: `Recept med ${ing.nameSv.toLowerCase()}`,
    description: `${ing.recipeCount} svenska recept med ${ing.nameSv.toLowerCase()}. Kategori: ${labelFor(INGREDIENT_CATEGORY_LABELS, ing.category)}.`,
    ...pageSeo(`/ingredienser/${ing.slug}`),
  };
}

export default async function IngredientPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sida?: string }> }) {
  const { slug } = await params;
  const { sida } = await searchParams;
  const page = Math.max(1, Number(sida ?? "1") || 1);
  const ing = await getIngredientBySlug(slug).catch(() => null);
  if (!ing) notFound();
  const { items, total } = await listRecipesForIngredient(slug, PAGE_SIZE, (page - 1) * PAGE_SIZE);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <nav aria-label="Brödsmulor" className="text-sm text-muted mb-4">
        <Link href="/ingredienser" className="hover:text-ink">Ingredienser</Link>
      </nav>
      <h1 className="text-4xl sm:text-5xl">Recept med {ing.nameSv.toLowerCase()}</h1>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt className="text-muted">Kategori</dt><dd className="font-medium">{labelFor(INGREDIENT_CATEGORY_LABELS, ing.category)}</dd></div>
        <div>
          <dt className="text-muted">Allergener</dt>
          <dd className="font-medium">{ing.allergens.length ? ing.allergens.map((a) => labelFor(ALLERGEN_LABELS, a)).join(", ") : "Inga av EU:s 14"}</dd>
        </div>
        {ing.defaultUnit ? <div><dt className="text-muted">Vanlig enhet</dt><dd className="font-medium">{ing.defaultUnit}</dd></div> : null}
        {ing.aliases.length ? <div><dt className="text-muted">Även kallad</dt><dd className="font-medium">{ing.aliases.join(", ")}</dd></div> : null}
      </dl>

      {items.length === 0 ? (
        <EmptyState title="Inga recept med den här ingrediensen ännu" />
      ) : (
        <ul className="mt-8 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((r) => <RecipeCard key={r.slug} r={r} />)}
        </ul>
      )}
      {pages > 1 ? (
        <nav aria-label="Sidor" className="mt-10 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={`/ingredienser/${slug}?sida=${page - 1}`} className="text-accent underline">Föregående</Link> : <span />}
          <span className="text-muted">Sida {page} av {pages}</span>
          {page < pages ? <Link href={`/ingredienser/${slug}?sida=${page + 1}`} className="text-accent underline">Nästa</Link> : <span />}
        </nav>
      ) : null}
      <p className="mt-8 text-sm text-muted">
        Som JSON: <a href={`/api/v1/recipes?ingredient=${slug}`} className="font-mono text-xs underline">/api/v1/recipes?ingredient={slug}</a>
      </p>
    </div>
  );
}
