/**
 * All database reads used by pages and API routes.
 * Every function is safe to call without DATABASE_URL: it returns empty data.
 */
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  isNotNull,
  isNull,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  getDb,
  hasDatabase,
  ingredientAliases,
  ingredients,
  recipeIngredients,
  recipeSteps,
  recipes,
  sources,
  type Ingredient,
  type Recipe,
  type RecipeIngredient,
  type RecipeStep,
  type Source,
} from "@receptapi/db";

export type RecipeListItem = Pick<
  Recipe,
  | "id"
  | "slug"
  | "title"
  | "description"
  | "servings"
  | "totalMinutes"
  | "difficulty"
  | "category"
  | "cuisine"
  | "tags"
  | "imageUrl"
  | "imageKey"
  | "imageWidth"
  | "imageHeight"
  | "imageCreatedAt"
  | "updatedAt"
>;

export type RecipeFull = Recipe & {
  source: Pick<Source, "name" | "baseUrl"> | null;
  ingredients: (RecipeIngredient & {
    ingredient: Pick<Ingredient, "slug" | "nameSv" | "category" | "allergens"> | null;
  })[];
  steps: RecipeStep[];
  allergens: string[];
};

export type RecipeFilters = {
  q?: string;
  category?: string;
  tag?: string;
  ingredient?: string;
  /** true = bara recept med bild, false = bara utan. */
  hasImage?: boolean;
  /** Restrict to these slugs (demo mode). */
  slugs?: readonly string[];
  limit?: number;
  offset?: number;
};

const listColumns = {
  id: recipes.id,
  slug: recipes.slug,
  title: recipes.title,
  description: recipes.description,
  servings: recipes.servings,
  totalMinutes: recipes.totalMinutes,
  difficulty: recipes.difficulty,
  category: recipes.category,
  cuisine: recipes.cuisine,
  tags: recipes.tags,
  imageUrl: recipes.imageUrl,
  imageKey: recipes.imageKey,
  imageWidth: recipes.imageWidth,
  imageHeight: recipes.imageHeight,
  imageCreatedAt: recipes.imageCreatedAt,
  updatedAt: recipes.updatedAt,
};

function escapeLike(s: string): string {
  return s.replace(/[%_\\]/g, (c) => `\\${c}`);
}

function buildWhere(f: RecipeFilters): SQL | undefined {
  const conds: SQL[] = [];
  if (f.slugs) conds.push(inArray(recipes.slug, [...f.slugs]));
  if (f.category) conds.push(eq(recipes.category, f.category));
  if (f.tag) conds.push(sql`${f.tag} = ANY(${recipes.tags})`);
  if (f.hasImage === true) conds.push(isNotNull(recipes.imageKey));
  if (f.hasImage === false) conds.push(isNull(recipes.imageKey));
  if (f.q) {
    const pat = `%${escapeLike(f.q)}%`;
    conds.push(
      or(
        ilike(recipes.title, pat),
        ilike(recipes.description, pat),
        sql`EXISTS (SELECT 1 FROM unnest(${recipes.tags}) t WHERE t ILIKE ${pat})`,
        exists(
          getDb()
            .select({ one: sql`1` })
            .from(recipeIngredients)
            .where(and(eq(recipeIngredients.recipeId, recipes.id), ilike(recipeIngredients.rawText, pat))),
        ),
      )!,
    );
  }
  if (f.ingredient) {
    conds.push(
      exists(
        getDb()
          .select({ one: sql`1` })
          .from(recipeIngredients)
          .innerJoin(ingredients, eq(ingredients.id, recipeIngredients.ingredientId))
          .where(and(eq(recipeIngredients.recipeId, recipes.id), eq(ingredients.slug, f.ingredient))),
      ),
    );
  }
  return conds.length ? and(...conds) : undefined;
}

export async function listRecipes(f: RecipeFilters = {}): Promise<{ items: RecipeListItem[]; total: number }> {
  if (!hasDatabase()) return { items: [], total: 0 };
  const db = getDb();
  const limit = Math.min(Math.max(f.limit ?? 48, 1), 100);
  const offset = Math.max(f.offset ?? 0, 0);
  const where = buildWhere(f);
  const [items, [{ total }]] = await Promise.all([
    db.select(listColumns).from(recipes).where(where).orderBy(asc(recipes.title)).limit(limit).offset(offset),
    db.select({ total: count() }).from(recipes).where(where),
  ]);
  return { items, total };
}

