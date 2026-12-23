CREATE TABLE "anon_net_usage" (
	"id" serial PRIMARY KEY NOT NULL,
	"net" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"rejected" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "client_net" text;--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "user_agent" text;--> statement-breakpoint
ALTER TABLE "api_usage" ADD COLUMN "rejected" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "anon_net_usage_net_day_idx" ON "anon_net_usage" USING btree ("net","day");--> statement-breakpoint
CREATE INDEX "api_keys_client_net_idx" ON "api_keys" USING btree ("client_net");--> statement-breakpoint
-- Historik: anrop över dagsgränsen räknades tidigare som förbrukning. Flytta överskottet till "rejected".
UPDATE "api_usage" AS u SET "rejected" = u."count" - k."daily_limit", "count" = k."daily_limit" FROM "api_keys" AS k WHERE k."id" = u."api_key_id" AND u."count" > k."daily_limit";