CREATE TABLE "notes" (
	"item_id" text PRIMARY KEY NOT NULL,
	"body_text" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;