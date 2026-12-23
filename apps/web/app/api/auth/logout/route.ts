/** POST /api/auth/logout — clears the session cookie and returns to /konto. */
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.redirect(`${SITE_URL}/konto`, 303);
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
