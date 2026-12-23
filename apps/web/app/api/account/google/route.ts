/** POST /api/account/google (signed in) — removes the Google link from the account. */
import { hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { currentEmail } from "@/lib/auth";
import { unlinkGoogle } from "@/lib/google";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function POST() {
  const email = await currentEmail();
  if (!email || !hasDatabase()) return NextResponse.redirect(`${SITE_URL}/konto`, 303);
  try {
    await unlinkGoogle(email);
    return NextResponse.redirect(`${SITE_URL}/konto?google=borttagen`, 303);
  } catch (e) {
    console.error("[account/google]", e);
    return NextResponse.redirect(`${SITE_URL}/konto?google=fel`, 303);
  }
}
