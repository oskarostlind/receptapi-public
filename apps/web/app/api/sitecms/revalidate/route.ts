// sitecms anropar den här när innehåll sparas i panelen (revalidate-URL under
// Inställningar i sitecms: https://receptapi.se/api/sitecms/revalidate).
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

export const dynamic = "force-dynamic";

/** Jämför i konstant tid (hashar först så längden inte läcker). */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function POST(request: Request) {
  const expected = process.env.CMS_REVALIDATE_SECRET;
  if (!expected) {
    return Response.json({ revalidated: false, error: "CMS_REVALIDATE_SECRET saknas" }, { status: 500 });
  }

  const body = (await request.json().catch(() => null)) as { secret?: unknown } | null;
  const secret = typeof body?.secret === "string" ? body.secret : "";
  if (!secret || !safeEqual(secret, expected)) {
    return Response.json({ revalidated: false, error: "Fel hemlighet" }, { status: 401 });
  }

  // Töms överallt där innehållet används, även sidfoten på varje sida.
  revalidateTag("sitecms");
  return Response.json({ revalidated: true });
}