export async function listCategories(): Promise<{ category: string; count: number }[]> {
  if (!hasDatabase()) return [];
  const db = getDb();
  const rows = await db
    .select({ category: recipes.category, count: count() })
    .from(recipes)
    .groupBy(recipes.category)
    .orderBy(desc(count()));
  return rows;
}

export async function getRecipeBySlug(slug: string): Promise<RecipeFull | null> {
  if (!hasDatabase()) return null;
  const db = getDb();
  const [row] = await db
    .select({ recipe: recipes, source: { name: sources.name, baseUrl: sources.baseUrl } })
    .from(recipes)
    .leftJoin(sources, eq(sources.id, recipes.sourceId))
    .where(eq(recipes.slug, slug))
    .limit(1);
  if (!row) return null;

  const [ings, steps] = await Promise.all([
    db
      .select({
        ri: recipeIngredients,
        ingredient: {
          slug: ingredients.slug,
          nameSv: ingredients.nameSv,
          category: ingredients.category,
          allergens: ingredients.allergens,
        },
      })
      .from(recipeIngredients)
      .leftJoin(ingredients, eq(ingredients.id, recipeIngredients.ingredientId))
      .where(eq(recipeIngredients.recipeId, row.recipe.id))
      .orderBy(asc(recipeIngredients.position)),
    db
      .select()
      .from(recipeSteps)
      .where(eq(recipeSteps.recipeId, row.recipe.id))
      .orderBy(asc(recipeSteps.position)),
  ]);

  const allergens = Array.from(
    new Set(ings.flatMap((i) => (i.ingredient?.slug ? i.ingredient.allergens ?? [] : []))),
  ).sort();

  return {
    ...row.recipe,
    source: row.source?.name ? row.source : null,
    ingredients: ings.map((i) => ({ ...i.ri, ingredient: i.ingredient?.slug ? i.ingredient : null })),
    steps,
    allergens,
  };
}

export async function listRecipeSlugs(limit = 5000, offset = 0): Promise<{ slug: string; updatedAt: Date }[]> {
  if (!hasDatabase()) return [];
  const db = getDb();
  return db
    .select({ slug: recipes.slug, updatedAt: recipes.updatedAt })
    .from(recipes)
    .orderBy(asc(recipes.id))
    .limit(limit)
    .offset(offset);
}

export async function listIngredients(q?: string, limit = 100, offset = 0): Promise<{ items: Ingredient[]; total: number }> {
  if (!hasDatabase()) return { items: [], total: 0 };
  const db = getDb();
  const where = q
    ? or(
        ilike(ingredients.nameSv, `%${escapeLike(q)}%`),
        exists(
          db
            .select({ one: sql`1` })
            .from(ingredientAliases)
            .where(and(eq(ingredientAliases.ingredientId, ingredients.id), ilike(ingredientAliases.alias, `%${escapeLike(q)}%`))),
        ),
      )
    : undefined;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        ingredient: ingredients,
        aliases: sql<string[]>`coalesce(array_agg(distinct ${ingredientAliases.alias}) filter (where ${ingredientAliases.alias} is not null), '{}')`,
        recipeCount: sql<number>`(select count(distinct ${recipeIngredients.recipeId}) from ${recipeIngredients} where ${recipeIngredients.ingredientId} = ${ingredients.id})`,
      })
      .from(ingredients)
      .leftJoin(ingredientAliases, eq(ingredientAliases.ingredientId, ingredients.id))
      .where(where)
      .groupBy(ingredients.id)
      .orderBy(asc(ingredients.nameSv))
      .limit(Math.min(limit, 100))
      .offset(offset),
    db.select({ total: count() }).from(ingredients).where(where),
  ]);
  const items = rows.map((r) => ({ ...r.ingredient, aliases: r.aliases ?? [], recipeCount: Number(r.recipeCount ?? 0) }));
  return { items, total };
}

/**
 * Every ingredient in the same shape and order as listIngredients() (no paging,
 * no search). Used for the cached demo copy, where search/paging run in memory.
 */
