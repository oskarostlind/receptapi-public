CREATE TABLE "api_usage_geo" (
	"id" serial PRIMARY KEY NOT NULL,
	"api_key_id" integer NOT NULL,
	"day" date NOT NULL,
	"country" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"rejected" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "google_email" text;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "google_linked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "api_usage_geo" ADD CONSTRAINT "api_usage_geo_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_usage_geo_key_day_country_idx" ON "api_usage_geo" USING btree ("api_key_id","day","country");--> statement-breakpoint
CREATE INDEX "api_usage_geo_day_idx" ON "api_usage_geo" USING btree ("day");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_google_sub_idx" ON "accounts" USING btree ("google_sub");