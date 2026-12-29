import { sql } from "drizzle-orm"
import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core"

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

// What a program sends instead of a password to use the API as the reader.
export const apiKeys = pgTable(
  "api_keys",
  {
    id: id(),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id, { onDelete: "cascade" }),
    name: text().notNull(),
    canWrite: boolean("can_write").notNull().default(false),
    tokenHash: text("token_hash").notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index("api_keys_reader_id_idx").on(table.readerId)]
)

export const entries = pgTable(
  "entries",
  {
    id: id(),
    readerId: integer("reader_id")
      .notNull()
      .references(() => readers.id, { onDelete: "cascade" }),
    title: text().notNull(),
    creators: text().notNull().default(""),
    url: text(),
    isbn: text(),
    venue: text(),
    doi: text(),
    fandom: text(),
    wordCount: integer("word_count"),
    startedOn: date("started_on", { mode: "string" }),
    finishedOn: date("finished_on", { mode: "string" }),
    // Markdown, and private to the reader unless notesPublic says otherwise.
    notes: text().notNull().default(""),
    // Whether whoever may see the log may read the notes as well.
    notesPublic: boolean("notes_public").notNull().default(false),
    createdAt: createdAt(),
  },
  (table) => [index("entries_reader_id_idx").on(table.readerId)]
)
