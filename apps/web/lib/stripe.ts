/**
 * Stripe helpers for self-serve subscriptions.
 *
 * Everything is driven by env vars; nothing here throws at import time so
 * the app builds and runs without Stripe configured. Routes call
 * `getStripe()` and return 503 "Stripe ej konfigurerat" when it is null.
 */
import Stripe from "stripe";
import { and, eq, isNull } from "drizzle-orm";
import { apiKeys, getDb, type Plan } from "@receptapi/db";
import { generateApiKey, sha256 } from "./api";
import { createPasswordToken, WELCOME_TOKEN_DAYS } from "./auth";
import { sendMail, welcomeMail } from "./mail";
import { PLAN_LIMITS, SITE_URL } from "./site";

/** Plans that can be bought through Checkout. Free and business-by-contract are handled elsewhere. */
export const PAID_PLANS = ["indie", "pro", "business"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];

export function isPaidPlan(v: unknown): v is PaidPlan {
  return typeof v === "string" && (PAID_PLANS as readonly string[]).includes(v);
}

export const STRIPE_NOT_CONFIGURED = "Stripe ej konfigurerat";

let cached: Stripe | null = null;

/** Lazily constructed Stripe client, or null when STRIPE_SECRET_KEY is missing. */
export function getStripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!cached) {
    cached = new Stripe(key, { typescript: true });
  }
  return cached;
}

/** Stripe Price id for a plan, from STRIPE_PRICE_INDIE / _PRO / _BUSINESS. */
export function priceIdFor(plan: PaidPlan): string | null {
  const v = process.env[`STRIPE_PRICE_${plan.toUpperCase()}`];
  return v && v.trim() ? v.trim() : null;
}

/** Reverse lookup: which plan does a Stripe price belong to? */
export function planForPriceId(priceId: string | null | undefined): PaidPlan | null {
  if (!priceId) return null;
  for (const p of PAID_PLANS) {
    if (priceIdFor(p) === priceId) return p;
  }
  return null;
}

/** Hash of a claim token (we store the hash only, like API keys). */
export function hashClaimToken(token: string): string {
  return sha256(`claim:${token}`);
}

/**
 * Upserts the api_keys row for a paid subscription from a completed Checkout
 * session. key_hash stays NULL until the buyer claims the key on /konto.
 * Safe to call twice for the same subscription.
 */
export async function ensureSubscriptionKey(input: {
  email: string;
  plan: PaidPlan;
  customerId: string | null;
  subscriptionId: string;
  claimToken: string;
}): Promise<void> {
  const db = getDb();
  const [existing] = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(eq(apiKeys.stripeSubscriptionId, input.subscriptionId))
    .limit(1);
  if (existing) return;
  await db
    .insert(apiKeys)
    .values({
      keyHash: null,
      keyPrefix: "pending",
      ownerEmail: input.email,
      plan: input.plan,
      dailyLimit: PLAN_LIMITS[input.plan],
      active: true,
      status: "active",
      stripeCustomerId: input.customerId,
      stripeSubscriptionId: input.subscriptionId,
      claimToken: hashClaimToken(input.claimToken),
    })
    .onConflictDoNothing();
}

export type ClaimResult =
  | { state: "claimed"; plaintext: string; plan: Plan; dailyLimit: number }
  | { state: "already_claimed"; plan: Plan; keyPrefix: string; claimedAt: Date | null }
  | { state: "not_found" };

/**
 * Generates the plaintext key for a pending subscription row exactly once.
 * The UPDATE is conditional on key_hash IS NULL, so two concurrent claims
 * cannot both succeed.
 */
export async function claimSubscriptionKey(subscriptionId: string, claimToken: string): Promise<ClaimResult> {
  const db = getDb();
  const [row] = await db
    .select({
      id: apiKeys.id,
      plan: apiKeys.plan,
      dailyLimit: apiKeys.dailyLimit,
      keyHash: apiKeys.keyHash,
      keyPrefix: apiKeys.keyPrefix,
      claimToken: apiKeys.claimToken,
      claimedAt: apiKeys.claimedAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.stripeSubscriptionId, subscriptionId))
    .limit(1);
  if (!row) return { state: "not_found" };
  if (row.claimToken !== hashClaimToken(claimToken)) return { state: "not_found" };
  if (row.keyHash !== null) {
    return { state: "already_claimed", plan: row.plan, keyPrefix: row.keyPrefix, claimedAt: row.claimedAt };
  }

  const { plaintext, hash, prefix } = generateApiKey();
  const [updated] = await db
    .update(apiKeys)
    .set({ keyHash: hash, keyPrefix: prefix, claimedAt: new Date() })
    .where(and(eq(apiKeys.id, row.id), isNull(apiKeys.keyHash)))
    .returning({ id: apiKeys.id });
  if (!updated) {
    // Lost a race with another claim of the same session.
    return { state: "already_claimed", plan: row.plan, keyPrefix: row.keyPrefix, claimedAt: row.claimedAt };
  }
  return { state: "claimed", plaintext, plan: row.plan, dailyLimit: row.dailyLimit };
}

