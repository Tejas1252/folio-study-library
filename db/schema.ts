import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const books = sqliteTable("books", {
  id: text().primaryKey(),
  owner: text().notNull(),
  topic: text().notNull(),
  topicKey: text().notNull(),
  pages: text({ mode: "json" }).$type<import("../lib/books").BookPage[]>().notNull(),
  created: integer().notNull(),
  removed: integer({ mode: "boolean" }).notNull().default(false),
  read: integer({ mode: "boolean" }).notNull().default(false),
  summarized: integer({ mode: "boolean" }).notNull().default(false),
  completed: text({ mode: "json" }).$type<number[]>().notNull().default([]),
  readingCompleted: text({ mode: "json" }).$type<number[]>().notNull().default([]),
}, table => [uniqueIndex("books_owner_topic").on(table.owner, table.topicKey)]);

export const accounts = sqliteTable("accounts", {
  id: text().primaryKey(),
  username: text().notNull().unique(),
  salt: text().notNull(),
  passwordHash: text().notNull(),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text().primaryKey(),
  accountId: text().notNull().references(() => accounts.id, { onDelete: "cascade" }),
  expires: integer().notNull(),
});

export const authAttempts = sqliteTable("auth_attempts", {
  key: text().primaryKey(),
  window: integer().notNull(),
  count: integer().notNull(),
});
