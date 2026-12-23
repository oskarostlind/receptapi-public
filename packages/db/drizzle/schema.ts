import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** Ingredient category keys (stored as text, validated in app code). */
export const INGREDIENT_CATEGORIES = [
  "frukt_gront",
  "kott_chark",
  "fisk",
  "mejeri",
  "skafferi",
  "frys",
  "brod",
  "dryck",
  "ovrigt",
] as const;
export type IngredientCategory = (typeof INGREDIENT_CATEGORIES)[number];

/** EU 14 allergens (Swedish slugs). */
export const ALLERGENS = [
  "gluten",
  "kraftdjur",
  "agg",
  "fisk",
  "jordnotter",
  "soja",
  "mjolk",
  "notter",
  "selleri",
  "senap",
  "sesam",
  "svaveldioxid",
  "lupin",
  "blotdjur",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const DIFFICULTIES = ["latt", "medel", "svar"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const TEXT_STATUSES = ["rewritten", "original_facts_only"] as const;
export type TextStatus = (typeof TEXT_STATUSES)[number];

export const PLANS = ["free", "indie", "pro", "business"] as const;
export type Plan = (typeof PLANS)[number];

export const sources = pgTable("sources", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  baseUrl: text("base_url").notNull(),
  robotsSnapshot: text("robots_snapshot"),
  licenseNote: text("license_note"),
});

export const ingredients = pgTable(
  "ingredients",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    nameSv: text("name_sv").notNull(),
    category: text("category").$type<IngredientCategory>().notNull().default("ovrigt"),
    allergens: text("allergens").array().$type<Allergen[]>().notNull().default(sql`'{}'::text[]`),
    defaultUnit: text("default_unit"),
    densityGPerDl: numeric("density_g_per_dl"),
    livsmedelsverketId: text("livsmedelsverket_id"),
  },
  (t) => [uniqueIndex("ingredients_slug_idx").on(t.slug)],
);

