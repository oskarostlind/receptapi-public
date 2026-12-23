import { revalidatePath, revalidateTag } from "next/cache";
import { TAG } from "./cached-queries";
import { DEMO_SLUGS } from "./site";

export const LISTING_PATHS = ["/", "/recept", "/ingredienser", "/sitemap.xml", "/llms.txt", "/llms-full.txt"];

/** Purge ISR cache for listing pages after data changes. Safe to call from route handlers. */
export function revalidateListingPages(paths: string[] = LISTING_PATHS): string[] {
  const done: string[] = [];
  for (const p of paths) {
    try {
      revalidatePath(p);
      done.push(p);
    } catch (err) {
      console.error("revalidatePath failed", p, err);
    }
  }
  return done;
}

/** Invalidate data-cache tags (lib/cached-queries.ts). Returns the tags that were accepted. */
export function revalidateTags(tags: string[]): string[] {
  const done: string[] = [];
  for (const t of new Set(tags)) {
    try {
      revalidateTag(t);
      done.push(t);
    } catch (err) {
      console.error("revalidateTag failed", t, err);
    }
  }
  return done;
}

/**
 * After recipes were created, changed or removed: their own cache entries and
 * pages (recipe:<slug>, /recept/<slug>), the lists and counters ("recipes"),
 * ingredient pages (recipe counts, "ingredients"), the API demo copy if a demo
 * recipe is among them, plus any extra tags (e.g. "removed"). Never all recipe
 * pages at once.
 */
export function revalidateRecipes(slugs: string[], extraTags: string[] = []): { tags: string[]; paths: string[] } {
  const unique = [...new Set(slugs)];
  const tags = [TAG.recipes, TAG.ingredients, ...unique.map(TAG.recipe), ...extraTags];
  if (unique.some((s) => (DEMO_SLUGS as readonly string[]).includes(s))) tags.push(TAG.demo);
  const paths = revalidateListingPages(unique.map((s) => `/recept/${s}`));
  return { tags: revalidateTags(tags), paths };
}
