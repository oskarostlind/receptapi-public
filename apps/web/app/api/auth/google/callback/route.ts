/**
 * GET /api/auth/google/callback — Google redirects here (lib/google.ts).
 * Result codes on /konto?google=…: kopplat, upptagen, annan, overifierad, avbrutet, fel.
 */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { authConfigured, createSessionValue, currentEmail, getAccount, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import {
  accountByGoogleSub,
  finishFlow,
  flowCookieOptions,
  googleConfigured,
  linkGoogle,
  OAUTH_COOKIE,
  readFlowCookie,
} from "@/lib/google";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

function done(code: string | null, sessionEmail?: string) {
  const res = NextResponse.redirect(`${SITE_URL}/konto${code ? `?google=${code}` : ""}`, 303);
  res.cookies.set(OAUTH_COOKIE, "", { ...flowCookieOptions, maxAge: 0 });
  if (sessionEmail) res.cookies.set(SESSION_COOKIE, createSessionValue(sessionEmail), sessionCookieOptions);
  return res;
}

export async function GET(req: Request) {
  if (!googleConfigured() || !hasDatabase() || !authConfigured()) return done("av");
  const url = new URL(req.url);
  if (url.searchParams.get("error")) return done("avbrutet");

  const cookieHeader = req.headers.get("cookie") ?? "";
  const raw = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${OAUTH_COOKIE}=`))
    ?.slice(OAUTH_COOKIE.length + 1);
  const flow = readFlowCookie(raw ? decodeURIComponent(raw) : undefined);
  const code = url.searchParams.get("code");
  if (!flow || !code || url.searchParams.get("state") !== flow.state) return done("fel");

  try {
    const id = await finishFlow(code, flow);
    const linked = await accountByGoogleSub(id.sub);

    if (flow.mode === "link") {
      const email = await currentEmail();
      if (!email) return done("fel");
      if (linked && linked.email !== email) return done("upptagen");
      await linkGoogle(email, id);
      return done("kopplat");
    }

    if (linked) return done(null, linked.email);
    if (!id.email || !id.emailVerified) return done("overifierad");
    const existing = await getAccount(id.email);
    if (existing?.googleSub && existing.googleSub !== id.sub) return done("annan");
    await linkGoogle(id.email, id);
    return done(null, id.email);
  } catch (e) {
    console.error("[auth/google/callback]", e);
    return done("fel");
  }
}
