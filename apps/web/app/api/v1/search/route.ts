import { authenticate, badRequest, demoSlugs, fail, imageAccess, intParam, ok, options, realKeyId } from "@/lib/api";
import { logCall } from "@/lib/call-log";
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
  const q = sp.get("q")?.trim() ?? "";
  if (!q) {
    return badRequest("Parametern q saknas.", auth);
  }
  const limit = intParam(sp.get("limit"), 20, 100) || 20;
  const offset = intParam(sp.get("offset"), 0, 1_000_000);
  const { items, total } = auth.demo
    ? await demoListRecipes({ q, limit, offset })
    : await listRecipes({ q, limit, offset, slugs: demoSlugs(auth) });
  const keyId = realKeyId(auth);
  const res = ok(items.map((r) => watermarkListItem(serializeRecipeListItem(r, imageAccess(auth)), keyId)), auth, { q, total, limit, offset });
  logCall(auth, { endpoint: "search", status: 200, offset, limit, hasFilter: true, resultCount: items.length });
  return res;
}
