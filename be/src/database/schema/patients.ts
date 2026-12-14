import {
  boolean,
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { insurancePlans, insurers } from "./catalog";
import { alertSeverityEnum, docTypeEnum, genderEnum } from "./enums";

/**
 * Paciente. Todos los datos personales y de contacto en un solo lugar.
 * La historia clinica, la cobertura y la evolucion cuelgan de esta fila.
 */
export const patients = pgTable(
  "patients",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** Numero de historia clinica visible, correlativo por clinica. */
    recordNumber: varchar({ length: 20 }),
    firstName: varchar({ length: 80 }).notNull(),
    lastName: varchar({ length: 80 }).notNull(),
    docType: docTypeEnum().notNull().default("DNI"),
    docNumber: varchar({ length: 24 }),
    birthDate: date(),
    gender: genderEnum().notNull().default("sin_dato"),
    phone: varchar({ length: 40 }),
    mobile: varchar({ length: 40 }),
    email: varchar({ length: 160 }),
    address: varchar({ length: 240 }),
    city: varchar({ length: 120 }),
    province: varchar({ length: 120 }),
    postalCode: varchar({ length: 20 }),
    occupation: varchar({ length: 120 }),
    /** Como llego el paciente: derivacion, redes, recomendacion. */
    referredBy: varchar({ length: 160 }),
    emergencyContactName: varchar({ length: 160 }),
    emergencyContactPhone: varchar({ length: 40 }),
    photoUrl: text(),
    notes: text(),
    /** Consentimiento para recibir recordatorios automaticos. */
    remindersOptIn: boolean().notNull().default(true),
    isActive: boolean().notNull().default(true),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("patients_clinic_idx").on(t.clinicId),
    index("patients_lastname_idx").on(t.clinicId, t.lastName),
    unique("patients_doc_unique").on(t.clinicId, t.docType, t.docNumber),
    unique("patients_record_unique").on(t.clinicId, t.recordNumber),
  ],
);

/**
 * Cobertura del paciente. Puede tener mas de una (obra social + prepaga) y una
 * marcada como principal, que es la que se propone al facturar un turno.
 */
export const patientCoverages = pgTable(
  "patient_coverages",
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    insurerId: uuid()
      .notNull()
      .references(() => insurers.id, { onDelete: "restrict" }),
    planId: uuid().references(() => insurancePlans.id, { onDelete: "set null" }),
    memberNumber: varchar({ length: 60 }),
    validFrom: date(),
    validTo: date(),
    isPrimary: boolean().notNull().default(false),
    notes: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("patient_coverages_patient_idx").on(t.patientId)],
);

/**
 * Historia clinica general (antecedentes). Una fila por paciente que se va
 * actualizando; los cambios quedan en audit_log.
 */
export const medicalRecords = pgTable("medical_records", {
  patientId: uuid()
    .primaryKey()
    .references(() => patients.id, { onDelete: "cascade" }),
  bloodType: varchar({ length: 8 }),
  allergies: text(),
  currentMedication: text(),
  surgeries: text(),
  familyHistory: text(),
  observations: text(),
  /** Antecedentes marcados con checkbox en el formulario. */
  conditions: jsonb().$type<MedicalConditions>().notNull().default({}),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type MedicalConditions = {
  diabetes?: boolean;
  hipertension?: boolean;
  cardiopatia?: boolean;
  fiebreReumatica?: boolean;
  hepatitis?: boolean;
  hiv?: boolean;
  asma?: boolean;
  epilepsia?: boolean;
  anticoagulantes?: boolean;
  bifosfonatos?: boolean;
  embarazo?: boolean;
  lactancia?: boolean;
  tabaquismo?: boolean;
  alcoholismo?: boolean;
  problemasRenales?: boolean;
  problemasTiroideos?: boolean;
  cancer?: boolean;
  radioterapia?: boolean;
  anemia?: boolean;
  bruxismo?: boolean;
};

/**
 * Alerta medica destacada. Se muestra fija en la ficha y al abrir el turno
 * (ej. "alergia a penicilina", "toma anticoagulantes").
 */
export const medicalAlerts = pgTable(
  "medical_alerts",
  {
    id: uuid().primaryKey().defaultRandom(),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    severity: alertSeverityEnum().notNull().default("advertencia"),
    label: varchar({ length: 160 }).notNull(),
    detail: text(),
    isActive: boolean().notNull().default(true),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("medical_alerts_patient_idx").on(t.patientId)],
);

export type Patient = typeof patients.$inferSelect;
export type NewPatient = typeof patients.$inferInsert;
export type PatientCoverage = typeof patientCoverages.$inferSelect;
export type MedicalRecord = typeof medicalRecords.$inferSelect;
export type MedicalAlert = typeof medicalAlerts.$inferSelect;
