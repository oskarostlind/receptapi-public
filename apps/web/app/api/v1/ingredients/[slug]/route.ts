import { authenticate, fail, notFound, ok, options } from "@/lib/api";
import { logCall } from "@/lib/call-log";
import { demoIngredient } from "@/lib/demo-data";
import { getIngredientBySlug } from "@/lib/queries";
import { serializeIngredient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return options();
}

export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const auth = await authenticate(req);
  if (!auth.ok) return fail(auth);
  const { slug } = await ctx.params;
  const ing = auth.demo ? await demoIngredient(slug) : await getIngredientBySlug(slug);
  if (!ing) {
    const res = notFound("Ingrediensen hittades inte.", auth);
    logCall(auth, { endpoint: "ingredients.detail", status: 404, slug });
    return res;
  }
  const res = ok(serializeIngredient(ing), auth);
  logCall(auth, { endpoint: "ingredients.detail", status: 200, slug });
  return res;
}
