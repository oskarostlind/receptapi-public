CREATE TABLE "crawl_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"source" text NOT NULL,
	"url" text NOT NULL,
	"status" text NOT NULL,
	"http_status" integer,
	"content_hash" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipe_slug" text,
	"error" text,
	"run_id" text
);
--> statement-breakpoint
CREATE UNIQUE INDEX "crawl_log_url_idx" ON "crawl_log" USING btree ("url");--> statement-breakpoint
CREATE INDEX "crawl_log_source_fetched_idx" ON "crawl_log" USING btree ("source","fetched_at");