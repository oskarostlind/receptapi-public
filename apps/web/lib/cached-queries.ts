/**
 * Cached reads for the public pages, text files and the API demo mode.
 *
 * Why: Neon autosuspends after 5 min idle. Vercel's data cache (unstable_cache)
 * survives new deployments, the ISR page cache does not, so the *data* is
 * cached here and invalidated with tags when it changes (lib/revalidate.ts,
 * /api/admin/*). A page view only reaches Postgres the first time a piece of
 * data is fetched, after its tag was invalidated, or when a 24 h / 7 d safety
 * net expires (stale-while-revalidate: the stale copy is served meanwhile).
 *
 * Tags:
 *  - recipe:<slug> + recipes-all  one recipe (no time limit)
 *  - ingredient:<slug> + ingredients  one ingredient and its recipe list (7 days)
 *  - recipes / ingredients  lists, counters, sitemap slugs (24 h safety net)
 *  - demo / removed  API demo copies (lib/demo-data.ts)
 *
 * unstable_cache stores JSON, so Date fields come back as strings; every reader
 * here turns them back into Date objects so callers see the same types as the
 * live queries in lib/queries.ts. API routes for keyed / Nordic callers keep
 * using lib/queries.ts directly.
 *
 * Not-found (null) is never written to the data cache (new recipes must show up);
 * a short per-instance memory note limits repeated lookups of the same missing slug.
 *
 * Note: unstable_cache keys include the compiled source of the cached callback.
 * A deploy that changes this module's compiled output starts with fresh keys.
 */
import { unstable_cache } from "next/cache";
import { hasDatabase } from "@receptapi/db";
import * as q from "./queries";
import type { RecipeFilters, RecipeFull, RecipeListItem } from "./queries";

export const DAY = 86_400;
export const WEEK = 7 * DAY;

export const TAG = {
  recipes: "recipes",
  recipesAll: "recipes-all",
  ingredients: "ingredients",
  demo: "demo",
  removed: "removed",
  recipe: (slug: string) => `recipe:${slug}`,
  ingredient: (slug: string) => `ingredient:${slug}`,
} as const;

/** Sitemap slugs are cached in chunks so no entry gets near the 2 MB item limit. */
export const SLUG_CHUNK = 5000;

/**
 * Runs fn through the data cache. Without DATABASE_URL (local builds) the cache
 * is bypassed so empty results are never stored.
 */
export function cachedCall<R>(keyParts: string[], tags: string[], revalidate: number | false, fn: () => Promise<R>): Promise<R> {
  if (!hasDatabase()) return fn();
  return unstable_cache(fn, keyParts, { tags, revalidate })();
}

// ---- Date revival ---------------------------------------------------------

export function toDate(v: Date | string | null | undefined): Date | null {
  if (v == null) return null;
  return v instanceof Date ? v : new Date(v);
}

export function reviveListItem<T extends RecipeListItem>(r: T): T {
  return { ...r, updatedAt: toDate(r.updatedAt)!, imageCreatedAt: toDate(r.imageCreatedAt) };
}

export function reviveRecipe(r: RecipeFull): RecipeFull {
  return {
    ...r,
    createdAt: toDate(r.createdAt)!,
    updatedAt: toDate(r.updatedAt)!,
    imageCreatedAt: toDate(r.imageCreatedAt),
  };
}

// ---- Not-found handling ---------------------------------------------------

class NotFound extends Error {}

const MISS_TTL_MS = 5 * 60_000;
const MISS_MAX = 5000;
const misses = new Map<string, number>();

/**
 * Calls run (which throws NotFound instead of returning null, so nothing is
 * cached for a miss) and maps NotFound to null. A miss is remembered in memory
 * for 5 minutes per function instance.
 */
async function nullable<T>(missKey: string, run: () => Promise<T>): Promise<T | null> {
  const until = misses.get(missKey);
  if (until !== undefined) {
    if (until > Date.now()) return null;
    misses.delete(missKey);
  }
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof NotFound)) throw e;
    if (misses.size >= MISS_MAX) misses.clear();
    misses.set(missKey, Date.now() + MISS_TTL_MS);
    return null;
  }
}

// ---- Recipes --------------------------------------------------------------

export async function getRecipeBySlug(slug: string): Promise<RecipeFull | null> {
  const r = await nullable(`recipe:${slug}`, () =>
    cachedCall(["recipe", slug], [TAG.recipe(slug), TAG.recipesAll], false, async () => {
      const row = await q.getRecipeBySlug(slug);
      if (!row) throw new NotFound();
      return row;
    }),
  );
  return r ? reviveRecipe(r) : null;
}

