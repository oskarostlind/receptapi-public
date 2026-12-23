ALTER TABLE "recipes" ADD COLUMN "image_key" text;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_thumb_key" text;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_model" text;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_generated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_width" integer;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_height" integer;--> statement-breakpoint
ALTER TABLE "recipes" ADD COLUMN "image_created_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "recipes_has_image_idx" ON "recipes" USING btree ("id") WHERE "recipes"."image_key" is not null;