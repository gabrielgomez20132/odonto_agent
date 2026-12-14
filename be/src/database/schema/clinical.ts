import {
  boolean,
  date,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { locations, professionals } from "./org";
import { practices } from "./catalog";
import { patients } from "./patients";
import { appointments } from "./appointments";
import { treatmentItems } from "./treatments";
import {
  dentitionEnum,
  findingStateEnum,
  toothFindingEnum,
  toothStatusEnum,
  toothSurfaceEnum,
} from "./enums";

/**
 * Nota clinica / evolucion. Es el registro cronologico de lo que pasa en cada
 * consulta y lo que ve todo el equipo al abrir la ficha.
 */
export const clinicalNotes = pgTable(
  "clinical_notes",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    locationId: uuid().references(() => locations.id, { onDelete: "set null" }),
    /** Fecha clinica del hecho, puede diferir de createdAt. */
    noteDate: timestamp({ withTimezone: true }).notNull().defaultNow(),
    title: varchar({ length: 160 }),
    content: text().notNull(),
    /** Piezas involucradas, en notacion FDI. */
    toothNumbers: smallint().array(),
    /** Una vez firmada, la nota no se edita mas (solo se agrega una aclaracion). */
    isLocked: boolean().notNull().default(false),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("clinical_notes_patient_idx").on(t.patientId, t.noteDate)],
);

/**
 * Estado actual de cada pieza dentaria del paciente. Una fila por diente
 * presente en el odontograma (32 permanentes + 20 temporarias si aplica).
 */
export const toothStates = pgTable(
  "tooth_states",
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    /** Notacion FDI: 11-18, 21-28, 31-38, 41-48 y 51-85 para temporarias. */
    toothNumber: smallint().notNull(),
    dentition: dentitionEnum().notNull().default("permanente"),
    status: toothStatusEnum().notNull().default("presente"),
    /** Movilidad 0-3 (Miller). */
    mobility: smallint().notNull().default(0),
    notes: text(),
    updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("tooth_states_unique").on(t.patientId, t.toothNumber)],
);

/**
 * Hallazgo o practica sobre una pieza. Es el corazon del odontograma y el
 * registro cronologico de todo lo hecho: cada fila nace "diagnosticado" o
 * "planificado" y termina "realizado" con fecha y profesional.
 */
export const toothFindings = pgTable(
  "tooth_findings",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    toothNumber: smallint().notNull(),
    /** Caras afectadas; vacio si el hallazgo aplica a toda la pieza. */
    surfaces: toothSurfaceEnum().array(),
    finding: toothFindingEnum().notNull(),
    state: findingStateEnum().notNull().default("diagnosticado"),
    material: varchar({ length: 80 }),
    practiceId: uuid().references(() => practices.id, { onDelete: "set null" }),
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    /**
     * Linea del plan de tratamiento que origino este hallazgo. Permite que el
     * odontograma y el presupuesto sean la misma cosa vista de dos maneras.
     */
    treatmentItemId: uuid().references(() => treatmentItems.id, { onDelete: "set null" }),
    notes: text(),
    /** Fecha del diagnostico o de la realizacion segun el estado. */
    findingDate: date().notNull().defaultNow(),
    performedAt: timestamp({ withTimezone: true }),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tooth_findings_patient_idx").on(t.patientId, t.toothNumber),
    index("tooth_findings_state_idx").on(t.patientId, t.state),
    index("tooth_findings_date_idx").on(t.clinicId, t.findingDate),
  ],
);

/** Cabecera de un periodontograma (un relevamiento completo en una fecha). */
export const periodontalExams = pgTable(
  "periodontal_exams",
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    professionalId: uuid().references(() => professionals.id, { onDelete: "set null" }),
    examDate: date().notNull().defaultNow(),
    /** Indice de placa y de sangrado calculados sobre las mediciones. */
    plaqueIndex: smallint(),
    bleedingIndex: smallint(),
    diagnosis: text(),
    notes: text(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("perio_exams_patient_idx").on(t.patientId, t.examDate)],
);

/**
 * Mediciones periodontales de una pieza. Cada arreglo tiene 6 posiciones que
 * corresponden a los sitios mv, v, dv (vestibular) y ml, l, dl (palatino).
 */
export const periodontalMeasurements = pgTable(
  "periodontal_measurements",
  {
    id: uuid().primaryKey().defaultRandom(),
    examId: uuid()
      .notNull()
      .references(() => periodontalExams.id, { onDelete: "cascade" }),
    toothNumber: smallint().notNull(),
    /** Profundidad de sondaje en mm. */
    probingDepth: smallint().array(),
    /** Margen gingival (negativo = recesion). */
    gingivalMargin: smallint().array(),
    /** Sangrado al sondaje. */
    bleeding: boolean().array(),
    /** Placa visible. */
    plaque: boolean().array(),
    suppuration: boolean().array(),
    mobility: smallint().notNull().default(0),
    furcation: smallint().notNull().default(0),
    isMissing: boolean().notNull().default(false),
    implant: boolean().notNull().default(false),
  },
  (t) => [unique("perio_measurements_unique").on(t.examId, t.toothNumber)],
);

export type ClinicalNote = typeof clinicalNotes.$inferSelect;
export type ToothState = typeof toothStates.$inferSelect;
export type ToothFinding = typeof toothFindings.$inferSelect;
export type PeriodontalExam = typeof periodontalExams.$inferSelect;
export type PeriodontalMeasurement = typeof periodontalMeasurements.$inferSelect;
