import {
  boolean,
  date,
  index,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { locations, professionals } from "./org";
import { insurancePlans, practices } from "./catalog";
import { patients } from "./patients";
import { appointments } from "./appointments";
import {
  paymentMethodEnum,
  toothSurfaceEnum,
  treatmentItemStatusEnum,
  treatmentPlanStatusEnum,
} from "./enums";

/** Presupuesto / plan de tratamiento presentado al paciente. */
export const treatmentPlans = pgTable(
  "treatment_plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    planId: uuid().references(() => insurancePlans.id, { onDelete: "set null" }),
    name: varchar({ length: 160 }).notNull().default("Plan de tratamiento"),
    status: treatmentPlanStatusEnum().notNull().default("borrador"),
    notes: text(),
    totalAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    patientAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    coveredAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    presentedAt: timestamp({ withTimezone: true }),
    acceptedAt: timestamp({ withTimezone: true }),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("treatment_plans_patient_idx").on(t.patientId, t.status)],
);

/**
 * Linea del plan: una practica sobre una pieza. Cuando pasa a "realizado"
 * alimenta la produccion del panel administrativo.
 */
export const treatmentItems = pgTable(
  "treatment_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    planId: uuid().references(() => treatmentPlans.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    practiceId: uuid()
      .notNull()
      .references(() => practices.id, { onDelete: "restrict" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    locationId: uuid().references(() => locations.id, { onDelete: "set null" }),
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    toothNumber: smallint(),
    surfaces: toothSurfaceEnum().array(),
    status: treatmentItemStatusEnum().notNull().default("pendiente"),
    quantity: smallint().notNull().default(1),
    unitPrice: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    coveredAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    patientAmount: numeric({ precision: 12, scale: 2 }).notNull().default("0"),
    authorizationCode: varchar({ length: 60 }),
    notes: text(),
    performedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("treatment_items_patient_idx").on(t.patientId, t.status),
    index("treatment_items_production_idx").on(t.clinicId, t.performedAt),
    index("treatment_items_professional_idx").on(t.professionalId, t.performedAt),
  ],
);

/** Cobro registrado. Sirve para la cuenta corriente del paciente y la caja diaria. */
export const payments = pgTable(
  "payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    locationId: uuid().references(() => locations.id, { onDelete: "set null" }),
    planItemId: uuid().references(() => treatmentItems.id, { onDelete: "set null" }),
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    method: paymentMethodEnum().notNull().default("efectivo"),
    paidOn: date().notNull().defaultNow(),
    reference: varchar({ length: 80 }),
    notes: text(),
    isRefund: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_clinic_date_idx").on(t.clinicId, t.paidOn)],
);

export type TreatmentPlan = typeof treatmentPlans.$inferSelect;
export type TreatmentItem = typeof treatmentItems.$inferSelect;
export type Payment = typeof payments.$inferSelect;
