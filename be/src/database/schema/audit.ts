import { index, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { auditActionEnum } from "./enums";

/**
 * Traza de cambios sobre datos clinicos. La historia clinica es un documento
 * legal: quien toco que y cuando tiene que quedar registrado.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid().references(() => clinics.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    action: auditActionEnum().notNull(),
    entity: varchar({ length: 80 }).notNull(),
    entityId: varchar({ length: 80 }),
    /** Diferencia aplicada, en formato { campo: [antes, despues] }. */
    changes: jsonb(),
    ip: varchar({ length: 60 }),
    userAgent: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_clinic_idx").on(t.clinicId, t.createdAt),
    index("audit_log_entity_idx").on(t.entity, t.entityId),
  ],
);

export type AuditEntry = typeof auditLog.$inferSelect;
