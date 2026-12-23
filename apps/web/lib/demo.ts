/**
 * API demo mode without the database: an in-memory daily limit per IP and
 * in-memory filtering/paging over the cached demo sample. Pure functions only
 * (no next/*, no DB) so they can be unit tested; see demo.test.ts.
 */
import type { Ingredient } from "@receptapi/db";
import type { RecipeFilters, RecipeFull, RecipeListItem } from "./queries";

/**
 * Demo calls per IP and UTC day, counted in this function instance's memory.
 *
 * Deliberately best effort: Vercel runs several instances and recycles them, so
 * a caller can get more than `limit` calls a day. That is acceptable for a
 * dozen sample recipes; what matters is that a demo call never touches Postgres.
 * The map is cleared at the day boundary and capped at `maxEntries` (oldest
 * entry evicted first) so it cannot grow without bound.
 */
export class DemoLimiter {
  private day = "";
  private readonly counts = new Map<string, number>();

  constructor(
    readonly limit: number,
    readonly maxEntries = 20_000,
  ) {}

  /** Counts one call. used = calls so far today including this one (like api_usage count + rejected). */
  hit(ip: string, day: string): { accepted: boolean; used: number } {
    if (day !== this.day) {
      this.day = day;
      this.counts.clear();
    }
    const prev = this.counts.get(ip);
    if (prev === undefined && this.counts.size >= this.maxEntries) {
      const oldest = this.counts.keys().next().value;
      if (oldest !== undefined) this.counts.delete(oldest);
    }
    const used = (prev ?? 0) + 1;
    this.counts.set(ip, used);
    return { accepted: used <= this.limit, used };
  }

  get size(): number {
    return this.counts.size;
  }
}

/** One demo recipe: the list row (DB order by title) plus the full recipe for q/ingredient matching. */
export type DemoRecipe = { item: RecipeListItem; full: RecipeFull | null };

function clampPaging(limit: number | undefined, offset: number | undefined, defLimit: number, maxLimit: number) {
  return {
    limit: Math.min(Math.max(limit ?? defLimit, 1), maxLimit),
    offset: Math.max(offset ?? 0, 0),
  };
}

const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();

/**
 * In-memory version of queries.listRecipes() over the demo sample. Same
 * semantics as the SQL: category equal, tag = ANY(tags), has_image on image_key,
 * q = case-insensitive substring of title, description, a tag or an ingredient
 * line (raw_text), ingredient = ingredient slug used by the recipe. Keeps the
 * input order (the DB's ORDER BY title) and clamps limit 1–100 like listRecipes.
 */
export function filterDemoRecipes(all: readonly DemoRecipe[], f: RecipeFilters): { items: RecipeListItem[]; total: number } {
  const needle = f.q ? lc(f.q) : null;
  const matched = all.filter(({ item, full }) => {
    if (f.category && item.category !== f.category) return false;
    if (f.tag && !(item.tags ?? []).includes(f.tag)) return false;
    if (f.hasImage === true && item.imageKey == null) return false;
    if (f.hasImage === false && item.imageKey != null) return false;
    if (f.ingredient && !(full?.ingredients ?? []).some((i) => i.ingredient?.slug === f.ingredient)) return false;
    if (needle) {
      const hit =
        lc(item.title).includes(needle) ||
        lc(item.description).includes(needle) ||
        (item.tags ?? []).some((t) => lc(t).includes(needle)) ||
        (full?.ingredients ?? []).some((i) => lc(i.rawText).includes(needle));
      if (!hit) return false;
    }
    return true;
  });
  const { limit, offset } = clampPaging(f.limit, f.offset, 48, 100);
  return { items: matched.slice(offset, offset + limit).map((r) => r.item), total: matched.length };
}

export type IngredientRow = Ingredient & { aliases: string[]; recipeCount: number };

/**
 * In-memory version of queries.listIngredients(): q = case-insensitive substring
 * of name_sv or an alias; input order kept (ORDER BY name_sv); limit max 100.
 */
export function filterIngredients(all: readonly IngredientRow[], q: string | undefined, limit = 100, offset = 0): { items: IngredientRow[]; total: number } {
  const needle = q ? lc(q) : null;
  const matched = needle ? all.filter((i) => lc(i.nameSv).includes(needle) || i.aliases.some((a) => lc(a).includes(needle))) : [...all];
  const lim = Math.min(limit, 100);
  const off = Math.max(offset, 0);
  return { items: matched.slice(off, off + lim), total: matched.length };
}

export type RemovedRow = { slug: string; title: string | null; reason: string; removedAt: Date };

/** In-memory version of the /recipes/removed query: removed_at > since, input order kept (removed_at, id). */
export function filterRemoved(all: readonly RemovedRow[], since: Date | undefined, limit: number, offset: number): { rows: RemovedRow[]; total: number } {
  const matched = since ? all.filter((r) => r.removedAt.getTime() > since.getTime()) : [...all];
  return { rows: matched.slice(offset, offset + limit), total: matched.length };
}
