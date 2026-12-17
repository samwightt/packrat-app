CREATE TYPE "public"."image_status" AS ENUM('pending', 'processing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "images" (
	"item_id" text PRIMARY KEY NOT NULL,
	"original_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"upload_key" text NOT NULL,
	"status" "image_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	CONSTRAINT "images_upload_key_unique" UNIQUE("upload_key"),
	CONSTRAINT "images_byte_size_positive" CHECK ("images"."byte_size" > 0)
);
--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;