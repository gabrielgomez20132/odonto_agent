import {
  bigint,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { users } from "./auth";
import { patients } from "./patients";
import { appointments } from "./appointments";
import { fileKindEnum } from "./enums";

/**
 * Radiografia, foto clinica o documento del paciente.
 * El binario vive en el storage (local o S3); aca queda la referencia y los
 * metadatos con los que se filtra: paciente, tipo de estudio, fecha y piezas.
 */
export const patientFiles = pgTable(
  "patient_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    kind: fileKindEnum().notNull().default("otro"),
    title: varchar({ length: 160 }),
    description: text(),
    /** Piezas que se ven en el estudio, notacion FDI. */
    toothNumbers: smallint().array(),
    /** Clave en el storage: local -> ruta relativa, s3 -> object key. */
    storageKey: text().notNull(),
    /** Miniatura generada al subir. */
    thumbnailKey: text(),
    mimeType: varchar({ length: 120 }).notNull(),
    sizeBytes: bigint({ mode: "number" }).notNull().default(0),
    width: integer(),
    height: integer(),
    /** Fecha en que se tomo el estudio (puede ser anterior a la subida). */
    takenAt: timestamp({ withTimezone: true }),
    uploadedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("patient_files_patient_idx").on(t.patientId, t.createdAt),
    index("patient_files_kind_idx").on(t.patientId, t.kind),
  ],
);

export type PatientFile = typeof patientFiles.$inferSelect;
export type NewPatientFile = typeof patientFiles.$inferInsert;
