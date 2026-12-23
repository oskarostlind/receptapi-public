/**
 * GET /api/auth/google?mode=login|link — starts "Fortsätt med Google" (lib/google.ts).
 * mode=link requires a signed-in session and links Google to that account.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { authConfigured, currentEmail } from "@/lib/auth";
import { flowCookieOptions, googleConfigured, OAUTH_COOKIE, startFlow } from "@/lib/google";
import { SITE_URL } from "@/lib/site";
import { clientIp, rateLimited } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!googleConfigured() || !hasDatabase() || !authConfigured()) {
    return NextResponse.redirect(`${SITE_URL}/konto?google=av`, 303);
  }
  if (rateLimited(`google-start:${clientIp(req)}`, 30, 15 * 60 * 1000)) {
    return NextResponse.redirect(`${SITE_URL}/konto?google=forsok`, 303);
  }
  const mode = new URL(req.url).searchParams.get("mode") === "link" ? "link" : "login";
  let hint: string | undefined;
  if (mode === "link") {
    const email = await currentEmail();
    if (!email) return NextResponse.redirect(`${SITE_URL}/konto`, 303);
    hint = email;
  }
  const { url, cookie } = startFlow(mode, hint);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(OAUTH_COOKIE, cookie, flowCookieOptions);
  return res;
}
