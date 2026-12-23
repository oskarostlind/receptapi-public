/**
 * POST /api/admin/revalidate  { paths?: string[], tags?: string[] }
 * Header: authorization: Bearer <ADMIN_TOKEN>
 * Purges ISR cache for the listing pages (default) or the given paths, and
 * optionally data-cache tags (see lib/cached-queries.ts), e.g.
 * ["recipe:pyttipanna"], ["recipes"], ["ingredients"] or ["recipes-all"]
 * (every cached recipe; use after ingredient fixes made outside /api/admin/import).
 */
import { NextResponse } from "next/server";
import { adminAuthorized, unauthorized } from "@/lib/admin";
import { revalidateListingPages, revalidateTags } from "@/lib/revalidate";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!adminAuthorized(req)) return unauthorized();
  let paths: string[] | undefined;
  let tags: string[] = [];
  try {
    const body = await req.json().catch(() => ({}));
    if (Array.isArray(body?.paths)) paths = body.paths.filter((p: unknown) => typeof p === "string");
    if (Array.isArray(body?.tags)) tags = body.tags.filter((t: unknown) => typeof t === "string" && t.length > 0);
  } catch {
    /* empty body is fine */
  }
  const revalidated = revalidateListingPages(paths);
  if (!tags.length) return NextResponse.json({ revalidated });
  return NextResponse.json({ revalidated, revalidated_tags: revalidateTags(tags) });
}
