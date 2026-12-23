/**
 * POST /api/account/portal  (signed in; optional form field: key_id)
 * Redirects to Stripe's Customer Portal for the customer's subscription:
 * cancel, switch plan, update card / address / VAT id, download invoices.
 */
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { apiKeys, getDb, hasDatabase } from "@receptapi/db";
import { NextResponse } from "next/server";
import { currentEmail } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";
import { createPortalUrl, getStripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const email = await currentEmail();
  if (!email) return NextResponse.redirect(`${SITE_URL}/konto`, 303);
  const stripe = getStripe();
  if (!stripe || !hasDatabase()) return NextResponse.redirect(`${SITE_URL}/konto?portal=error`, 303);

  let keyId: number | null = null;
  try {
    const form = await req.formData();
    const v = Number(form.get("key_id"));
    if (Number.isInteger(v) && v > 0) keyId = v;
  } catch {
    // no body is fine
  }

  const where = and(
    eq(apiKeys.ownerEmail, email),
    isNotNull(apiKeys.stripeCustomerId),
    ...(keyId ? [eq(apiKeys.id, keyId)] : []),
  );
  const [row] = await getDb()
    .select({ customerId: apiKeys.stripeCustomerId })
    .from(apiKeys)
    .where(where)
    .orderBy(desc(apiKeys.createdAt))
    .limit(1);
  if (!row?.customerId) return NextResponse.redirect(`${SITE_URL}/konto?portal=none`, 303);

  try {
    const url = await createPortalUrl(stripe, row.customerId);
    return NextResponse.redirect(url, 303);
  } catch (e) {
    console.error("[account/portal]", e);
    return NextResponse.redirect(`${SITE_URL}/konto?portal=error`, 303);
  }
}
