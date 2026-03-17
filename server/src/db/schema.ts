import {
  pgTable,
  uuid,
  text,
  timestamp,
  jsonb,
  integer,
  pgEnum,
} from "drizzle-orm/pg-core";

// -- Enums --

export const sessionKeyStatusEnum = pgEnum("session_key_status", [
  "active",
  "revoked",
  "expired",
]);

// -- Users --

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  privyId: text("privy_id").notNull().unique(),
  smartAccountAddress: text("smart_account_address"),
  eoaAddress: text("eoa_address"),
  email: text("email"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// -- Session Keys --

export const sessionKeys = pgTable("session_keys", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .references(() => users.id)
    .notNull(),
  chainId: integer("chain_id").notNull(),
  sessionKeyData: jsonb("session_key_data").notNull(),
  permissions: jsonb("permissions"),
  status: sessionKeyStatusEnum("status").default("active").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// -- Chat Sessions --

export const chatSessions = pgTable("chat_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .references(() => users.id)
    .notNull(),
  title: text("title"),
  messages: jsonb("messages").default([]).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});

// -- Transactions --

export const transactions = pgTable("transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .references(() => users.id)
    .notNull(),
  chatSessionId: uuid("chat_session_id").references(() => chatSessions.id),
  chainId: integer("chain_id").notNull(),
  type: text("type").notNull(), // "deposit" | "redeem"
  vaultSymbol: text("vault_symbol").notNull(),
  amount: text("amount").notNull(),
  txHash: text("tx_hash"),
  status: text("status").notNull(), // "pending" | "submitted" | "confirmed" | "failed"
  details: jsonb("details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});