export async function listAllIngredients(): Promise<(Ingredient & { aliases: string[]; recipeCount: number })[]> {
  if (!hasDatabase()) return [];
  const rows = await getDb()
    .select({
      ingredient: ingredients,
      aliases: sql<string[]>`coalesce(array_agg(distinct ${ingredientAliases.alias}) filter (where ${ingredientAliases.alias} is not null), '{}')`,
      recipeCount: sql<number>`(select count(distinct ${recipeIngredients.recipeId}) from ${recipeIngredients} where ${recipeIngredients.ingredientId} = ${ingredients.id})`,
    })
    .from(ingredients)
    .leftJoin(ingredientAliases, eq(ingredientAliases.ingredientId, ingredients.id))
    .groupBy(ingredients.id)
    .orderBy(asc(ingredients.nameSv));
  return rows.map((r) => ({ ...r.ingredient, aliases: r.aliases ?? [], recipeCount: Number(r.recipeCount ?? 0) }));
}

export async function listIngredientSlugs(): Promise<string[]> {
  if (!hasDatabase()) return [];
  const rows = await getDb().select({ slug: ingredients.slug }).from(ingredients).orderBy(asc(ingredients.id));
  return rows.map((r) => r.slug);
}

export async function getIngredientBySlug(
  slug: string,
): Promise<(Ingredient & { aliases: string[]; recipeCount: number }) | null> {
  if (!hasDatabase()) return null;
  const db = getDb();
  const [ing] = await db.select().from(ingredients).where(eq(ingredients.slug, slug)).limit(1);
  if (!ing) return null;
  const [aliases, [{ recipeCount }]] = await Promise.all([
    db.select({ alias: ingredientAliases.alias }).from(ingredientAliases).where(eq(ingredientAliases.ingredientId, ing.id)),
    db
      .select({ recipeCount: sql<number>`count(distinct ${recipeIngredients.recipeId})`.mapWith(Number) })
      .from(recipeIngredients)
      .where(eq(recipeIngredients.ingredientId, ing.id)),
  ]);
  return { ...ing, aliases: aliases.map((a) => a.alias), recipeCount };
}

/** Lightweight search across titles, tags and ingredient text. */
export async function searchRecipes(q: string, limit = 20): Promise<RecipeListItem[]> {
  if (!hasDatabase() || !q.trim()) return [];
  const { items } = await listRecipes({ q: q.trim(), limit });
  return items;
}

/** Popular ingredients for listing pages (by recipe count). */
export async function popularIngredients(limit = 60): Promise<{ slug: string; nameSv: string; count: number }[]> {
  if (!hasDatabase()) return [];
  const db = getDb();
  const rows = await db
    .select({ slug: ingredients.slug, nameSv: ingredients.nameSv, count: count(recipeIngredients.id) })
    .from(ingredients)
    .innerJoin(recipeIngredients, eq(recipeIngredients.ingredientId, ingredients.id))
    .groupBy(ingredients.id)
    .orderBy(desc(count(recipeIngredients.id)))
    .limit(limit);
  return rows;
}

export async function recipeCount(): Promise<number> {
  if (!hasDatabase()) return 0;
  const [{ total }] = await getDb().select({ total: count() }).from(recipes);
  return total;
}

/** Antal recept med bild (N) och totalt (M), för raden på /recept. */
export async function imageCoverage(): Promise<{ withImage: number; total: number }> {
  if (!hasDatabase()) return { withImage: 0, total: 0 };
  try {
    const [r] = await getDb()
      .select({ total: count(), withImage: sql<number>`count(*) filter (where ${recipes.imageKey} is not null)`.mapWith(Number) })
      .from(recipes);
    return { withImage: r?.withImage ?? 0, total: Number(r?.total ?? 0) };
  } catch (e) {
    console.error("[queries] imageCoverage", e instanceof Error ? e.message : e);
    return { withImage: 0, total: 0 };
  }
}

export async function recipesByIds(ids: number[]): Promise<RecipeListItem[]> {
  if (!hasDatabase() || !ids.length) return [];
  return getDb().select(listColumns).from(recipes).where(inArray(recipes.id, ids));
}
