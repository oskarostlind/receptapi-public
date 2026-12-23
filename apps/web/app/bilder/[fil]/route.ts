/**
 * GET /bilder/<slug>.webp och /bilder/<slug>-thumb.webp
 *
 * Två lägen:
 *  - MED ?sig=: signerad adress från API:t (se lib/image-sign.ts). Validerar signatur, utgång,
 *    att nyckeln finns och är aktiv samt att nyckelns plan får hämta varianten. Annars 403
 *    (JSON, no-store). Räknas inte mot API-kvoten.
 *  - UTAN ?sig=: sajtens egna sidor (ligger bakom Vercels botskydd), som tidigare.
 * Bytes hämtas från bildlagringen; Vercels CDN cachar svaret. ?v=<hash> bryter cachen när en bild byts.
 */
import { eq } from "drizzle-orm";
import { getDb, hasDatabase, recipes } from "@receptapi/db";
import { getRecipeBySlug as getCachedRecipe } from "@/lib/cached-queries";
import { variantsForPlan, lookupKey } from "@/lib/image-access";
import { imageStore } from "@/lib/image-store";
import { verifyImage } from "@/lib/image-sign";

export const dynamic = "force-dynamic";

const NF_HEADERS = { "Cache-Control": "public, max-age=60, s-maxage=60" };
const notFound = () => new Response("Bilden hittades inte.", { status: 404, headers: { ...NF_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });

const forbidden = (error: string) =>
  new Response(JSON.stringify({ error }), {
    status: 403,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Vercel-CDN-Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

export async function GET(req: Request, ctx: { params: Promise<{ fil: string }> }) {
  const { fil } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  const signed = sp.has("sig");
  const m = /^([a-z0-9][a-z0-9-]*?)(-thumb)?\.webp$/.exec(fil);
  if (signed && !m) return forbidden("Ogiltig bildadress.");
  if (!m) return notFound();
  const slug = m[1];
  const thumb = Boolean(m[2]);

  if (signed) {
    const check = verifyImage(fil, sp);
    if (!check.ok) {
      return forbidden(
        check.reason === "expired"
          ? "Bildadressen har gått ut. Hämta nya adresser via API:t."
          : "Ogiltig bildadress. Bildadresser hämtas via API:t och är personliga för nyckeln.",
      );
    }
    if (!hasDatabase()) return forbidden("Ogiltig bildadress.");
    try {
      const key = await lookupKey(check.k);
      if (!key.active) return forbidden("Nyckeln är inte aktiv.");
      if (!variantsForPlan(key.plan).includes(thumb ? "thumb" : "full")) {
        return forbidden("Nyckelns plan ger inte tillgång till den här bildstorleken.");
      }
    } catch (e) {
      console.error("[bilder] key lookup", e instanceof Error ? e.message : e);
      return new Response("Tillfälligt fel.", { status: 503, headers: { "Cache-Control": "no-store", "Vercel-CDN-Cache-Control": "no-store" } });
    }
  }

  if (!hasDatabase() || !imageStore.isConfigured()) return notFound();

  let key: string | null | undefined;
  try {
    if (signed) {
      const [row] = await getDb()
        .select({ key: recipes.imageKey, thumbKey: recipes.imageThumbKey })
        .from(recipes)
        .where(eq(recipes.slug, slug))
        .limit(1);
      key = thumb ? row?.thumbKey : row?.key;
    } else {
      // Sajtens egna bilder: slug -> bildnyckel ur samma datacache som receptsidan
      // (tagg recipe:<slug>, töms av /api/admin/images), så ingen DB-fråga per anrop.
      const row = await getCachedRecipe(slug);
      key = thumb ? row?.imageThumbKey : row?.imageKey;
    }
  } catch (e) {
    console.error("[bilder] db", e instanceof Error ? e.message : e);
    return new Response("Tillfälligt fel.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!key) return notFound();

  let obj;
  try {
    obj = await imageStore.get(key);
  } catch (e) {
    console.error("[bilder] storage", e instanceof Error ? e.message : e);
    return new Response("Tillfälligt fel.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!obj) return notFound();

  if (signed) {
    // Signerad: webbläsare/klient 7 dagar, CDN 1 dygn (en avstängd nyckel slutar fungera inom ett dygn).
    return new Response(obj.bytes as BodyInit, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(obj.bytes.byteLength),
        "Cache-Control": "public, max-age=604800",
        "Vercel-CDN-Cache-Control": "public, max-age=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // Utan ?v= kan vi inte garantera att URL:en bryts vid utbyte, så då används kortare cache.
  const versioned = sp.has("v");
  const cache = versioned
    ? "public, max-age=31536000, immutable"
    : "public, max-age=86400, s-maxage=86400";
  return new Response(obj.bytes as BodyInit, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(obj.bytes.byteLength),
      "Cache-Control": cache,
      // Uttryckligt för Vercels CDN (cachar annars inte alltid funktionssvar på max-age).
      "Vercel-CDN-Cache-Control": versioned ? "public, max-age=31536000" : "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
