import {
  boolean,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";

/**
 * Practica / prestacion del nomenclador. Define cuanto dura por defecto,
 * cuanto sale y si se aplica sobre una pieza dentaria concreta.
 */
export const practices = pgTable(
  "practices",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** Codigo del nomenclador (ej. 01.01 consulta). */
    code: varchar({ length: 24 }).notNull(),
    name: varchar({ length: 160 }).notNull(),
    category: varchar({ length: 80 }).notNull().default("General"),
    description: text(),
    defaultDurationMin: smallint().notNull().default(30),
    basePrice: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    /** Si es true, al cargarla hay que indicar pieza (y opcionalmente caras). */
    requiresTooth: boolean().notNull().default(false),
    requiresSurfaces: boolean().notNull().default(false),
    color: varchar({ length: 9 }).notNull().default("#0ea5e9"),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("practices_clinic_idx").on(t.clinicId),
    unique("practices_code_unique").on(t.clinicId, t.code),
  ],
);

/** Obra social o prepaga. */
export const insurers = pgTable(
  "insurers",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: varchar({ length: 160 }).notNull(),
    code: varchar({ length: 40 }),
    phone: varchar({ length: 40 }),
    email: varchar({ length: 160 }),
    notes: text(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index("insurers_clinic_idx").on(t.clinicId)],
);

/** Plan concreto dentro de una obra social (ej. "310", "Plata"). */
export const insurancePlans = pgTable(
  "insurance_plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    insurerId: uuid()
      .notNull()
      .references(() => insurers.id, { onDelete: "cascade" }),
    name: varchar({ length: 120 }).notNull(),
    code: varchar({ length: 40 }),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index("insurance_plans_insurer_idx").on(t.insurerId)],
);

/**
 * Precio pactado de una practica para un plan: cuanto reconoce la obra social
 * y cuanto queda a cargo del paciente (coseguro).
 */
export const planPractices = pgTable(
  "plan_practices",
  {
    id: uuid().primaryKey().defaultRandom(),
    planId: uuid()
      .notNull()
      .references(() => insurancePlans.id, { onDelete: "cascade" }),
    practiceId: uuid()
      .notNull()
      .references(() => practices.id, { onDelete: "cascade" }),
    coveredAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    patientAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    requiresAuthorization: boolean().notNull().default(false),
  },
  (t) => [unique("plan_practices_unique").on(t.planId, t.practiceId)],
);

export type Practice = typeof practices.$inferSelect;
export type Insurer = typeof insurers.$inferSelect;
export type InsurancePlan = typeof insurancePlans.$inferSelect;
