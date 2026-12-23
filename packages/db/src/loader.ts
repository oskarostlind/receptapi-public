/**
 * Shared upsert logic for ingredients and recipes.
 * Used by scripts/load.ts (local CLI) and apps/web/app/api/admin/import (HTTP).
 *
 * Designed for the Neon HTTP driver: every round trip is a full HTTPS request,
 * so everything is batched (multi-row INSERT ... ON CONFLICT, IN-list deletes).
 * No transactions are used (neon-http does not support them).
 */
import { inArray, or, sql } from "drizzle-orm";
import {
  ingredientAliases,
  ingredients,
  recipeIngredients,
  recipeSteps,
  recipes,
  removedRecipes,
  sources,
  type Allergen,
  type Difficulty,
  type IngredientCategory,
  type Nutrition,
  type TextStatus,
} from "../drizzle/schema";
import type { Db } from "./index";

export type IngredientJson = {
  slug: string;
  name_sv: string;
  category?: IngredientCategory;
  allergens?: Allergen[];
  default_unit?: string | null;
  density_g_per_dl?: number | null;
  livsmedelsverket_id?: string | null;
  aliases?: string[];
};

export type RecipeJson = {
  slug: string;
  title: string;
  description?: string;
  servings?: number;
  total_minutes?: number;
  active_minutes?: number | null;
  difficulty?: Difficulty;
  category?: string;
  cuisine?: string | null;
  tags?: string[];
  source: { name: string; url: string; base_url?: string; license_note?: string };
  text_status?: TextStatus;
  verified?: boolean;
  image_url?: string | null;
  ingredients: {
    raw_text: string;
    amount?: number | null;
    unit?: string | null;
    ingredient_slug?: string | null;
    note?: string | null;
    group?: string | null;
  }[];
  steps: { text: string; timer_seconds?: number | null }[];
  nutrition?: Nutrition | null;
};

export type SlugError = { slug: string; error: string };

export type IngredientResult = {
  ingredients: number;
  aliases: number;
  errors: SlugError[];
};

export type RecipeResult = {
  recipes: number;
  /** ingredient_slug refs that did not match any row in `ingredients`. */
  unmatched: number;
  errors: SlugError[];
  /** Recipes refused because their slug or source URL is in removed_recipes. */
  blocked: string[];
};

/** Max rows per INSERT statement (keeps well under Postgres' 65535 param cap). */
const ROW_CHUNK = 500;
/** Max recipes handled per upsert batch. */
const RECIPE_CHUNK = 50;

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// ---------------------------------------------------------------------------
// Ingredients
// ---------------------------------------------------------------------------

