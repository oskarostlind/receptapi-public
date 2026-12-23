CREATE TABLE "stripe_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "key_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "stripe_subscription_id" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "claim_token" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "claimed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_stripe_subscription_idx" ON "api_keys" USING btree ("stripe_subscription_id");--> statement-breakpoint
CREATE INDEX "api_keys_owner_email_idx" ON "api_keys" USING btree ("owner_email");