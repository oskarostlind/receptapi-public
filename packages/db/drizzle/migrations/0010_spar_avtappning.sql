CREATE TABLE "api_call_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"api_key_id" integer NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"endpoint" text NOT NULL,
	"status" integer NOT NULL,
	"slug" text,
	"page_offset" integer,
	"page_limit" integer,
	"has_filter" boolean DEFAULT false NOT NULL,
	"result_count" integer
);
--> statement-breakpoint
CREATE TABLE "api_key_recipes" (
	"api_key_id" integer NOT NULL,
	"recipe_id" integer NOT NULL,
	"slug" text NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "api_key_recipes_api_key_id_recipe_id_pk" PRIMARY KEY("api_key_id","recipe_id")
);
--> statement-breakpoint
CREATE TABLE "key_projects" (
	"id" serial PRIMARY KEY NOT NULL,
	"owner_email" text NOT NULL,
	"project_name" text NOT NULL,
	"website" text,
	"description" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_call_log" ADD CONSTRAINT "api_call_log_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_key_recipes" ADD CONSTRAINT "api_key_recipes_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_call_log_key_ts_idx" ON "api_call_log" USING btree ("api_key_id","ts");--> statement-breakpoint
CREATE INDEX "api_call_log_ts_idx" ON "api_call_log" USING btree ("ts");--> statement-breakpoint
CREATE INDEX "api_key_recipes_last_seen_idx" ON "api_key_recipes" USING btree ("api_key_id","last_seen");--> statement-breakpoint
CREATE UNIQUE INDEX "key_projects_owner_email_idx" ON "key_projects" USING btree ("owner_email");