/**
 * Sends the welcome e-mail for a paid subscription exactly once (guarded by
 * api_keys.welcome_sent_at). If sending fails the marker is cleared and the
 * error re-thrown so Stripe's webhook retry tries again. When mail is not
 * configured nothing is marked, so a later event can still send it.
 */
export async function sendWelcomeIfNeeded(subscriptionId: string, checkoutSessionId: string): Promise<void> {
  if (!process.env.RESEND_API_KEY) {
    console.warn("[billing] RESEND_API_KEY saknas – inget välkomstmejl för", subscriptionId);
    return;
  }
  const db = getDb();
  const [row] = await db
    .update(apiKeys)
    .set({ welcomeSentAt: new Date() })
    .where(and(eq(apiKeys.stripeSubscriptionId, subscriptionId), isNull(apiKeys.welcomeSentAt)))
    .returning({ id: apiKeys.id, email: apiKeys.ownerEmail, plan: apiKeys.plan, dailyLimit: apiKeys.dailyLimit });
  if (!row) return; // already sent (or no row)
  try {
    const token = await createPasswordToken(row.email, WELCOME_TOKEN_DAYS * 24 * 60);
    const mail = welcomeMail({
      plan: row.plan,
      dailyLimit: row.dailyLimit,
      claimUrl: `${SITE_URL}/konto?session_id=${encodeURIComponent(checkoutSessionId)}`,
      passwordUrl: `${SITE_URL}/konto/losenord?token=${encodeURIComponent(token)}`,
      days: WELCOME_TOKEN_DAYS,
    });
    await sendMail({ to: row.email, ...mail, idempotencyKey: `welcome-${subscriptionId}` });
  } catch (e) {
    await db.update(apiKeys).set({ welcomeSentAt: null }).where(eq(apiKeys.id, row.id));
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Customer Portal                                                     */
/* ------------------------------------------------------------------ */

const PORTAL_METADATA_KEY = "receptapi_portal";
const PORTAL_VERSION = "1";
let portalConfigId: string | null = null;

/**
 * Returns the id of the Customer Portal configuration used for ReceptAPI,
 * creating it in Stripe the first time. STRIPE_PORTAL_CONFIGURATION
 * overrides (e.g. one made by hand in the dashboard).
 *
 * The configuration lets customers cancel (at period end), switch between
 * Indie/Pro/Business, update card, billing address and VAT id, and download
 * invoices. Plan switches reach us as customer.subscription.updated.
 */
export async function ensurePortalConfiguration(stripe: Stripe): Promise<string> {
  const override = process.env.STRIPE_PORTAL_CONFIGURATION?.trim();
  if (override) return override;
  if (portalConfigId) return portalConfigId;

  for await (const c of stripe.billingPortal.configurations.list({ active: true, limit: 100 })) {
    if (c.metadata?.[PORTAL_METADATA_KEY] === PORTAL_VERSION) {
      portalConfigId = c.id;
      return c.id;
    }
  }

  // Group the plan prices by product (the portal wants { product, prices[] }).
  const byProduct = new Map<string, string[]>();
  for (const plan of PAID_PLANS) {
    const priceId = priceIdFor(plan);
    if (!priceId) continue;
    const price = await stripe.prices.retrieve(priceId);
    const product = typeof price.product === "string" ? price.product : price.product.id;
    byProduct.set(product, [...(byProduct.get(product) ?? []), priceId]);
  }
  const products = [...byProduct].map(([product, prices]) => ({ product, prices }));

  const created = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "ReceptAPI – hantera ditt abonnemang" },
    default_return_url: `${SITE_URL}/konto`,
    metadata: { [PORTAL_METADATA_KEY]: PORTAL_VERSION },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "address", "name", "tax_id"] },
      subscription_cancel: {
        enabled: true,
        mode: "at_period_end",
        cancellation_reason: {
          enabled: true,
          options: ["too_expensive", "missing_features", "switched_service", "unused", "other"],
        },
      },
      subscription_update:
        products.length > 1 || (products[0]?.prices.length ?? 0) > 1
          ? {
              enabled: true,
              default_allowed_updates: ["price", "promotion_code"],
              proration_behavior: "create_prorations",
              products,
            }
          : { enabled: false },
    },
  });
  portalConfigId = created.id;
  return created.id;
}

/** Creates a Customer Portal session URL for a Stripe customer. */
export async function createPortalUrl(stripe: Stripe, customerId: string): Promise<string> {
  const configuration = await ensurePortalConfiguration(stripe);
  const session = await stripe.billingPortal.sessions.create({
    customer: customerId,
    configuration,
    return_url: `${SITE_URL}/konto`,
    locale: "sv",
  });
  return session.url;
}

/**
 * Very light in-memory rate limiter for unauthenticated billing endpoints.
 * Best effort only (per serverless instance); the real protection is that
 * Checkout sessions cost nothing until paid and free keys are unique per e-mail.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    }
    return false;
  }
  b.count += 1;
  return b.count > max;
}

export function clientIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("x-real-ip") ??
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("cf-connecting-ip") ??
    "0.0.0.0"
  );
}

export function validEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
