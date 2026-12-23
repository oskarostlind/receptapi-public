/**
 * GET /api/billing/return?session_id=cs_...  — Stripe Checkout success_url.
 *
 * Signs a new buyer in (the Checkout session proves they just paid with this
 * e-mail) and forwards to /konto?session_id=…, which reveals the key once.
 * Only when the address has no password yet – existing customers sign in
 * with their password. Sessions older than 24 h only forward.
 */
import { NextResponse } from "next/server";
import { authConfigured, createSessionValue, getAccount, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";
import { getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const MAX_AGE_S = 24 * 3600;

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id") ?? "";
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return NextResponse.redirect(`${SITE_URL}/konto`, 303);
  const target = `${SITE_URL}/konto?session_id=${encodeURIComponent(sessionId)}`;
  const res = NextResponse.redirect(target, 303);

  const stripe = getStripe();
  if (!stripe || !authConfigured()) return res;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
    const fresh = Date.now() / 1000 - session.created < MAX_AGE_S;
    const email = (session.metadata?.email ?? session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
    if (paid && fresh && email && !(await getAccount(email))?.passwordHash) {
      res.cookies.set(SESSION_COOKIE, createSessionValue(email), sessionCookieOptions);
    }
  } catch (e) {
    console.error("[billing/return]", e);
  }
  return res;
}
