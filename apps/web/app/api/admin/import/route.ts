/**
 * POST /api/admin/import
 * Header: authorization: Bearer <ADMIN_TOKEN>
 * Body:   { ingredients?: IngredientJson[], recipes?: RecipeJson[] }
 *         (same shapes as data/final – see packages/db/FORMAT.md)
 *
 * Upserts in batches via @receptapi/db/loader. Max 100 recipes and 2000
 * ingredients per call; the client chunks.
 *
 * Returns {
 *   ingredients: { received, upserted, aliases, errors: [{slug, error}] },
 *   recipes:     { received, upserted, unmatched, errors: [{slug, error}] },
 *   ms
 * }
 */
import { inArray } from "drizzle-orm";
import { getDb, hasDatabase, ingredients as ingredientsTable, type Db } from "@receptapi/db";
import { upsertIngredients, upsertRecipes, type IngredientJson, type RecipeJson } from "@receptapi/db/loader";
import { NextResponse } from "next/server";
import { TAG } from "@/lib/cached-queries";
import { revalidateListingPages, revalidateRecipes } from "@/lib/revalidate";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_RECIPES = 100;
const MAX_INGREDIENTS = 2000;

type Body = { ingredients?: IngredientJson[]; recipes?: RecipeJson[] };

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Body måste vara ett objekt" }, { status: 400 });
  }
  const ingredientsIn = body.ingredients ?? [];
  const recipesIn = body.recipes ?? [];
  if (!Array.isArray(ingredientsIn) || !Array.isArray(recipesIn)) {
    return NextResponse.json({ error: "ingredients/recipes måste vara arrayer" }, { status: 400 });
  }
  if (recipesIn.length > MAX_RECIPES) {
    return NextResponse.json({ error: `Max ${MAX_RECIPES} recept per anrop` }, { status: 413 });
  }
  if (ingredientsIn.length > MAX_INGREDIENTS) {
    return NextResponse.json({ error: `Max ${MAX_INGREDIENTS} ingredienser per anrop` }, { status: 413 });
  }
  if (ingredientsIn.length === 0 && recipesIn.length === 0) {
    return NextResponse.json({ error: "Inget att importera" }, { status: 400 });
  }

  const started = Date.now();
  const db = getDb();

  const ingredients = { received: ingredientsIn.length, upserted: 0, aliases: 0, errors: [] as { slug: string; error: string }[] };
  const recipes = { received: recipesIn.length, upserted: 0, unmatched: 0, blocked: [] as string[], errors: [] as { slug: string; error: string }[] };

  // Recipes embed ingredient name/category/allergens and are cached without a
  // time limit, so find out before the upsert whether any of those change.
  const ingredientsChanged = ingredientsIn.length ? await embeddedIngredientFieldsChange(db, ingredientsIn) : false;

  try {
    if (ingredientsIn.length) {
      const r = await upsertIngredients(db, ingredientsIn);
      ingredients.upserted = r.ingredients;
      ingredients.aliases = r.aliases;
      ingredients.errors = r.errors;
    }
    if (recipesIn.length) {
      const r = await upsertRecipes(db, recipesIn);
      recipes.upserted = r.recipes;
      recipes.unmatched = r.unmatched;
      recipes.errors = r.errors;
      recipes.blocked = r.blocked;
    }
  } catch (e) {
    return NextResponse.json(
      { ingredients, recipes, ms: Date.now() - started, error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }

  const hasErrors = ingredients.errors.length > 0 || recipes.errors.length > 0;
  const revalidated = revalidateListingPages();
  // Every recipe in the call that may have been written (blocked ones never are;
  // ones that failed half-way may be partly written, so they are included).
  const blocked = new Set(recipes.blocked);
  const touched = recipesIn
    .map((r) => (r && typeof r.slug === "string" ? r.slug : ""))
    .filter((s) => s && !blocked.has(s));
  const tags = revalidateRecipes(touched, ingredientsChanged ? [TAG.recipesAll] : []);
  return NextResponse.json(
    { ingredients, recipes, revalidated: [...revalidated, ...tags.paths], revalidated_tags: tags.tags, ms: Date.now() - started },
    { status: hasErrors ? 207 : 200 },
  );
}

/**
 * True if the upsert would change name_sv, category or allergens of an existing
 * ingredient (fields copied into every cached recipe). New ingredients don't
 * count: existing recipes are not linked to them. On error: true (safe side).
 */
async function embeddedIngredientFieldsChange(db: Db, list: IngredientJson[]): Promise<boolean> {
  try {
    const incoming = new Map<string, IngredientJson>();
    for (const ing of list) if (ing && typeof ing.slug === "string" && ing.slug.trim()) incoming.set(ing.slug, ing);
    const slugs = [...incoming.keys()];
    for (let i = 0; i < slugs.length; i += 1000) {
      const rows = await db
        .select({ slug: ingredientsTable.slug, nameSv: ingredientsTable.nameSv, category: ingredientsTable.category, allergens: ingredientsTable.allergens })
        .from(ingredientsTable)
        .where(inArray(ingredientsTable.slug, slugs.slice(i, i + 1000)));
      for (const row of rows) {
        const next = incoming.get(row.slug)!;
        if (
          row.nameSv !== next.name_sv ||
          row.category !== (next.category ?? "ovrigt") ||
          JSON.stringify(row.allergens ?? []) !== JSON.stringify(next.allergens ?? [])
        ) {
          return true;
        }
      }
    }
    return false;
  } catch (e) {
    console.error("[admin/import] ingredient diff failed", e instanceof Error ? e.message : e);
    return true;
  }
}
