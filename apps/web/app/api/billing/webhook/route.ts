/**
 * POST /api/billing/webhook — Stripe webhook receiver.
 *
 * Verifies the signature with STRIPE_WEBHOOK_SECRET and handles:
 *   checkout.session.completed      -> create pending api_keys row (claimed on /konto)
 *                                      and send the welcome e-mail once
 *   customer.subscription.updated   -> mirror status and plan (incl. daily limit)
 *   customer.subscription.deleted   -> status canceled, active=false
 *   invoice.payment_failed          -> status past_due
 *
 * Idempotent on event id via stripe_events. Always answers 200 once the
 * signature is valid; processing errors are logged and the row is left
 * unrecorded so Stripe's retry can succeed.
 */
import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { apiKeys, getDb, hasDatabase, stripeEvents, type KeyStatus } from "@receptapi/db";
import { NextResponse } from "next/server";
import { PLAN_LIMITS } from "@/lib/site";
import {
  ensureSubscriptionKey,
  getStripe,
  isPaidPlan,
  planForPriceId,
  sendWelcomeIfNeeded,
  STRIPE_NOT_CONFIGURED,
} from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function idOf(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null;
  return typeof v === "string" ? v : v.id;
}

function mapStatus(s: Stripe.Subscription.Status): KeyStatus {
  switch (s) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
    case "incomplete":
      return "past_due";
    default:
      return "canceled";
  }
}

async function handleCheckoutCompleted(session: Stripe.Checkout.Session, stripe: Stripe) {
  if (session.mode !== "subscription") return;
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    console.warn("[billing/webhook] checkout completed but unpaid", session.id, session.payment_status);
    return;
  }
  const subscriptionId = idOf(session.subscription);
  if (!subscriptionId) {
    console.warn("[billing/webhook] checkout session without subscription", session.id);
    return;
  }
  const email = (session.metadata?.email ?? session.customer_details?.email ?? session.customer_email ?? "").toLowerCase();
  let plan = session.metadata?.plan;
  if (!isPaidPlan(plan)) {
    // Fallback: resolve the plan from the subscription's price.
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    plan = planForPriceId(sub.items.data[0]?.price?.id) ?? undefined;
  }
  if (!isPaidPlan(plan) || !email) {
    console.error("[billing/webhook] cannot resolve plan/email for session", session.id, { plan, email });
    return;
  }
  await ensureSubscriptionKey({
    email,
    plan,
    customerId: idOf(session.customer),
    subscriptionId,
    claimToken: session.id,
  });
  await sendWelcomeIfNeeded(subscriptionId, session.id);
}

async function setStatusBySubscription(subscriptionId: string, status: KeyStatus) {
  await getDb()
    .update(apiKeys)
    .set({ status, active: status !== "canceled" })
    .where(eq(apiKeys.stripeSubscriptionId, subscriptionId));
}

async function handleSubscriptionUpdated(sub: Stripe.Subscription) {
  const status = mapStatus(sub.status);
  const plan = planForPriceId(sub.items.data[0]?.price?.id);
  const db = getDb();
  await db
    .update(apiKeys)
    .set({
      status,
      active: status !== "canceled",
      ...(plan ? { plan, dailyLimit: PLAN_LIMITS[plan] } : {}),
      ...(sub.customer ? { stripeCustomerId: idOf(sub.customer) } : {}),
    })
    .where(eq(apiKeys.stripeSubscriptionId, sub.id));
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  // API versions before 2025-03 exposed `invoice.subscription`; newer ones
  // nest it under `parent.subscription_details`. Support both.
  const legacy = (invoice as unknown as { subscription?: string | { id: string } | null }).subscription;
  const nested = invoice.parent?.subscription_details?.subscription;
  return idOf(nested ?? legacy ?? null);
}

export async function POST(req: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: STRIPE_NOT_CONFIGURED }, { status: 503 });
  if (!hasDatabase()) return NextResponse.json({ error: "DATABASE_URL saknas" }, { status: 503 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Signatur saknas" }, { status: 400 });

  let event: Stripe.Event;
  try {
    const raw = await req.text();
    event = stripe.webhooks.constructEvent(raw, signature, secret);
  } catch (e) {
    console.warn("[billing/webhook] invalid signature", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Ogiltig signatur" }, { status: 400 });
  }

  const db = getDb();
  try {
    // Idempotency: record the event first; a duplicate delivery is a no-op.
    const inserted = await db
      .insert(stripeEvents)
      .values({ id: event.id, type: event.type })
      .onConflictDoNothing()
      .returning({ id: stripeEvents.id });
    if (inserted.length === 0) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    switch (event.type) {
      case "checkout.session.completed":
        await handleCheckoutCompleted(event.data.object, stripe);
        break;
      case "customer.subscription.updated":
        await handleSubscriptionUpdated(event.data.object);
        break;
      case "customer.subscription.deleted":
        await setStatusBySubscription(event.data.object.id, "canceled");
        break;
      case "invoice.payment_failed": {
        const subId = invoiceSubscriptionId(event.data.object);
        if (subId) await setStatusBySubscription(subId, "past_due");
        break;
      }
      default:
        break;
    }
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("[billing/webhook] failed to process", event.id, event.type, e);
    // Remove the idempotency marker so Stripe's retry gets another chance.
    try {
      await db.delete(stripeEvents).where(eq(stripeEvents.id, event.id));
    } catch (inner) {
      console.error("[billing/webhook] could not roll back event marker", inner);
    }
    return NextResponse.json({ received: true, error: "Kunde inte behandla händelsen" }, { status: 500 });
  }
}
