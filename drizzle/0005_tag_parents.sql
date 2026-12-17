CREATE TABLE "tag_parents" (
	"child_id" text NOT NULL,
	"parent_id" text NOT NULL,
	CONSTRAINT "tag_parents_child_id_parent_id_pk" PRIMARY KEY("child_id","parent_id")
);
--> statement-breakpoint
ALTER TABLE "tag_parents" ADD CONSTRAINT "tag_parents_child_id_tags_id_fk" FOREIGN KEY ("child_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag_parents" ADD CONSTRAINT "tag_parents_parent_id_tags_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tag_parents_parent_id_idx" ON "tag_parents" USING btree ("parent_id");