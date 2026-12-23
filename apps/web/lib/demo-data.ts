/**
 * Data for API demo mode (keyless calls from outside ANON_COUNTRIES), read only
 * from Vercel's data cache. A demo call reaches Postgres only when one of these
 * entries is (re)filled: the demo sample at most once a day or after an import
 * touched it, the ingredient list once a day, the removed list once an hour.
 */
import { asc } from "drizzle-orm";
import { getDb, hasDatabase, removedRecipes } from "@receptapi/db";
import { DAY, TAG, cachedCall, getIngredientBySlug, listAllIngredients, reviveListItem, reviveRecipe, toDate } from "./cached-queries";
import { filterDemoRecipes, filterIngredients, filterRemoved, type DemoRecipe, type RemovedRow } from "./demo";
import { getRecipeBySlug, listRecipes, type RecipeFilters, type RecipeFull } from "./queries";
import { DEMO_SLUGS } from "./site";

/** The demo sample: list rows in DB order (title) + full recipes. ~12 recipes, well under 2 MB. */
async function demoSample(): Promise<DemoRecipe[]> {
  const rows = await cachedCall(
    ["demo-sample", DEMO_SLUGS.join(",")],
    [TAG.recipes, TAG.demo, ...DEMO_SLUGS.map(TAG.recipe)],
    DAY,
    async () => {
      const { items } = await listRecipes({ slugs: DEMO_SLUGS, limit: 100 });
      const full = await Promise.all(items.map((i) => getRecipeBySlug(i.slug)));
      return items.map((item, n) => ({ item, full: full[n] }));
    },
  );
  return rows.map((r) => ({ item: reviveListItem(r.item), full: r.full ? reviveRecipe(r.full) : null }));
}

/** listRecipes() for demo mode: filtering and paging in memory over the cached sample. */
export async function demoListRecipes(f: RecipeFilters) {
  return filterDemoRecipes(await demoSample(), f);
}

/** One demo recipe (caller has already checked that slug is in DEMO_SLUGS). */
export async function demoRecipe(slug: string): Promise<RecipeFull | null> {
  return (await demoSample()).find((r) => r.item.slug === slug)?.full ?? null;
}

/** listIngredients() for demo mode: search and paging in memory over the cached full list. */
export async function demoListIngredients(q: string | undefined, limit: number, offset: number) {
  return filterIngredients(await listAllIngredients(), q, limit, offset);
}

/**
 * getIngredientBySlug() for demo mode. Slugs missing from the cached list are
 * 404 without a query; known slugs come from the per-ingredient cache
 * (shared with /ingredienser/<slug>, refilled at most once a week per slug).
 */
export async function demoIngredient(slug: string) {
  const all = await listAllIngredients();
  if (!all.some((i) => i.slug === slug)) return null;
  return getIngredientBySlug(slug);
}

/** All of removed_recipes, oldest first (same order as the live query). Throws on DB error. */
async function removedList(): Promise<RemovedRow[]> {
  if (!hasDatabase()) return [];
  const rows = await cachedCall(["removed-all"], [TAG.removed], 3600, () =>
    getDb()
      .select({ slug: removedRecipes.slug, title: removedRecipes.title, reason: removedRecipes.reason, removedAt: removedRecipes.removedAt })
      .from(removedRecipes)
      .orderBy(asc(removedRecipes.removedAt), asc(removedRecipes.id)),
  );
  return rows.map((r) => ({ ...r, removedAt: toDate(r.removedAt)! }));
}

/** GET /recipes/removed for demo mode. Throws on DB error (route answers 503 as before). */
export async function demoRemoved(since: Date | undefined, limit: number, offset: number) {
  return filterRemoved(await removedList(), since, limit, offset);
}

/** removed_recipes lookup for the 410 answer in demo mode; null on error, like findRemoved(). */
export async function demoFindRemoved(slug: string): Promise<{ removedAt: Date; reason: string } | null> {
  try {
    const row = (await removedList()).find((r) => r.slug === slug);
    return row ? { removedAt: row.removedAt, reason: row.reason } : null;
  } catch (e) {
    console.error("[recipes/slug] removed_recipes lookup failed", e);
    return null;
  }
}
