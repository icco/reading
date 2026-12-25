import { sql } from "drizzle-orm"
import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"

export const workKind = pgEnum("work_kind", ["book", "paper", "fanfic"])

const id = () => integer().primaryKey().generatedAlwaysAsIdentity()
const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

export const readers = pgTable(
  "readers",
  {
    id: id(),
    name: text().notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("readers_name_lower_idx").on(sql`lower(${table.name})`),
  ]
)

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("sessions_reader_id_idx").on(table.readerId)]
)

export const works = pgTable("works", {
  id: id(),
  kind: workKind().notNull(),
  title: text().notNull(),
  creators: text().notNull().default(""),
  url: text(),
  isbn: text(),
  venue: text(),
  doi: text(),
  fandom: text(),
  wordCount: integer("word_count"),
  createdAt: createdAt(),
})

export const readings = pgTable(
  "readings",
  {
    id: id(),
    workId: integer("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id),
    startedOn: date("started_on", { mode: "string" }),
    finishedOn: date("finished_on", { mode: "string" }),
    createdAt: createdAt(),
  },
  (table) => [
    index("readings_work_id_idx").on(table.workId),
    index("readings_finished_on_idx").on(table.finishedOn),
  ]
)

export const notes = pgTable(
  "notes",
  {
    id: id(),
    readingId: integer("reading_id")
      .notNull()
      .references(() => readings.id, { onDelete: "cascade" }),
    body: text().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("notes_reading_id_idx").on(table.readingId)]
)
