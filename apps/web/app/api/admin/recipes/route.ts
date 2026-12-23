/**
 * DELETE /api/admin/recipes  { slugs: string[], reason?: RemovalReason }
 * Header: authorization: Bearer <ADMIN_TOKEN>
 *
 * Removes recipes (children cascade via FK) and purges listing caches.
 * Every removed slug is first written to `removed_recipes`, so customers see it
 * in GET /api/v1/recipes/removed, GET /api/v1/recipes/{slug} answers 410, and the
 * importer never brings it back. reason: source_request | rights | quality |
 * duplicate | other (default other). Use source_request/rights when a source or
 * rights holder asked for removal.
 */
import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { getDb, hasDatabase, recipes, removedRecipes, REMOVAL_REASONS, type RemovalReason } from "@receptapi/db";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";
import { imageStore } from "@/lib/image-store";
import { TAG } from "@/lib/cached-queries";
import { revalidateListingPages, revalidateRecipes } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  let slugs: string[] = [];
  let reason: RemovalReason = "other";
  try {
    const body = await req.json();
    if (Array.isArray(body?.slugs)) slugs = body.slugs.filter((s: unknown) => typeof s === "string" && s.length > 0);
    if (body?.reason !== undefined) {
      if (!REMOVAL_REASONS.includes(body.reason)) {
        return NextResponse.json({ error: `reason måste vara en av: ${REMOVAL_REASONS.join(", ")}` }, { status: 400 });
      }
      reason = body.reason;
    }
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  if (!slugs.length || slugs.length > 500) return NextResponse.json({ error: "1–500 slugs krävs" }, { status: 400 });
  const db = getDb();

  const existing = await db
    .select({ slug: recipes.slug, title: recipes.title, sourceUrl: recipes.sourceUrl })
    .from(recipes)
    .where(inArray(recipes.slug, slugs));

  // Tombstone first: if the delete fails afterwards, the recipe is still
  // announced as removed and can simply be deleted again.
  if (existing.length) {
    try {
      await db
        .insert(removedRecipes)
        .values(existing.map((r) => ({ slug: r.slug, title: r.title, sourceUrl: r.sourceUrl, reason })))
        .onConflictDoNothing({ target: removedRecipes.slug });
    } catch (e) {
      console.error("[admin/recipes] tombstone insert failed", e);
      return NextResponse.json(
        { error: "Kunde inte skriva till removed_recipes – kör POST /api/admin/migrate först. Inget raderades." },
        { status: 503 },
      );
    }
  }

  // Bildfiler tas bort efter att receptet raderats; best effort, får inte fälla borttagningen.
  let imageKeys: string[] = [];
  try {
    const rows = await db
      .select({ key: recipes.imageKey, thumbKey: recipes.imageThumbKey })
      .from(recipes)
      .where(inArray(recipes.slug, slugs));
    imageKeys = rows.flatMap((r) => [r.key, r.thumbKey]).filter((k): k is string => Boolean(k));
  } catch (e) {
    console.error("[admin/recipes] image key lookup failed", e instanceof Error ? e.message : e);
  }

  const deleted = await db.delete(recipes).where(inArray(recipes.slug, slugs)).returning({ slug: recipes.slug });
  if (imageKeys.length && imageStore.isConfigured()) {
    for (const k of imageKeys) {
      try {
        await imageStore.delete(k);
      } catch (e) {
        console.error("[admin/recipes] image delete failed", k, e instanceof Error ? e.message : e);
      }
    }
  }
  const revalidated = revalidateListingPages();
  // Requested slugs, not only the deleted ones: a slug that was already gone may
  // still sit in the data cache.
  const tags = revalidateRecipes(slugs, [TAG.removed]);
  return NextResponse.json({
    deleted: deleted.map((d) => d.slug),
    reason,
    revalidated: [...revalidated, ...tags.paths],
    revalidated_tags: tags.tags,
  });
}
