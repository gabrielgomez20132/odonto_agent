import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";

/**
 * Sede / sucursal. Una clinica puede operar en varias direcciones y toda la
 * agenda, los sillones y los turnos se filtran por sede.
 */
export const locations = pgTable(
  "locations",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: varchar({ length: 120 }).notNull(),
    address: varchar({ length: 240 }),
    city: varchar({ length: 120 }),
    province: varchar({ length: 120 }),
    postalCode: varchar({ length: 20 }),
    phone: varchar({ length: 40 }),
    timezone: varchar({ length: 64 }).notNull().default("America/Argentina/Buenos_Aires"),
    color: varchar({ length: 9 }).notNull().default("#0ea5e9"),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("locations_clinic_idx").on(t.clinicId)],
);

/**
 * Sillon (o box / consultorio fisico) dentro de una sede.
 * La agenda diaria se puede ver en columnas por sillon.
 */
export const chairs = pgTable(
  "chairs",
  {
    id: uuid().primaryKey().defaultRandom(),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    name: varchar({ length: 80 }).notNull(),
    color: varchar({ length: 9 }).notNull().default("#94a3b8"),
    sortOrder: smallint().notNull().default(0),
    isActive: boolean().notNull().default(true),
  },
  (t) => [index("chairs_location_idx").on(t.locationId)],
);

/**
 * Profesional (odontologo/a). Puede o no tener usuario para entrar al sistema:
 * un profesional que solo se agenda no necesita login.
 */
export const professionals = pgTable(
  "professionals",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    firstName: varchar({ length: 80 }).notNull(),
    lastName: varchar({ length: 80 }).notNull(),
    /** Matricula profesional. */
    licenseNumber: varchar({ length: 40 }),
    specialty: varchar({ length: 120 }),
    email: varchar({ length: 160 }),
    phone: varchar({ length: 40 }),
    /** Color con el que se pinta en la agenda. */
    color: varchar({ length: 9 }).notNull().default("#6366f1"),
    /** Porcentaje que se lleva el profesional sobre lo producido. */
    commissionPct: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("professionals_clinic_idx").on(t.clinicId)],
);

/** En que sedes atiende cada profesional. */
export const professionalLocations = pgTable(
  "professional_locations",
  {
    professionalId: uuid()
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.professionalId, t.locationId] })],
);

/**
 * Franja horaria habitual de atencion. Alimenta la grilla de la agenda y la
 * validacion "este turno cae fuera del horario del profesional".
 * weekday: 0 = domingo ... 6 = sabado.
 */
export const workingHours = pgTable(
  "working_hours",
  {
    id: uuid().primaryKey().defaultRandom(),
    professionalId: uuid()
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    weekday: smallint().notNull(),
    startTime: time().notNull(),
    endTime: time().notNull(),
    isActive: boolean().notNull().default(true),
  },
  (t) => [
    index("working_hours_prof_idx").on(t.professionalId, t.weekday),
    unique("working_hours_unique").on(t.professionalId, t.locationId, t.weekday, t.startTime),
  ],
);

/**
 * Bloqueos de agenda: vacaciones, feriados, congresos, mantenimiento del sillon.
 * Si professionalId y chairId son null, el bloqueo aplica a toda la sede.
 */
export const scheduleBlocks = pgTable(
  "schedule_blocks",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    locationId: uuid().references(() => locations.id, { onDelete: "cascade" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "cascade" }),
    chairId: uuid().references(() => chairs.id, { onDelete: "cascade" }),
    reason: varchar({ length: 160 }).notNull(),
    notes: text(),
    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("schedule_blocks_range_idx").on(t.locationId, t.startsAt, t.endsAt)],
);

export type Location = typeof locations.$inferSelect;
export type Chair = typeof chairs.$inferSelect;
export type Professional = typeof professionals.$inferSelect;
export type WorkingHour = typeof workingHours.$inferSelect;
export type ScheduleBlock = typeof scheduleBlocks.$inferSelect;