export async function upsertIngredients(db: Db, list: IngredientJson[]): Promise<IngredientResult> {
  const result: IngredientResult = { ingredients: 0, aliases: 0, errors: [] };

  // Validate + dedupe on slug (last wins) so one statement never touches a row twice.
  const bySlug = new Map<string, IngredientJson>();
  for (const ing of list) {
    if (!ing || typeof ing.slug !== "string" || !ing.slug.trim() || typeof ing.name_sv !== "string" || !ing.name_sv.trim()) {
      result.errors.push({ slug: String(ing?.slug ?? "?"), error: "missing slug/name_sv" });
      continue;
    }
    bySlug.set(ing.slug, ing);
  }

  const slugToId = new Map<string, number>();

  for (const batch of chunk([...bySlug.values()], ROW_CHUNK)) {
    try {
      const rows = await db
        .insert(ingredients)
        .values(
          batch.map((ing) => ({
            slug: ing.slug,
            nameSv: ing.name_sv,
            category: ing.category ?? "ovrigt",
            allergens: ing.allergens ?? [],
            defaultUnit: ing.default_unit ?? null,
            densityGPerDl: ing.density_g_per_dl != null ? String(ing.density_g_per_dl) : null,
            livsmedelsverketId: ing.livsmedelsverket_id ?? null,
          })),
        )
        .onConflictDoUpdate({
          target: ingredients.slug,
          set: {
            nameSv: sql`excluded.name_sv`,
            category: sql`excluded.category`,
            allergens: sql`excluded.allergens`,
            defaultUnit: sql`excluded.default_unit`,
            densityGPerDl: sql`excluded.density_g_per_dl`,
            livsmedelsverketId: sql`excluded.livsmedelsverket_id`,
          },
        })
        .returning({ id: ingredients.id, slug: ingredients.slug });
      for (const r of rows) slugToId.set(r.slug, r.id);
      result.ingredients += rows.length;
    } catch (e) {
      const msg = errMessage(e);
      for (const ing of batch) result.errors.push({ slug: ing.slug, error: msg });
    }
  }

  // Aliases: dedupe on lowercase alias (last wins).
  const aliasToIngredient = new Map<string, number>();
  for (const ing of bySlug.values()) {
    const id = slugToId.get(ing.slug);
    if (!id) continue;
    for (const alias of ing.aliases ?? []) {
      const a = String(alias).trim().toLowerCase();
      if (a) aliasToIngredient.set(a, id);
    }
  }

  for (const batch of chunk([...aliasToIngredient.entries()], ROW_CHUNK)) {
    try {
      await db
        .insert(ingredientAliases)
        .values(batch.map(([alias, ingredientId]) => ({ alias, ingredientId })))
        .onConflictDoUpdate({
          target: ingredientAliases.alias,
          set: { ingredientId: sql`excluded.ingredient_id` },
        });
      result.aliases += batch.length;
    } catch (e) {
      result.errors.push({ slug: "(aliases)", error: errMessage(e) });
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

function validateRecipe(r: RecipeJson): string | null {
  if (!r || typeof r !== "object") return "not an object";
  if (typeof r.slug !== "string" || !r.slug.trim()) return "missing slug";
  if (typeof r.title !== "string" || !r.title.trim()) return "missing title";
  if (!r.source || typeof r.source.url !== "string" || !r.source.url) return "missing source.url";
  if (typeof r.source.name !== "string" || !r.source.name) return "missing source.name";
  if (!Array.isArray(r.ingredients)) return "ingredients must be an array";
  if (!Array.isArray(r.steps)) return "steps must be an array";
  return null;
}

/** Resolves (and creates if missing) `sources` rows by name. Returns name -> id. */
async function resolveSources(db: Db, list: RecipeJson[]): Promise<Map<string, number>> {
  const wanted = new Map<string, RecipeJson["source"]>();
  for (const r of list) if (!wanted.has(r.source.name)) wanted.set(r.source.name, r.source);
  const out = new Map<string, number>();
  if (wanted.size === 0) return out;

  const existing = await db
    .select({ id: sources.id, name: sources.name })
    .from(sources)
    .where(inArray(sources.name, [...wanted.keys()]));
  for (const s of existing) out.set(s.name, s.id);

  const missing = [...wanted.values()].filter((s) => !out.has(s.name));
  if (missing.length) {
    const inserted = await db
      .insert(sources)
      .values(
        missing.map((src) => {
          let baseUrl = src.base_url ?? "";
          if (!baseUrl) {
            try {
              baseUrl = new URL(src.url).origin;
            } catch {
              baseUrl = src.url;
            }
          }
          return { name: src.name, baseUrl, licenseNote: src.license_note ?? null };
        }),
      )
      .returning({ id: sources.id, name: sources.name });
    for (const s of inserted) out.set(s.name, s.id);
  }
  return out;
}

/** Looks up ingredient ids for every ingredient_slug referenced. */
async function resolveIngredientSlugs(db: Db, list: RecipeJson[]): Promise<Map<string, number>> {
  const slugs = new Set<string>();
  for (const r of list) for (const ri of r.ingredients) if (ri.ingredient_slug) slugs.add(ri.ingredient_slug);
  const out = new Map<string, number>();
  if (slugs.size === 0) return out;
  for (const batch of chunk([...slugs], 1000)) {
    const rows = await db.select({ id: ingredients.id, slug: ingredients.slug }).from(ingredients).where(inArray(ingredients.slug, batch));
    for (const row of rows) out.set(row.slug, row.id);
  }
  return out;
}

export async function upsertRecipes(db: Db, list: RecipeJson[]): Promise<RecipeResult> {
  const result: RecipeResult = { recipes: 0, unmatched: 0, errors: [], blocked: [] };

  // Validate + dedupe on slug (last wins).
  const bySlug = new Map<string, RecipeJson>();
  for (const r of list) {
    const err = validateRecipe(r);
    if (err) {
      result.errors.push({ slug: String((r as { slug?: unknown })?.slug ?? "?"), error: err });
      continue;
    }
    bySlug.set(r.slug, r);
  }
  let valid = [...bySlug.values()];
  if (valid.length === 0) return result;

  // Never bring back a recipe that was removed (source request, rights, …).
  try {
    const removedSlugs = new Set<string>();
    const removedUrls = new Set<string>();
    for (const batch of chunk(valid, 1000)) {
      const rows = await db
        .select({ slug: removedRecipes.slug, sourceUrl: removedRecipes.sourceUrl })
        .from(removedRecipes)
        .where(or(inArray(removedRecipes.slug, batch.map((r) => r.slug)), inArray(removedRecipes.sourceUrl, batch.map((r) => r.source.url))));
      for (const row of rows) {
        removedSlugs.add(row.slug);
        if (row.sourceUrl) removedUrls.add(row.sourceUrl);
      }
    }
    if (removedSlugs.size || removedUrls.size) {
      valid = valid.filter((r) => {
        const hit = removedSlugs.has(r.slug) || removedUrls.has(r.source.url);
        if (hit) result.blocked.push(r.slug);
        return !hit;
      });
      if (valid.length === 0) return result;
    }
  } catch (e) {
    // Table missing (migration 0007 not applied yet) means nothing has been
    // removed, so importing without the check is safe.
    console.warn(`[loader] removed_recipes check skipped: ${errMessage(e)}`);
  }

  let sourceIds: Map<string, number>;
  let ingredientIds: Map<string, number>;
  try {
    [sourceIds, ingredientIds] = await Promise.all([resolveSources(db, valid), resolveIngredientSlugs(db, valid)]);
  } catch (e) {
    const msg = `resolving sources/ingredients: ${errMessage(e)}`;
    for (const r of valid) result.errors.push({ slug: r.slug, error: msg });
    return result;
  }

  for (const batch of chunk(valid, RECIPE_CHUNK)) {
    let idBySlug: Map<string, number>;
    try {
      const now = new Date();
      const rows = await db
        .insert(recipes)
        .values(
          batch.map((r) => ({
            slug: r.slug,
            title: r.title,
            description: r.description ?? "",
            servings: r.servings ?? 4,
            totalMinutes: r.total_minutes ?? 0,
            activeMinutes: r.active_minutes ?? null,
            difficulty: r.difficulty ?? "medel",
            category: r.category ?? "ovrigt",
            cuisine: r.cuisine ?? null,
            tags: r.tags ?? [],
            sourceId: sourceIds.get(r.source.name) ?? null,
            sourceUrl: r.source.url,
            textStatus: r.text_status ?? "rewritten",
            verified: r.verified ?? false,
            imageUrl: r.image_url ?? null,
            nutrition: r.nutrition ?? null,
            updatedAt: now,
          })),
        )
        .onConflictDoUpdate({
          target: recipes.slug,
          set: {
            title: sql`excluded.title`,
            description: sql`excluded.description`,
            servings: sql`excluded.servings`,
            totalMinutes: sql`excluded.total_minutes`,
            activeMinutes: sql`excluded.active_minutes`,
            difficulty: sql`excluded.difficulty`,
            category: sql`excluded.category`,
            cuisine: sql`excluded.cuisine`,
            tags: sql`excluded.tags`,
            sourceId: sql`excluded.source_id`,
            sourceUrl: sql`excluded.source_url`,
            textStatus: sql`excluded.text_status`,
            verified: sql`excluded.verified`,
            imageUrl: sql`excluded.image_url`,
            nutrition: sql`excluded.nutrition`,
            updatedAt: sql`excluded.updated_at`,
          },
        })
        .returning({ id: recipes.id, slug: recipes.slug });
      idBySlug = new Map(rows.map((r) => [r.slug, r.id]));
    } catch (e) {
      const msg = errMessage(e);
      for (const r of batch) result.errors.push({ slug: r.slug, error: msg });
      continue;
    }

    const ids = [...idBySlug.values()];
    const ingRows: (typeof recipeIngredients.$inferInsert)[] = [];
    const stepRows: (typeof recipeSteps.$inferInsert)[] = [];
    for (const r of batch) {
      const recipeId = idBySlug.get(r.slug);
      if (!recipeId) {
        result.errors.push({ slug: r.slug, error: "upsert returned no id" });
        continue;
      }
      r.ingredients.forEach((ri, i) => {
        const ingId = ri.ingredient_slug ? ingredientIds.get(ri.ingredient_slug) ?? null : null;
        if (ri.ingredient_slug && !ingId) result.unmatched++;
        ingRows.push({
          recipeId,
          ingredientId: ingId,
          position: i,
          rawText: ri.raw_text ?? "",
          amount: ri.amount != null ? String(ri.amount) : null,
          unit: ri.unit ?? null,
          note: ri.note ?? null,
          groupName: ri.group ?? null,
        });
      });
      r.steps.forEach((s, i) => {
        stepRows.push({ recipeId, position: i, text: s.text ?? "", timerSeconds: s.timer_seconds ?? null });
      });
    }

    try {
      // Delete-then-insert children for the whole batch.
      await db.delete(recipeIngredients).where(inArray(recipeIngredients.recipeId, ids));
      await db.delete(recipeSteps).where(inArray(recipeSteps.recipeId, ids));
      for (const c of chunk(ingRows, ROW_CHUNK)) await db.insert(recipeIngredients).values(c);
      for (const c of chunk(stepRows, ROW_CHUNK)) await db.insert(recipeSteps).values(c);
      result.recipes += ids.length;
    } catch (e) {
      const msg = `children: ${errMessage(e)}`;
      for (const slug of idBySlug.keys()) result.errors.push({ slug, error: msg });
    }
  }

  return result;
}
