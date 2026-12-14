import {
  boolean,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { chairs, locations, professionals } from "./org";
import { practices } from "./catalog";
import { patients } from "./patients";
import { appointmentStatusEnum } from "./enums";

/**
 * Turno. Es la unidad de la agenda: siempre tiene sede, profesional y rango
 * horario; el sillon y la practica son opcionales pero permiten ver la agenda
 * en columnas por sillon o filtrada por tipo de practica.
 */
export const appointments = pgTable(
  "appointments",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    professionalId: uuid()
      .notNull()
      .references(() => professionals.id, { onDelete: "restrict" }),
    chairId: uuid().references(() => chairs.id, { onDelete: "set null" }),
    practiceId: uuid().references(() => practices.id, { onDelete: "set null" }),

    startsAt: timestamp({ withTimezone: true }).notNull(),
    endsAt: timestamp({ withTimezone: true }).notNull(),
    durationMin: smallint().notNull().default(30),

    status: appointmentStatusEnum().notNull().default("programado"),
    /** Motivo de consulta escrito por recepcion al agendar. */
    reason: varchar({ length: 240 }),
    notes: text(),
    color: varchar({ length: 9 }),

    /** Es la primera consulta del paciente: alimenta la metrica de pacientes nuevos. */
    isFirstVisit: boolean().notNull().default(false),

    /** Si es false este turno no genera recordatorios, aunque el paciente los acepte. */
    sendReminder: boolean().notNull().default(true),

    /** Sobreturno: se dio a proposito encima de otro turno y se marca en la agenda. */
    isOverbook: boolean().notNull().default(false),

    arrivedAt: timestamp({ withTimezone: true }),
    startedAt: timestamp({ withTimezone: true }),
    completedAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelReason: varchar({ length: 240 }),

    confirmedByPatientAt: timestamp({ withTimezone: true }),

    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appointments_location_range_idx").on(t.locationId, t.startsAt),
    index("appointments_professional_range_idx").on(t.professionalId, t.startsAt),
    index("appointments_chair_range_idx").on(t.chairId, t.startsAt),
    index("appointments_patient_idx").on(t.patientId, t.startsAt),
    index("appointments_status_idx").on(t.clinicId, t.status, t.startsAt),
  ],
);

/** Lista de espera: pacientes que quieren adelantar turno si se libera un hueco. */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    locationId: uuid().references(() => locations.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    practiceId: uuid().references(() => practices.id, { onDelete: "set null" }),
    preferredFrom: timestamp({ withTimezone: true }),
    preferredTo: timestamp({ withTimezone: true }),
    notes: text(),
    isResolved: boolean().notNull().default(false),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("waitlist_clinic_idx").on(t.clinicId, t.isResolved)],
);

export type Appointment = typeof appointments.$inferSelect;
export type NewAppointment = typeof appointments.$inferInsert;
