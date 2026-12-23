/** Public API shapes (snake_case) derived from DB rows. */
import type { Ingredient } from "@receptapi/db";
import type { RecipeFull, RecipeListItem } from "./queries";
import type { ImageAccess } from "./image-access";
import { serializeImage } from "./images";
import { SITE_URL } from "./site";

export function serializeRecipeListItem(r: RecipeListItem, access: ImageAccess | null = null) {
  return {
    slug: r.slug,
    title: r.title,
    description: r.description,
    servings: r.servings,
    total_minutes: r.totalMinutes || null,
    difficulty: r.difficulty,
    category: r.category,
    cuisine: r.cuisine,
    tags: r.tags,
    image_url: r.imageUrl,
    image: serializeImage(r, access),
    url: `${SITE_URL}/recept/${r.slug}`,
    api_url: `${SITE_URL}/api/v1/recipes/${r.slug}`,
    updated_at: r.updatedAt,
  };
}

export function serializeRecipe(r: RecipeFull, access: ImageAccess | null = null) {
  return {
    slug: r.slug,
    title: r.title,
    description: r.description,
    servings: r.servings,
    total_minutes: r.totalMinutes || null,
    active_minutes: r.activeMinutes || null,
    difficulty: r.difficulty,
    category: r.category,
    cuisine: r.cuisine,
    tags: r.tags,
    allergens: r.allergens,
    text_status: r.textStatus,
    verified: r.verified,
    image_url: r.imageUrl,
    image: serializeImage(r, access),
    nutrition: r.nutrition,
    source: { name: r.source?.name ?? null, url: r.sourceUrl },
    ingredients: r.ingredients.map((i) => ({
      position: i.position,
      raw_text: i.rawText,
      amount: i.amount != null ? Number(i.amount) : null,
      unit: i.unit,
      note: i.note,
      group: i.groupName,
      ingredient: i.ingredient
        ? {
            slug: i.ingredient.slug,
            name_sv: i.ingredient.nameSv,
            category: i.ingredient.category,
            allergens: i.ingredient.allergens,
          }
        : null,
    })),
    steps: r.steps.map((s) => ({ position: s.position, text: s.text, timer_seconds: s.timerSeconds })),
    url: `${SITE_URL}/recept/${r.slug}`,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  };
}

export function serializeIngredient(i: Ingredient & { aliases?: string[]; recipeCount?: number }) {
  return {
    slug: i.slug,
    name_sv: i.nameSv,
    category: i.category,
    allergens: i.allergens,
    default_unit: i.defaultUnit,
    density_g_per_dl: i.densityGPerDl != null ? Number(i.densityGPerDl) : null,
    livsmedelsverket_id: i.livsmedelsverketId,
    aliases: i.aliases,
    recipe_count: i.recipeCount,
    url: `${SITE_URL}/ingredienser/${i.slug}`,
  };
}