export const ingredientAliases = pgTable(
  "ingredient_aliases",
  {
    id: serial("id").primaryKey(),
    ingredientId: integer("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    alias: text("alias").notNull(),
  },
  (t) => [uniqueIndex("ingredient_aliases_alias_idx").on(t.alias)],
);

export type Nutrition = {
  per?: "portion" | "100g";
  kcal?: number;
  protein_g?: number;
  fat_g?: number;
  carbs_g?: number;
  fiber_g?: number;
  salt_g?: number;
};

export const recipes = pgTable(
  "recipes",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    servings: integer("servings").notNull().default(4),
    totalMinutes: integer("total_minutes").notNull().default(0),
    activeMinutes: integer("active_minutes"),
    difficulty: text("difficulty").$type<Difficulty>().notNull().default("medel"),
    category: text("category").notNull().default("ovrigt"),
    cuisine: text("cuisine"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    sourceId: integer("source_id").references(() => sources.id, { onDelete: "set null" }),
    sourceUrl: text("source_url").notNull(),
    textStatus: text("text_status").$type<TextStatus>().notNull().default("rewritten"),
    verified: boolean("verified").notNull().default(false),
    imageUrl: text("image_url"),
    /** AI-genererad bild (se packages/pipeline/images/README.md). Nycklar i bildlagringen. */
    imageKey: text("image_key"),
    imageThumbKey: text("image_thumb_key"),
    imageModel: text("image_model"),
    imageGenerated: boolean("image_generated").notNull().default(false),
    imageWidth: integer("image_width"),
    imageHeight: integer("image_height"),
    imageCreatedAt: timestamp("image_created_at", { withTimezone: true }),
    nutrition: jsonb("nutrition").$type<Nutrition>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("recipes_slug_idx").on(t.slug),
    index("recipes_category_idx").on(t.category),
    index("recipes_tags_idx").using("gin", t.tags),
    index("recipes_has_image_idx").on(t.id).where(sql`${t.imageKey} is not null`),
  ],
);

export const recipeIngredients = pgTable(
  "recipe_ingredients",
  {
    id: serial("id").primaryKey(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    ingredientId: integer("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
    position: integer("position").notNull(),
    rawText: text("raw_text").notNull(),
    amount: numeric("amount"),
    unit: text("unit"),
    note: text("note"),
    groupName: text("group_name"),
  },
  (t) => [
    index("recipe_ingredients_recipe_idx").on(t.recipeId),
    index("recipe_ingredients_ingredient_idx").on(t.ingredientId),
  ],
);

export const recipeSteps = pgTable(
  "recipe_steps",
  {
    id: serial("id").primaryKey(),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    timerSeconds: integer("timer_seconds"),
  },
  (t) => [index("recipe_steps_recipe_idx").on(t.recipeId)],
);

export const KEY_STATUSES = ["active", "past_due", "canceled"] as const;
export type KeyStatus = (typeof KEY_STATUSES)[number];

export const apiKeys = pgTable(
  "api_keys",
  {
    id: serial("id").primaryKey(),
    /**
     * sha256 of the plaintext key. NULL for a paid key that the Stripe webhook
     * has created but the buyer has not yet claimed on /konto (the plaintext
     * is generated at claim time and never stored).
     */
    keyHash: text("key_hash"),
    keyPrefix: text("key_prefix").notNull(),
    ownerEmail: text("owner_email").notNull(),
    plan: text("plan").$type<Plan>().notNull().default("free"),
    dailyLimit: integer("daily_limit").notNull().default(100),
    active: boolean("active").notNull().default(true),
    /** Subscription status mirrored from Stripe. Free/admin keys are always "active". */
    status: text("status").$type<KeyStatus>().notNull().default("active"),
    stripeCustomerId: text("stripe_customer_id"),
    stripeSubscriptionId: text("stripe_subscription_id"),
    /** sha256 of the one-time claim token (Stripe Checkout session id). */
    claimToken: text("claim_token"),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** When the purchase/welcome e-mail was sent (NULL = not sent yet). */
    welcomeSentAt: timestamp("welcome_sent_at", { withTimezone: true }),
    /**
     * Anonymous rows only: the caller's network (IPv4 /24 or IPv6 /48, e.g.
     * "203.0.113.0/24") and first-seen User-Agent (max 200 chars). Used to spot
     * scrapers that rotate IPs; the full IP is never stored.
     */
    clientNet: text("client_net"),
    userAgent: text("user_agent"),
    /** Anonymous rows only: ISO country from x-vercel-ip-country at first sight. */
    country: text("country"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("api_keys_key_hash_idx").on(t.keyHash),
    uniqueIndex("api_keys_stripe_subscription_idx").on(t.stripeSubscriptionId),
    index("api_keys_owner_email_idx").on(t.ownerEmail),
    index("api_keys_client_net_idx").on(t.clientNet),
  ],
);

/** Processed Stripe webhook events, for idempotency. */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Customer accounts for /konto (e-mail + password). An account is tied to
 * the keys with the same owner_email. A password can only be set through a
 * mailed link (or right after checkout), so owning the inbox is proven.
 */
export const accounts = pgTable(
  "accounts",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    /** "scrypt$N$r$p$<salt b64>$<hash b64>" */
    passwordHash: text("password_hash"),
    /** Sessions issued before this moment are rejected (sign out everywhere on password change). */
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }),
    /** Google account id ("sub" in the ID token) linked to this account; NULL = not linked. */
    googleSub: text("google_sub"),
    /** The Google address at the time of linking (display only; sign-in uses google_sub). */
    googleEmail: text("google_email"),
    googleLinkedAt: timestamp("google_linked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("accounts_email_idx").on(t.email), uniqueIndex("accounts_google_sub_idx").on(t.googleSub)],
);

/**
 * One-time links for setting/resetting the password. Only the sha256 of the token is stored;
 * a token is valid for a short time and can be used once.
 */
export const loginTokens = pgTable(
  "login_tokens",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("login_tokens_token_hash_idx").on(t.tokenHash), index("login_tokens_email_idx").on(t.email)],
);

export const apiUsage = pgTable(
  "api_usage",
  {
    id: serial("id").primaryKey(),
    apiKeyId: integer("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    /** Served calls (within the daily limit). */
    count: integer("count").notNull().default(0),
    /** Calls answered with 429 (over the key's, the IP's or the network's limit). */
    rejected: integer("rejected").notNull().default(0),
  },
  (t) => [uniqueIndex("api_usage_key_day_idx").on(t.apiKeyId, t.day)],
);

/**
 * Calls with a key per key, UTC day and country (x-vercel-ip-country, "XX" when
 * unknown). Written after the response (best effort), so it can lag api_usage
 * slightly. Anonymous calls are not stored here: their country is on the
 * synthetic api_keys row. Recorded from 2026-11-30.
 */
export const apiUsageGeo = pgTable(
  "api_usage_geo",
  {
    id: serial("id").primaryKey(),
    apiKeyId: integer("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    country: text("country").notNull(),
    count: integer("count").notNull().default(0),
    rejected: integer("rejected").notNull().default(0),
  },
  (t) => [uniqueIndex("api_usage_geo_key_day_country_idx").on(t.apiKeyId, t.day, t.country), index("api_usage_geo_day_idx").on(t.day)],
);

/**
 * Anonymous calls per network (IPv4 /24, IPv6 /48) and UTC day, so a scraper
 * rotating IPs inside one network shares one budget (ANON_NET_DAILY_LIMIT).
 */
export const anonNetUsage = pgTable(
  "anon_net_usage",
  {
    id: serial("id").primaryKey(),
    net: text("net").notNull(),
    day: date("day").notNull(),
    count: integer("count").notNull().default(0),
    rejected: integer("rejected").notNull().default(0),
  },
  (t) => [uniqueIndex("anon_net_usage_net_day_idx").on(t.net, t.day)],
);

export const CRAWL_STATUSES = ["fetched", "skipped", "failed", "changed"] as const;
export type CrawlStatus = (typeof CRAWL_STATUSES)[number];

/**
 * Durable crawl bookkeeping: one row per source URL, upserted by the scrapers
 * so scheduled runs know what has already been fetched (and whether the
 * JSON-LD Recipe changed since, via content_hash = sha256 of the Recipe object).
 */
export const crawlLog = pgTable(
  "crawl_log",
  {
    id: serial("id").primaryKey(),
    source: text("source").notNull(),
    url: text("url").notNull(),
    status: text("status").$type<CrawlStatus>().notNull(),
    httpStatus: integer("http_status"),
    contentHash: text("content_hash"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
    recipeSlug: text("recipe_slug"),
    error: text("error"),
    runId: text("run_id"),
  },
  (t) => [
    uniqueIndex("crawl_log_url_idx").on(t.url),
    index("crawl_log_source_fetched_idx").on(t.source, t.fetchedAt),
  ],
);

export const REMOVAL_REASONS = ["source_request", "rights", "quality", "duplicate", "other"] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];

/**
 * Tombstones for recipes taken out of the bank. Customers poll
 * GET /api/v1/recipes/removed?since=… and must delete stored copies (see /villkor).
 * The importer refuses slugs and source URLs listed here, so a removed recipe
 * never comes back with the nightly scrape.
 */
export const removedRecipes = pgTable(
  "removed_recipes",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title"),
    sourceUrl: text("source_url"),
    reason: text("reason").$type<RemovalReason>().notNull().default("other"),
    removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("removed_recipes_slug_idx").on(t.slug),
    index("removed_recipes_source_url_idx").on(t.sourceUrl),
    index("removed_recipes_removed_at_idx").on(t.removedAt),
  ],
);

/**
 * Per-call log for real API keys (x-api-key; never anonymous or demo calls).
 * One row per served call and per 404/410; 429s are counted in api_usage only.
 * Written after the response (best effort, lib/call-log.ts). Rows older than
 * CALL_LOG_RETENTION_DAYS are purged by POST /api/admin/maintenance.
 * New table on purpose: code that reads it tolerates it not existing yet.
 */
export const apiCallLog = pgTable(
  "api_call_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    apiKeyId: integer("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    ts: timestamp("ts", { withTimezone: true }).notNull().defaultNow(),
    /** recipes.list | recipes.detail | recipes.removed | search | ingredients.list | ingredients.detail */
    endpoint: text("endpoint").notNull(),
    status: integer("status").notNull(),
    /** Recipe or ingredient slug for detail calls. */
    slug: text("slug"),
    /** offset/limit of list and search calls ("offset"/"limit" are SQL keywords, hence the prefix). */
    pageOffset: integer("page_offset"),
    pageLimit: integer("page_limit"),
    /** Any of q, category, tag, ingredient, has_image (since for recipes.removed) was set. */
    hasFilter: boolean("has_filter").notNull().default(false),
    /** Items returned by a list/search call. */
    resultCount: integer("result_count"),
  },
  (t) => [index("api_call_log_key_ts_idx").on(t.apiKeyId, t.ts), index("api_call_log_ts_idx").on(t.ts)],
);

/**
 * Which full recipes (GET /recipes/{slug} with 200) each real key has fetched.
 * Durable evidence: never purged while the key exists. recipe_id has no foreign
 * key on purpose, so removing a recipe does not erase the record; slug is kept
 * for the same reason.
 */
export const apiKeyRecipes = pgTable(
  "api_key_recipes",
  {
    apiKeyId: integer("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    recipeId: integer("recipe_id").notNull(),
    slug: text("slug").notNull(),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    hits: integer("hits").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.apiKeyId, t.recipeId] }), index("api_key_recipes_last_seen_idx").on(t.apiKeyId, t.lastSeen)],
);

