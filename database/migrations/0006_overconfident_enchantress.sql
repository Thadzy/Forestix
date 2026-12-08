CREATE TABLE "imagery_cache" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plot_id" uuid NOT NULL,
	"month" text NOT NULL,
	"geometry_key" text NOT NULL,
	"scene_id" text NOT NULL,
	"captured_at" text,
	"cloud" double precision,
	"png" "bytea",
	"ndvi" "bytea",
	"empty_reason" text,
	"checked_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "imagery_cache_plot_month_geometry_scene_key" UNIQUE("plot_id","month","geometry_key","scene_id"),
	CONSTRAINT "imagery_cache_image_size" CHECK (octet_length("imagery_cache"."png") < 1000000 and octet_length("imagery_cache"."ndvi") <= 262144)
);
--> statement-breakpoint
ALTER TABLE "imagery_cache" ADD CONSTRAINT "imagery_cache_plot_id_plots_id_fk" FOREIGN KEY ("plot_id") REFERENCES "public"."plots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "imagery_cache_month_lookup" ON "imagery_cache" USING btree ("plot_id","geometry_key","month","checked_at");