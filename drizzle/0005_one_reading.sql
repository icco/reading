ALTER TABLE "works" ADD COLUMN "split_from" integer;--> statement-breakpoint
-- The oldest reading keeps the work, and every other one gets its own copy.
INSERT INTO "works" ("title", "creators", "url", "isbn", "venue", "doi", "fandom", "word_count", "created_at", "reader_id", "split_from")
SELECT w."title", w."creators", w."url", w."isbn", w."venue", w."doi", w."fandom", w."word_count", g."created_at", w."reader_id", g."id"
FROM "readings" g
JOIN "works" w ON w."id" = g."work_id"
WHERE EXISTS (SELECT 1 FROM "readings" o WHERE o."work_id" = g."work_id" AND o."id" < g."id")
ORDER BY g."id";--> statement-breakpoint
UPDATE "readings" g SET "work_id" = c."id" FROM "works" c WHERE c."split_from" = g."id";--> statement-breakpoint
ALTER TABLE "works" DROP COLUMN "split_from";--> statement-breakpoint
DROP INDEX "readings_work_id_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "readings_work_id_idx" ON "readings" USING btree ("work_id");