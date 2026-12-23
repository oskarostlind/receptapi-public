/**
 * POST /api/billing/checkout  { plan: "indie" | "pro" | "business", email? }
 * Creates a Stripe Checkout Session (subscription) and returns { url }.
 * E-mail is optional: a signed-in customer's address is prefilled, otherwise
 * Stripe Checkout asks for it (the webhook reads customer_details.email).
 * No auth – lightly rate-limited per IP. 503 when Stripe is not configured.
 */
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { currentEmail } from "@/lib/auth";
import { SITE_URL } from "@/lib/site";
import { clientIp, getStripe, isPaidPlan, priceIdFor, rateLimited, STRIPE_NOT_CONFIGURED, validEmail } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ error: STRIPE_NOT_CONFIGURED }, { status: 503 });

  if (rateLimited(`checkout:${clientIp(req)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "För många försök. Vänta en stund." }, { status: 429 });
  }

  let body: { plan?: unknown; email?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ogiltig JSON" }, { status: 400 });
  }
  const plan = body.plan;
  if (!isPaidPlan(plan)) return NextResponse.json({ error: "Ogiltig plan." }, { status: 400 });
  const given = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (given && !validEmail(given)) return NextResponse.json({ error: "Ange en giltig e-postadress." }, { status: 400 });
  const signedIn = await currentEmail().catch(() => null);
  const email = signedIn ?? (given || null);

  const price = priceIdFor(plan);
  if (!price) return NextResponse.json({ error: STRIPE_NOT_CONFIGURED }, { status: 503 });

  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    ...(email ? { customer_email: email } : {}),
    success_url: `${SITE_URL}/api/billing/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${SITE_URL}/priser`,
    metadata: { plan, ...(email ? { email } : {}) },
    subscription_data: {
      metadata: { plan, ...(email ? { email } : {}) },
      description: `ReceptAPI ${plan.charAt(0).toUpperCase()}${plan.slice(1)} – API-nyckel till svenska recept`,
    },
    allow_promotion_codes: true,
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    // "auto": Stripe only asks for the address fields tax needs (fewer fields than "required").
    billing_address_collection: "auto",
    locale: "sv",
    // When a terms URL is set in Stripe (Settings → Public details) and
    // STRIPE_REQUIRE_TOS=1, Checkout also requires a ticked box.
    ...(process.env.STRIPE_REQUIRE_TOS === "1" ? { consent_collection: { terms_of_service: "required" as const } } : {}),
    custom_text: {
      submit: {
        message: `Nyckeln visas direkt efter betalningen. Månadsvis, ingen bindningstid – säg upp när du vill på /konto. Genom att betala godkänner du villkoren (${SITE_URL}/villkor) och integritetspolicyn (${SITE_URL}/integritet).`,
      },
    },
  };

  // Matches the site (globals.css). Kept separate so a branding error never blocks a sale.
  const branding: Stripe.Checkout.SessionCreateParams.BrandingSettings = {
    display_name: "ReceptAPI",
    background_color: "#f3f5f1",
    button_color: "#a8283b",
    border_style: "rounded",
    font_family: "source_sans_pro",
  };

  try {
    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create({ ...params, branding_settings: branding });
    } catch (e) {
      console.warn("[billing/checkout] retrying without branding_settings", e instanceof Error ? e.message : e);
      session = await stripe.checkout.sessions.create(params);
    }
    if (!session.url) throw new Error("Checkout-sessionen saknar url");
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[billing/checkout]", e);
    return NextResponse.json({ error: "Kunde inte starta betalningen. Försök igen senare." }, { status: 502 });
  }
}
