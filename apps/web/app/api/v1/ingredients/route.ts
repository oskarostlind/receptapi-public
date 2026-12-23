import { authenticate, badRequest, fail, ok, options, parsePaging } from "@/lib/api";
import { logCall } from "@/lib/call-log";
import { demoListIngredients } from "@/lib/demo-data";
import { listIngredients } from "@/lib/queries";
import { serializeIngredient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return options();
}

export async function GET(req: Request) {
  const auth = await authenticate(req);
  if (!auth.ok) return fail(auth);
  const sp = new URL(req.url).searchParams;
  const paging = parsePaging(sp, 100);
  if ("error" in paging) return badRequest(paging.error, auth);
  const { limit, offset } = paging;
  const q = sp.get("q")?.trim() || undefined;
  const { items, total } = auth.demo ? await demoListIngredients(q, limit, offset) : await listIngredients(q, limit, offset);
  const res = ok(items.map(serializeIngredient), auth, { total, limit, offset, q });
  logCall(auth, { endpoint: "ingredients.list", status: 200, offset, limit, hasFilter: Boolean(q), resultCount: items.length });
  return res;
}
