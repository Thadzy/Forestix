CREATE TYPE "public"."land_document_status" AS ENUM('PENDING', 'VERIFIED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."land_document_type" AS ENUM('CHANOTE', 'NS3K', 'SPK401', 'PBT5', 'OTHER');--> statement-breakpoint
ALTER TYPE "public"."role_code" ADD VALUE 'FARMER';--> statement-breakpoint
CREATE TABLE "land_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"provenance" "provenance" NOT NULL,
	"plot_id" uuid NOT NULL,
	"doc_type" "land_document_type" NOT NULL,
	"doc_number" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"filename" text NOT NULL,
	"status" "land_document_status" DEFAULT 'PENDING' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	CONSTRAINT "land_documents_byte_size" CHECK ("land_documents"."byte_size" between 1 and 4000000 and "land_documents"."byte_size" = octet_length("land_documents"."bytes")),
	CONSTRAINT "land_documents_content_type" CHECK ("land_documents"."content_type" in ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "land_documents_review_fields" CHECK (("land_documents"."status" = 'PENDING' and "land_documents"."reviewed_by" is null and "land_documents"."reviewed_at" is null and "land_documents"."review_note" is null)
    or ("land_documents"."status" <> 'PENDING' and "land_documents"."reviewed_by" is not null and "land_documents"."reviewed_at" is not null
      and ("land_documents"."status" <> 'REJECTED' or ("land_documents"."review_note" is not null and btrim("land_documents"."review_note") <> ''))))
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "farmer_id" uuid;--> statement-breakpoint
ALTER TABLE "land_documents" ADD CONSTRAINT "land_documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "land_documents" ADD CONSTRAINT "land_documents_created_by_org_fk" FOREIGN KEY ("created_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "land_documents" ADD CONSTRAINT "land_documents_plot_id_org_fk" FOREIGN KEY ("plot_id","organization_id") REFERENCES "public"."plots"("id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "land_documents" ADD CONSTRAINT "land_documents_reviewed_by_org_fk" FOREIGN KEY ("reviewed_by","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "land_documents_organization_id_plot_id_created_at_index" ON "land_documents" USING btree ("organization_id","plot_id","created_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_farmer_id_org_fk" FOREIGN KEY ("farmer_id","organization_id") REFERENCES "public"."farmers"("id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_farmer_id_organization_id_index" ON "users" USING btree ("farmer_id","organization_id");
--> statement-breakpoint
CREATE FUNCTION "require_farmer_link_on_role"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Serialize role assignment with updates to the same user's farmer link.
  IF NEW.role::text = 'FARMER' THEN
    PERFORM 1 FROM users WHERE id = NEW.user_id AND organization_id = NEW.organization_id
      AND farmer_id IS NOT NULL FOR NO KEY UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'FARMER requires a farmer link' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "farmer_role_requires_link" BEFORE INSERT OR UPDATE OF role, user_id, organization_id ON "user_roles"
FOR EACH ROW EXECUTE FUNCTION "require_farmer_link_on_role"();
--> statement-breakpoint
CREATE FUNCTION "keep_farmer_link_on_user"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.farmer_id IS NULL AND EXISTS (
    SELECT 1 FROM user_roles WHERE user_id = OLD.id AND organization_id = OLD.organization_id AND role::text = 'FARMER'
  ) THEN
    RAISE EXCEPTION 'FARMER requires a farmer link' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "farmer_role_keeps_link" BEFORE UPDATE OF farmer_id ON "users"
FOR EACH ROW EXECUTE FUNCTION "keep_farmer_link_on_user"();
