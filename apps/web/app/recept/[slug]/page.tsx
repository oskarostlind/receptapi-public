import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { ServingsScaler } from "@/components/servings-scaler";
import { imageUrls, IMAGE_NOTICE } from "@/lib/images";
import { getRecipeBySlug, listRecipeSlugChunk } from "@/lib/cached-queries";
import {
  ALLERGEN_LABELS,
  CATEGORY_LABELS,
  DIFFICULTY_LABELS,
  SITE_URL,
  formatMinutes,
  isoDuration,
  labelFor,
  pageSeo,
} from "@/lib/site";

// The recipe comes from the data cache without a time limit and is invalidated by
// tag recipe:<slug> (+ revalidatePath) when it is imported, changed or removed.
export const revalidate = 604800;
export const dynamicParams = true;

export async function generateStaticParams() {
  if (!process.env.DATABASE_URL) return [];
  const rows = await listRecipeSlugChunk(0);
  return rows.slice(0, 1000).map((r) => ({ slug: r.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = await getRecipeBySlug(slug).catch(() => null);
  if (!r) return { title: "Receptet hittades inte" };
  const desc = r.description.slice(0, 155);
  return {
    title: r.title,
    description: desc,
    ...pageSeo(`/recept/${r.slug}`, { type: "article", title: r.title, description: desc, images: imageUrls(r) ? [{ url: imageUrls(r)!.url }] : r.imageUrl ? [{ url: r.imageUrl }] : undefined }),
  };
}

export default async function RecipePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await getRecipeBySlug(slug).catch(() => null);
  if (!r) notFound();

  const img = imageUrls(r);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: r.title,
    description: r.description,
    url: `${SITE_URL}/recept/${r.slug}`,
    image: img ? [img.url] : r.imageUrl ?? undefined,
    author: { "@type": "Organization", name: "ReceptAPI", url: SITE_URL },
    datePublished: r.createdAt.toISOString(),
    dateModified: r.updatedAt.toISOString(),
    recipeYield: r.servings ? `${r.servings} ${r.servings === 1 ? "portion" : "portioner"}` : undefined,
    totalTime: isoDuration(r.totalMinutes),
    prepTime: isoDuration(r.activeMinutes),
    recipeCategory: labelFor(CATEGORY_LABELS, r.category),
    recipeCuisine: r.cuisine ?? undefined,
    keywords: r.tags.join(", ") || undefined,
    inLanguage: "sv",
    recipeIngredient: r.ingredients.map((i) => i.rawText),
    recipeInstructions: r.steps.map((s) => ({ "@type": "HowToStep", text: s.text, position: s.position + 1 })),
    nutrition: r.nutrition?.kcal
      ? {
          "@type": "NutritionInformation",
          calories: `${r.nutrition.kcal} kcal`,
          servingSize: r.nutrition.per === "100g" ? "100 g" : "1 portion",
          ...(r.nutrition.fat_g != null ? { fatContent: `${r.nutrition.fat_g} g` } : {}),
          ...(r.nutrition.carbs_g != null ? { carbohydrateContent: `${r.nutrition.carbs_g} g` } : {}),
          ...(r.nutrition.protein_g != null ? { proteinContent: `${r.nutrition.protein_g} g` } : {}),
        }
      : undefined,
    isBasedOn: r.sourceUrl,
  };

  return (
    <article className="mx-auto max-w-6xl px-4 py-12">
      <JsonLd data={jsonLd} />
      <nav aria-label="Brödsmulor" className="text-sm text-muted mb-4">
        <Link href="/recept" className="hover:text-ink">Recept</Link>
        <span aria-hidden className="mx-2">/</span>
        <Link href={`/recept?kategori=${encodeURIComponent(r.category)}`} className="hover:text-ink">
          {labelFor(CATEGORY_LABELS, r.category)}
        </Link>
      </nav>

      <header className={img ? "grid gap-8 md:grid-cols-[minmax(0,1fr)_300px] lg:grid-cols-[minmax(0,1fr)_340px] md:items-start" : "max-w-3xl"}>
        <div className="min-w-0">
          <h1 className="text-4xl sm:text-5xl leading-tight">{r.title}</h1>
          <p className="mt-4 text-lg text-muted">{r.description}</p>
          <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
            <div><dt className="text-muted">Tid</dt><dd className="font-medium">{formatMinutes(r.totalMinutes)}</dd></div>
            {r.activeMinutes ? <div><dt className="text-muted">Aktiv tid</dt><dd className="font-medium">{formatMinutes(r.activeMinutes)}</dd></div> : null}
            <div><dt className="text-muted">Portioner</dt><dd className="font-medium">{r.servings}</dd></div>
            <div><dt className="text-muted">Svårighet</dt><dd className="font-medium">{labelFor(DIFFICULTY_LABELS, r.difficulty)}</dd></div>
            {r.cuisine ? <div><dt className="text-muted">Kök</dt><dd className="font-medium capitalize">{r.cuisine}</dd></div> : null}
          </dl>
          {r.allergens.length > 0 ? (
            <p className="mt-4 text-sm">
              <span className="text-muted">Innehåller: </span>
              {r.allergens.map((a) => labelFor(ALLERGEN_LABELS, a).toLowerCase()).join(", ")}
            </p>
          ) : null}
        </div>
        {img ? (
          <figure className="w-full max-w-[260px] md:max-w-[340px]">
            {/* Vanlig <img>: Next Image-optimering kostar per transformation. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.url}
              alt={`AI-genererad bild av ${r.title}`}
              width={r.imageWidth ?? 1024}
              height={r.imageHeight ?? 1024}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="w-full aspect-square object-cover rounded-lg border border-line bg-surface-2"
            />
            <figcaption className="mt-2 text-xs text-muted">{IMAGE_NOTICE}</figcaption>
          </figure>
        ) : null}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_3fr]">
        <section aria-labelledby="ingredienser">
          <h2 id="ingredienser" className="text-2xl mb-4">Ingredienser</h2>
          {r.ingredients.length ? (
            <ServingsScaler
              base={r.servings || 4}
              ingredients={r.ingredients.map((i) => ({
                position: i.position,
                rawText: i.rawText,
                amount: i.amount != null ? Number(i.amount) : null,
                unit: i.unit,
                note: i.note && i.rawText.toLowerCase().includes(i.note.toLowerCase()) ? null : i.note,
                groupName: i.groupName,
                name: i.ingredient?.nameSv ?? null,
                slug: i.ingredient?.slug ?? null,
              }))}
            />
          ) : (
            <p className="text-muted">Ingredienslista saknas.</p>
          )}
        </section>

        <section aria-labelledby="gor-sa-har">
          <h2 id="gor-sa-har" className="text-2xl mb-4">Gör så här</h2>
          <ol className="space-y-5">
            {r.steps.map((s) => (
              <li key={s.position} className="flex gap-4">
                <span className="font-display text-2xl text-accent w-8 shrink-0 leading-none pt-0.5">{s.position + 1}</span>
                <div>
                  <p className="leading-relaxed">{s.text}</p>
                  {s.timerSeconds ? (
                    <p className="mt-1 text-xs text-muted">⏱ {formatMinutes(Math.round(s.timerSeconds / 60))}</p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <footer className="mt-12 pt-6 border-t border-line text-sm text-muted space-y-3">
        {r.tags.length ? (
          <p className="flex flex-wrap gap-2">
            {r.tags.map((t) => (
              <Link key={t} href={`/recept?q=${encodeURIComponent(t)}`} className="rounded-full border border-line px-3 py-0.5 hover:bg-surface-2">
                {t}
              </Link>
            ))}
          </p>
        ) : null}
        <p>
          Källa:{" "}
          <a href={r.sourceUrl} rel="nofollow noopener" target="_blank" className="text-accent underline underline-offset-4">
            {r.source?.name ?? new URL(r.sourceUrl).hostname}
          </a>
          . {r.textStatus === "rewritten" ? "Texten är ReceptAPI:s egen omskrivning; " : "Endast faktauppgifter är hämtade; "}
          ingredienser och tider är faktauppgifter från källan.
        </p>
        <p>
          Hämta som JSON:{" "}
          <a href={`/api/v1/recipes/${r.slug}`} className="font-mono text-xs underline underline-offset-4">
            /api/v1/recipes/{r.slug}
          </a>
        </p>
      </footer>
    </article>
  );
}