/**
 * What each key holder is building, keyed by owner e-mail (lower-case), entered
 * at free sign-up or on /konto. Untrusted text: always render escaped.
 */
export const keyProjects = pgTable(
  "key_projects",
  {
    id: serial("id").primaryKey(),
    ownerEmail: text("owner_email").notNull(),
    projectName: text("project_name").notNull(),
    website: text("website"),
    description: text("description").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("key_projects_owner_email_idx").on(t.ownerEmail)],
);

export type Source = typeof sources.$inferSelect;
export type Ingredient = typeof ingredients.$inferSelect;
export type IngredientAlias = typeof ingredientAliases.$inferSelect;
export type Recipe = typeof recipes.$inferSelect;
export type RecipeIngredient = typeof recipeIngredients.$inferSelect;
export type RecipeStep = typeof recipeSteps.$inferSelect;
export type ApiKey = typeof apiKeys.$inferSelect;
export type ApiUsage = typeof apiUsage.$inferSelect;
export type ApiUsageGeo = typeof apiUsageGeo.$inferSelect;
export type AnonNetUsage = typeof anonNetUsage.$inferSelect;
export type CrawlLog = typeof crawlLog.$inferSelect;
export type StripeEvent = typeof stripeEvents.$inferSelect;
export type LoginToken = typeof loginTokens.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type RemovedRecipe = typeof removedRecipes.$inferSelect;
export type ApiCallLog = typeof apiCallLog.$inferSelect;
export type ApiKeyRecipe = typeof apiKeyRecipes.$inferSelect;
export type KeyProject = typeof keyProjects.$inferSelect;
