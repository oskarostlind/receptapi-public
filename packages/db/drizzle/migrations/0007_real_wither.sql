CREATE TABLE "removed_recipes" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text,
	"source_url" text,
	"reason" text DEFAULT 'other' NOT NULL,
	"removed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "removed_recipes_slug_idx" ON "removed_recipes" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "removed_recipes_source_url_idx" ON "removed_recipes" USING btree ("source_url");--> statement-breakpoint
CREATE INDEX "removed_recipes_removed_at_idx" ON "removed_recipes" USING btree ("removed_at");