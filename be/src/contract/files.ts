import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Imagenes y estudios                                                 */
/* ------------------------------------------------------------------ */

export const fileKinds = [
  "rx_periapical",
  "rx_panoramica",
  "rx_bitewing",
  "rx_oclusal",
  "cbct",
  "foto_intraoral",
  "foto_extraoral",
  "modelo_3d",
  "consentimiento",
  "documento",
  "otro",
] as const;
export type FileKind = (typeof fileKinds)[number];

export const FILE_KIND_LABEL: Record<FileKind, string> = {
  rx_periapical: "Rx periapical",
  rx_panoramica: "Rx panoramica",
  rx_bitewing: "Rx bitewing",
  rx_oclusal: "Rx oclusal",
  cbct: "Tomografia (CBCT)",
  foto_intraoral: "Foto intraoral",
  foto_extraoral: "Foto extraoral",
  modelo_3d: "Modelo 3D",
  consentimiento: "Consentimiento",
  documento: "Documento",
  otro: "Otro",
};

/** Los tipos que se pueden elegir al subir; el consentimiento lo genera el sistema. */
export const uploadableFileKinds = fileKinds.filter((kind) => kind !== "consentimiento");

/** Lo que acepta el servidor. Se valida tambien del lado del navegador. */
export const ALLOWED_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/tiff",
  "application/pdf",
  "application/dicom",
  "application/octet-stream",
] as const;

export const MAX_FILE_BYTES = 40 * 1024 * 1024;

/**
 * Metadatos que acompanan al archivo. Viajan como campos de un formulario
 * multipart, asi que todo llega como texto y se convierte aca.
 */
export const fileUploadSchema = z.object({
  kind: z.enum(fileKinds).default("otro"),
  title: z.string().trim().max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  /** Piezas que se ven en el estudio, separadas por coma. */
  toothNumbers: z
    .union([z.string(), z.array(z.coerce.number())])
    .optional()
    .transform((value) => {
      if (value === undefined || value === "") return [] as number[];
      const list = Array.isArray(value) ? value : value.split(",");
      return list
        .map((item) => Number(String(item).trim()))
        .filter((n) => Number.isInteger(n) && n >= 11 && n <= 85);
    }),
  /** Fecha del estudio; puede ser anterior a la subida. */
  takenAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida")
    .optional()
    .or(z.literal("")),
  appointmentId: uuid.optional().nullable(),
});

export type FileUploadValues = z.output<typeof fileUploadSchema>;

export const fileUpdateSchema = z.object({
  kind: z.enum(fileKinds).optional(),
  title: z.string().trim().max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
});

export type FileUpdateValues = z.output<typeof fileUpdateSchema>;

export type PatientFileDto = {
  id: string;
  patientId: string;
  patientName: string;
  kind: FileKind;
  title: string | null;
  description: string | null;
  toothNumbers: number[] | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  /** Si tiene miniatura, la galeria la usa en vez del original. */
  hasThumbnail: boolean;
  /** True para lo que el navegador puede mostrar como imagen. */
  isImage: boolean;
  takenAt: string | null;
  createdAt: string;
  uploadedBy: string | null;
};

/** Resumen para los filtros de la galeria. */
export type FileGalleryDto = {
  items: PatientFileDto[];
  total: number;
  /** Cuantos estudios hay de cada tipo, con los filtros actuales sin el tipo. */
  byKind: { kind: FileKind; total: number }[];
};
