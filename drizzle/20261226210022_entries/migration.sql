CREATE TABLE "entries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "entries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"reader_id" integer NOT NULL,
	"title" text NOT NULL,
	"creators" text DEFAULT '' NOT NULL,
	"url" text,
	"isbn" text,
	"venue" text,
	"doi" text,
	"fandom" text,
	"word_count" integer,
	"started_on" date,
	"finished_on" date,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP TABLE "notes" CASCADE;--> statement-breakpoint
DROP TABLE "readings" CASCADE;--> statement-breakpoint
DROP TABLE "works" CASCADE;--> statement-breakpoint
ALTER TABLE "entries" ADD CONSTRAINT "entries_reader_id_readers_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."readers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "entries_reader_id_idx" ON "entries" USING btree ("reader_id");