import { authenticate, badRequest, demoSlugs, fail, imageAccess, ok, options, parsePaging, realKeyId } from "@/lib/api";
import { logCall } from "@/lib/call-log";
import { CATEGORY_LABELS } from "@/lib/site";
import { demoListRecipes } from "@/lib/demo-data";
import { listRecipes } from "@/lib/queries";
import { serializeRecipeListItem } from "@/lib/serialize";
import { watermarkListItem } from "@/lib/watermark";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return options();
}

export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return fail(auth);
  const sp = new URL(req.url).searchParams;
  const paging = parsePaging(sp, 48);
  if ("error" in paging) return badRequest(paging.error, auth);
  const { limit, offset } = paging;
  const category = sp.get("category")?.trim() || undefined;
  if (category && !(category in CATEGORY_LABELS)) {
    return badRequest(`Okänd kategori "${category}". Giltiga: ${Object.keys(CATEGORY_LABELS).join(", ")}.`, auth);
  }
  const hasImageRaw = sp.get("has_image")?.trim().toLowerCase();
  if (hasImageRaw && hasImageRaw !== "true" && hasImageRaw !== "false") {
    return badRequest('has_image måste vara "true" eller "false".', auth);
  }
  const hasImage = hasImageRaw ? hasImageRaw === "true" : undefined;
  const filters = {
    q: sp.get("q")?.trim() || undefined,
    category,
    tag: sp.get("tag")?.trim() || undefined,
    ingredient: sp.get("ingredient")?.trim() || undefined,
    hasImage,
    slugs: demoSlugs(auth),
    limit,
    offset,
  };
  // Demo mode: in memory over the cached sample, never a live query.
  const { items, total } = auth.demo ? await demoListRecipes(filters) : await listRecipes(filters);
  const keyId = realKeyId(auth);
  const res = ok(items.map((r) => watermarkListItem(serializeRecipeListItem(r, imageAccess(auth)), keyId)), auth, { total, limit, offset, filters: { ...filters, slugs: undefined, ...(hasImage !== undefined ? { has_image: hasImage } : {}), hasImage: undefined } });
  const hasFilter = Boolean(filters.q || filters.category || filters.tag || filters.ingredient || hasImage !== undefined);
  logCall(auth, { endpoint: "recipes.list", status: 200, offset, limit, hasFilter, resultCount: items.length });
  return res;
}