/** listRecipes for /recept and the home page (24 h safety net, tag "recipes"). */
export async function listRecipes(f: RecipeFilters = {}): Promise<{ items: RecipeListItem[]; total: number }> {
  const key = JSON.stringify([f.q ?? null, f.category ?? null, f.tag ?? null, f.ingredient ?? null, f.hasImage ?? null, f.limit ?? null, f.offset ?? null]);
  const tags = f.ingredient ? [TAG.recipes, TAG.ingredient(f.ingredient), TAG.ingredients] : [TAG.recipes];
  const res = await cachedCall(["recipes-list", key], tags, DAY, () => q.listRecipes({ ...f, slugs: undefined }));
  return { items: res.items.map(reviveListItem), total: res.total };
}

/** Recipes using one ingredient (ingredient page). Tag ingredient:<slug>, 7 days. */
export async function listRecipesForIngredient(slug: string, limit: number, offset: number): Promise<{ items: RecipeListItem[]; total: number }> {
  const res = await cachedCall(["ingredient-recipes", slug, String(limit), String(offset)], [TAG.ingredient(slug), TAG.ingredients], WEEK, () =>
    q.listRecipes({ ingredient: slug, limit, offset }),
  );
  return { items: res.items.map(reviveListItem), total: res.total };
}

export function listCategories(): Promise<{ category: string; count: number }[]> {
  return cachedCall(["categories"], [TAG.recipes], DAY, () => q.listCategories());
}

export function recipeCount(): Promise<number> {
  return cachedCall(["recipe-count"], [TAG.recipes], DAY, () => q.recipeCount());
}

export async function imageCoverage(): Promise<{ withImage: number; total: number }> {
  // imageCoverage() swallows DB errors and returns zeros; don't keep that for a day.
  try {
    return await cachedCall(["image-coverage"], [TAG.recipes], DAY, async () => {
      const r = await q.imageCoverage();
      if (r.total === 0) throw new NotFound();
      return r;
    });
  } catch (e) {
    if (e instanceof NotFound) return { withImage: 0, total: 0 };
    throw e;
  }
}

/** One chunk (SLUG_CHUNK rows, by id) of recipe slugs for the sitemap / static params. */
export async function listRecipeSlugChunk(chunk: number): Promise<{ slug: string; updatedAt: Date }[]> {
  const rows = await cachedCall(["recipe-slugs", String(SLUG_CHUNK), String(chunk)], [TAG.recipes], DAY, () =>
    q.listRecipeSlugs(SLUG_CHUNK, chunk * SLUG_CHUNK),
  );
  return rows.map((r) => ({ slug: r.slug, updatedAt: toDate(r.updatedAt)! }));
}

/** Up to `max` recipe slugs, read chunk by chunk (same order as listRecipeSlugs). */
export async function listRecipeSlugs(max = 20_000): Promise<{ slug: string; updatedAt: Date }[]> {
  const out: { slug: string; updatedAt: Date }[] = [];
  for (let c = 0; out.length < max; c++) {
    const rows = await listRecipeSlugChunk(c);
    out.push(...rows);
    if (rows.length < SLUG_CHUNK) break;
  }
  return out.slice(0, max);
}

// ---- Ingredients ----------------------------------------------------------

export function listIngredientSlugs(): Promise<string[]> {
  return cachedCall(["ingredient-slugs"], [TAG.ingredients], DAY, () => q.listIngredientSlugs());
}

export function popularIngredients(limit = 60): Promise<{ slug: string; nameSv: string; count: number }[]> {
  return cachedCall(["popular-ingredients", String(limit)], [TAG.ingredients, TAG.recipes], DAY, () => q.popularIngredients(limit));
}

export function getIngredientBySlug(slug: string): ReturnType<typeof q.getIngredientBySlug> {
  return nullable(`ingredient:${slug}`, () =>
    cachedCall(["ingredient", slug], [TAG.ingredient(slug), TAG.ingredients], WEEK, async () => {
      const row = await q.getIngredientBySlug(slug);
      if (!row) throw new NotFound();
      return row;
    }),
  );
}

/** Every ingredient (demo mode filters and pages in memory). ~0.5 MB JSON for ~1 900 rows. */
export function listAllIngredients(): ReturnType<typeof q.listAllIngredients> {
  return cachedCall(["all-ingredients"], [TAG.ingredients], DAY, () => q.listAllIngredients());
}
