import { sql } from "drizzle-orm"
import {
  boolean,
  date,
  foreignKey,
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
    // Whether anyone but the reader may see their log.
    isPublic: boolean("is_public").notNull().default(false),
    // Only an address the reader confirmed. Without one they cannot sign in.
    email: text(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("readers_name_lower_idx").on(sql`lower(${table.name})`),
    uniqueIndex("readers_email_lower_idx").on(sql`lower(${table.email})`),
  ]
)

// A link sent to an address, which becomes the reader's when the link is used.
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: id(),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id, { onDelete: "cascade" }),
    email: text().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("email_tokens_reader_id_idx").on(table.readerId)]
)

// A link mailed to a reader's address, which lets its holder choose a new
// password. One row per reader, so a new link replaces the one before.
export const passwordTokens = pgTable("password_tokens", {
  id: id(),
  readerId: integer("reader_id")
    .notNull()
    .unique()
    .references(() => readers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
})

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

export const works = pgTable(
  "works",
  {
    id: id(),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id, { onDelete: "cascade" }),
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
  },
  (table) => [
    index("works_reader_id_idx").on(table.readerId),
    // The target of the readings foreign key below.
    uniqueIndex("works_id_reader_id_idx").on(table.id, table.readerId),
  ]
)

export const readings = pgTable(
  "readings",
  {
    id: id(),
    workId: integer("work_id").notNull(),
    readerId: integer("reader_id").notNull(),
    startedOn: date("started_on", { mode: "string" }),
    finishedOn: date("finished_on", { mode: "string" }),
    createdAt: createdAt(),
  },
  (table) => [
    index("readings_work_id_idx").on(table.workId),
    index("readings_finished_on_idx").on(table.finishedOn),
    // A reading can only sit on a work its own reader owns.
    foreignKey({
      name: "readings_work_reader_fk",
      columns: [table.workId, table.readerId],
      foreignColumns: [works.id, works.readerId],
    }).onDelete("cascade"),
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
