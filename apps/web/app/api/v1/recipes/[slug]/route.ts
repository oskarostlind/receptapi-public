import { eq } from "drizzle-orm";
import { getDb, hasDatabase, removedRecipes } from "@receptapi/db";
import { authenticate, demoOnly, fail, gone, imageAccess, notFound, ok, options, realKeyId } from "@/lib/api";
import { logCall } from "@/lib/call-log";
import { DEMO_SLUGS } from "@/lib/site";
import { demoFindRemoved, demoRecipe } from "@/lib/demo-data";
import { getRecipeBySlug } from "@/lib/queries";
import { serializeRecipe } from "@/lib/serialize";
import { watermarkRecipe } from "@/lib/watermark";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return options();
}

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const auth = await authenticate(req);
  if (!auth.ok) return fail(auth);
  const { slug } = await ctx.params;
  if (auth.demo && !(DEMO_SLUGS as readonly string[]).includes(slug)) return demoOnly(auth);
  // Demo mode reads the cached sample and the cached removed list, never a live query.
  const recipe = auth.demo ? await demoRecipe(slug) : await getRecipeBySlug(slug);
  if (!recipe) {
    if (hasDatabase()) {
      const removed = auth.demo ? await demoFindRemoved(slug) : await findRemoved(slug);
      if (removed) {
        // 410 Gone: the recipe existed but was taken out. Stored copies must be
        // deleted (see /villkor#lagring and GET /recipes/removed).
        const res = gone(
          "Receptet har tagits bort ur ReceptAPI. Radera sparade kopior inom 30 dagar.",
          { slug, reason: removed.reason, removed_at: removed.removedAt.toISOString() },
          auth,
        );
        logCall(auth, { endpoint: "recipes.detail", status: 410, slug });
        return res;
      }
    }
    const res = notFound("Receptet hittades inte.", auth);
    logCall(auth, { endpoint: "recipes.detail", status: 404, slug });
    return res;
  }
  const res = ok(watermarkRecipe(serializeRecipe(recipe, imageAccess(auth)), realKeyId(auth)), auth, { source: { name: recipe.source?.name ?? null, url: recipe.sourceUrl } });
  logCall(auth, { endpoint: "recipes.detail", status: 200, slug, recipeId: recipe.id });
  return res;
}

async function findRemoved(slug: string) {
  try {
    const [row] = await getDb()
      .select({ removedAt: removedRecipes.removedAt, reason: removedRecipes.reason })
      .from(removedRecipes)
      .where(eq(removedRecipes.slug, slug))
      .limit(1);
    return row ?? null;
  } catch (e) {
    console.error("[recipes/slug] removed_recipes lookup failed", e);
    return null;
  }
}
