ALTER TABLE "readers" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Everyone here before sign-up had a public log.
UPDATE "readers" SET "is_public" = true;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "reader_id" integer;--> statement-breakpoint
ALTER TABLE "works" ADD COLUMN "copied_from" integer;--> statement-breakpoint
-- A work goes to the reader who logged it first.
UPDATE "works" w SET "reader_id" = (SELECT r."reader_id" FROM "readings" r WHERE r."work_id" = w."id" ORDER BY r."created_at", r."id" LIMIT 1);--> statement-breakpoint
DELETE FROM "works" WHERE "reader_id" IS NULL;--> statement-breakpoint
-- Every other reader of it gets their own copy.
INSERT INTO "works" ("kind", "title", "creators", "url", "isbn", "venue", "doi", "fandom", "word_count", "created_at", "reader_id", "copied_from")
SELECT w."kind", w."title", w."creators", w."url", w."isbn", w."venue", w."doi", w."fandom", w."word_count", w."created_at", p."reader_id", w."id"
FROM (SELECT DISTINCT "work_id", "reader_id" FROM "readings") p
JOIN "works" w ON w."id" = p."work_id"
WHERE p."reader_id" <> w."reader_id"
ORDER BY w."id", p."reader_id";--> statement-breakpoint
UPDATE "readings" r SET "work_id" = c."id" FROM "works" c WHERE c."copied_from" = r."work_id" AND c."reader_id" = r."reader_id";--> statement-breakpoint
ALTER TABLE "works" DROP COLUMN "copied_from";--> statement-breakpoint
ALTER TABLE "works" ALTER COLUMN "reader_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "readings" DROP CONSTRAINT "readings_work_id_works_id_fk";--> statement-breakpoint
ALTER TABLE "readings" DROP CONSTRAINT "readings_reader_id_readers_id_fk";--> statement-breakpoint
ALTER TABLE "works" ADD CONSTRAINT "works_reader_id_readers_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."readers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "works_reader_id_idx" ON "works" USING btree ("reader_id");--> statement-breakpoint
CREATE UNIQUE INDEX "works_id_reader_id_idx" ON "works" USING btree ("id","reader_id");--> statement-breakpoint
ALTER TABLE "readings" ADD CONSTRAINT "readings_work_reader_fk" FOREIGN KEY ("work_id","reader_id") REFERENCES "public"."works"("id","reader_id") ON DELETE cascade ON UPDATE no action;