import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { AdapterAccountType } from "next-auth/adapters";
import { clinics } from "./tenant";
import { userRoleEnum } from "./enums";

/**
 * Usuario del sistema. Compatible con el adapter de Drizzle de Auth.js
 * y ademas con login por credenciales (passwordHash).
 */
export const users = pgTable(
  "users",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid().references(() => clinics.id, { onDelete: "cascade" }),
    name: varchar({ length: 160 }),
    email: varchar({ length: 160 }).notNull().unique(),
    emailVerified: timestamp({ withTimezone: true }),
    image: text(),
    passwordHash: text(),
    role: userRoleEnum().notNull().default("recepcion"),
    isActive: boolean().notNull().default(true),
    /**
     * Cuentas que usa el propio sistema (el asistente de WhatsApp). No entran
     * con contrasena y no se editan ni se borran desde la pantalla.
     */
    isSystem: boolean().notNull().default(false),
    lastLoginAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("users_clinic_idx").on(t.clinicId)],
);

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text().$type<AdapterAccountType>().notNull(),
    provider: text().notNull(),
    providerAccountId: text().notNull(),
    refresh_token: text(),
    access_token: text(),
    expires_at: integer(),
    token_type: text(),
    scope: text(),
    id_token: text(),
    session_state: text(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text().primaryKey(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp({ withTimezone: true }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text().notNull(),
    token: text().notNull(),
    expires: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
