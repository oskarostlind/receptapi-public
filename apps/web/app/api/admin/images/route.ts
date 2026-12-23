/**
 * POST /api/admin/images   (multipart/form-data)
 *   slug, model, width, height, image (webp), thumb (webp)
 * Header: authorization: Bearer <ADMIN_TOKEN>
 *
 * Lägger bilderna i bildlagringen (recipes/<slug>.webp, recipes/<slug>-thumb.webp),
 * sätter bildkolumnerna på receptet och revaliderar receptsidan. Idempotent.
 * 503 om bildlagringen inte är konfigurerad.
 *
 * DELETE /api/admin/images  { slugs: string[] }
 * Tar bort bildfilerna och nollställer kolumnerna.
 */
import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { getDb, hasDatabase, recipes } from "@receptapi/db";
import { adminAuthorized, noDatabase, unauthorized } from "@/lib/admin";
import { imageKeyFor, imageStore, thumbKeyFor } from "@/lib/image-store";
import { TAG } from "@/lib/cached-queries";
import { DEMO_SLUGS } from "@/lib/site";

/** Data-cache tags for one recipe's image change (recipe page, /bilder lookup, API demo copy). */
function imageTags(slug: string): string[] {
  return (DEMO_SLUGS as readonly string[]).includes(slug) ? [TAG.recipe(slug), TAG.demo] : [TAG.recipe(slug)];
}

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 1024 * 1024;

function isWebp(b: Uint8Array): boolean {
  // RIFF....WEBP
  return (
    b.length > 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  );
}

const storageMissing = () =>
  NextResponse.json(
    { error: "Bildlagringen är inte konfigurerad. Sätt IMAGE_S3_ENDPOINT, IMAGE_S3_REGION, IMAGE_S3_BUCKET, IMAGE_S3_ACCESS_KEY_ID och IMAGE_S3_SECRET_ACCESS_KEY i Vercel och gör en ny deploy." },
    { status: 503 },
  );

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  if (!imageStore.isConfigured()) return storageMissing();

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Förväntade multipart/form-data" }, { status: 400 });
  }
  const slug = String(form.get("slug") ?? "").trim();
  const model = String(form.get("model") ?? "").trim();
  const width = Number(form.get("width"));
  const height = Number(form.get("height"));
  const image = form.get("image");
  const thumb = form.get("thumb");

  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return NextResponse.json({ error: "Ogiltig slug" }, { status: 400 });
  if (!model || model.length > 100) return NextResponse.json({ error: "model krävs (max 100 tecken)" }, { status: 400 });
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 8192 || height > 8192) {
    return NextResponse.json({ error: "width och height måste vara heltal 1–8192" }, { status: 400 });
  }
  if (!(image instanceof File) || !(thumb instanceof File)) {
    return NextResponse.json({ error: "image och thumb (filer) krävs" }, { status: 400 });
  }
  if (image.size > MAX_BYTES || thumb.size > MAX_BYTES) {
    return NextResponse.json({ error: "Filerna får vara max 1 MB var" }, { status: 413 });
  }
  const imageBytes = new Uint8Array(await image.arrayBuffer());
  const thumbBytes = new Uint8Array(await thumb.arrayBuffer());
  if (!isWebp(imageBytes) || !isWebp(thumbBytes)) {
    return NextResponse.json({ error: "image och thumb måste vara WebP" }, { status: 400 });
  }

  const db = getDb();
  const [row] = await db.select({ id: recipes.id }).from(recipes).where(eq(recipes.slug, slug)).limit(1);
  if (!row) return NextResponse.json({ error: `Receptet "${slug}" finns inte` }, { status: 404 });

  const imageKey = imageKeyFor(slug);
  const thumbKey = thumbKeyFor(slug);
  try {
    await imageStore.put(imageKey, imageBytes, "image/webp");
    await imageStore.put(thumbKey, thumbBytes, "image/webp");
  } catch (e) {
    console.error("[admin/images] storage put", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Kunde inte skriva till bildlagringen" }, { status: 502 });
  }

  await db
    .update(recipes)
    .set({
      imageKey,
      imageThumbKey: thumbKey,
      imageModel: model,
      imageGenerated: true,
      imageWidth: width,
      imageHeight: height,
      imageCreatedAt: new Date(),
    })
    .where(eq(recipes.id, row.id));

  let revalidated = false;
  try {
    for (const t of imageTags(slug)) revalidateTag(t);
    revalidatePath(`/recept/${slug}`);
    revalidated = true;
  } catch (e) {
    console.error("[admin/images] revalidate", e);
  }
  return NextResponse.json({ slug, image_key: imageKey, thumb_key: thumbKey, bytes: { image: imageBytes.length, thumb: thumbBytes.length }, revalidated });
}

export async function DELETE(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  if (!hasDatabase()) return noDatabase();
  let slugs: string[] = [];
  try {
    const body = await req.json();
    if (Array.isArray(body?.slugs)) slugs = body.slugs.filter((s: unknown) => typeof s === "string" && s.length > 0);
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  if (!slugs.length || slugs.length > 500) return NextResponse.json({ error: "1–500 slugs krävs" }, { status: 400 });

  const db = getDb();
  const rows = await db
    .select({ slug: recipes.slug, key: recipes.imageKey, thumbKey: recipes.imageThumbKey })
    .from(recipes)
    .where(inArray(recipes.slug, slugs));

  const storage = imageStore.isConfigured();
  const filesFailed: string[] = [];
  if (storage) {
    for (const r of rows) {
      for (const k of [r.key, r.thumbKey]) {
        if (!k) continue;
        try {
          await imageStore.delete(k);
        } catch (e) {
          console.error("[admin/images] delete", k, e instanceof Error ? e.message : e);
          filesFailed.push(k);
        }
      }
    }
  }

  await db
    .update(recipes)
    .set({ imageKey: null, imageThumbKey: null, imageModel: null, imageGenerated: false, imageWidth: null, imageHeight: null, imageCreatedAt: null })
    .where(inArray(recipes.slug, slugs));

  for (const r of rows) {
    try {
      for (const t of imageTags(r.slug)) revalidateTag(t);
      revalidatePath(`/recept/${r.slug}`);
    } catch {
      /* ignore */
    }
  }
  return NextResponse.json({
    cleared: rows.map((r) => r.slug),
    not_found: slugs.filter((s) => !rows.some((r) => r.slug === s)),
    files_deleted: storage ? filesFailed.length === 0 : false,
    files_failed: filesFailed,
    storage_configured: storage,
  });
}
