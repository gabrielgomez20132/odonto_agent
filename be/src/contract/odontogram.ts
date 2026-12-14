import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Vocabulario clinico                                                 */
/* ------------------------------------------------------------------ */

export const dentitions = ["permanente", "temporaria"] as const;
export type Dentition = (typeof dentitions)[number];

/** Estado global de la pieza, lo que aplica al diente entero. */
export const toothStatuses = [
  "presente",
  "ausente",
  "a_extraer",
  "extraido",
  "implante",
  "corona",
  "protesis",
  "en_erupcion",
  "retenido",
] as const;
export type ToothStatus = (typeof toothStatuses)[number];

export const TOOTH_STATUS_LABEL: Record<ToothStatus, string> = {
  presente: "Presente",
  ausente: "Ausente",
  a_extraer: "Indicada para extraccion",
  extraido: "Extraida",
  implante: "Implante",
  corona: "Corona",
  protesis: "Protesis",
  en_erupcion: "En erupcion",
  retenido: "Retenida",
};

export const toothSurfaces = [
  "oclusal",
  "mesial",
  "distal",
  "vestibular",
  "lingual",
  "palatina",
  "incisal",
  "cervical",
] as const;
export type ToothSurface = (typeof toothSurfaces)[number];

export const SURFACE_LABEL: Record<ToothSurface, string> = {
  oclusal: "Oclusal",
  mesial: "Mesial",
  distal: "Distal",
  vestibular: "Vestibular",
  lingual: "Lingual",
  palatina: "Palatina",
  incisal: "Incisal",
  cervical: "Cervical",
};

/** Hallazgo o practica registrada sobre una pieza. */
export const toothFindings = [
  "caries",
  "restauracion",
  "corona",
  "sellador",
  "extraccion",
  "conducto",
  "implante",
  "protesis_fija",
  "protesis_removible",
  "puente",
  "perno",
  "fractura",
  "movilidad",
  "ausente",
  "diastema",
  "recesion",
  "otro",
] as const;
export type ToothFinding = (typeof toothFindings)[number];

export const FINDING_LABEL: Record<ToothFinding, string> = {
  caries: "Caries",
  restauracion: "Restauracion",
  corona: "Corona",
  sellador: "Sellador",
  extraccion: "Extraccion",
  conducto: "Tratamiento de conducto",
  implante: "Implante",
  protesis_fija: "Protesis fija",
  protesis_removible: "Protesis removible",
  puente: "Puente",
  perno: "Perno",
  fractura: "Fractura",
  movilidad: "Movilidad",
  ausente: "Pieza ausente",
  diastema: "Diastema",
  recesion: "Recesion gingival",
  otro: "Otro",
};

/**
 * Hallazgos que se cargan sobre una cara concreta. El resto aplica a la pieza
 * entera y se dibuja como simbolo encima del diente.
 */
export const SURFACE_FINDINGS: ToothFinding[] = ["caries", "restauracion", "sellador", "fractura"];

export const findingStates = [
  "diagnosticado",
  "planificado",
  "en_proceso",
  "realizado",
  "anulado",
] as const;
export type FindingState = (typeof findingStates)[number];

export const FINDING_STATE_LABEL: Record<FindingState, string> = {
  diagnosticado: "Diagnosticado",
  planificado: "Planificado",
  en_proceso: "En proceso",
  realizado: "Realizado",
  anulado: "Anulado",
};

/**
 * Convencion argentina del odontograma: rojo lo que hay que hacer, azul lo
 * que ya se hizo. El color lo define el estado, no el tipo de hallazgo.
 */
export function isPending(state: FindingState): boolean {
  return state === "diagnosticado" || state === "planificado" || state === "en_proceso";
}

/* ------------------------------------------------------------------ */
/* Entradas                                                            */
/* ------------------------------------------------------------------ */

export const toothNumberSchema = z
  .number()
  .int()
  .min(11, "Numero de pieza invalido")
  .max(85, "Numero de pieza invalido");

export const toothStateSchema = z.object({
  status: z.enum(toothStatuses),
  dentition: z.enum(dentitions).default("permanente"),
  /** Movilidad de Miller, 0 a 3. */
  mobility: z.coerce.number().int().min(0).max(3).default(0),
  notes: z.string().trim().max(1000).optional(),
});

export type ToothStateValues = z.output<typeof toothStateSchema>;

export const findingSchema = z.object({
  toothNumber: toothNumberSchema,
  finding: z.enum(toothFindings),
  state: z.enum(findingStates).default("diagnosticado"),
  surfaces: z.array(z.enum(toothSurfaces)).max(6).optional(),
  material: z.string().trim().max(80).optional(),
  practiceId: uuid.optional().nullable(),
  professionalId: uuid.optional().nullable(),
  appointmentId: uuid.optional().nullable(),
  notes: z.string().trim().max(2000).optional(),
  /** Fecha del hallazgo en formato yyyy-MM-dd. */
  findingDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida")
    .optional(),
});

export type FindingValues = z.output<typeof findingSchema>;

export const findingUpdateSchema = findingSchema.partial().omit({ toothNumber: true });
export type FindingUpdateValues = z.output<typeof findingUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Periodontograma                                                     */
/* ------------------------------------------------------------------ */

/**
 * Seis sitios por pieza. Los tres primeros son por vestibular y los tres
 * ultimos por palatino o lingual, en el orden en que se sondea.
 */
export const perioSites = ["mv", "v", "dv", "ml", "l", "dl"] as const;
export type PerioSite = (typeof perioSites)[number];

export const PERIO_SITE_LABEL: Record<PerioSite, string> = {
  mv: "Mesio-vestibular",
  v: "Vestibular",
  dv: "Disto-vestibular",
  ml: "Mesio-palatino",
  l: "Palatino",
  dl: "Disto-palatino",
};

const sixNumbers = z.array(z.coerce.number().int().min(-10).max(20)).length(6);
const sixBooleans = z.array(z.boolean()).length(6);

export const perioMeasurementSchema = z.object({
  toothNumber: toothNumberSchema,
  /** Profundidad de sondaje en mm, un valor por sitio. */
  probingDepth: sixNumbers,
  /** Margen gingival: negativo es recesion. */
  gingivalMargin: sixNumbers.optional(),
  bleeding: sixBooleans.optional(),
  plaque: sixBooleans.optional(),
  suppuration: sixBooleans.optional(),
  mobility: z.coerce.number().int().min(0).max(3).default(0),
  furcation: z.coerce.number().int().min(0).max(3).default(0),
  isMissing: z.boolean().default(false),
  implant: z.boolean().default(false),
});

export type PerioMeasurementValues = z.output<typeof perioMeasurementSchema>;

export const perioExamSchema = z.object({
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida").optional(),
  professionalId: uuid.optional().nullable(),
  diagnosis: z.string().trim().max(2000).optional(),
  notes: z.string().trim().max(2000).optional(),
  measurements: z.array(perioMeasurementSchema).min(1, "Carga al menos una pieza"),
});

export type PerioExamValues = z.output<typeof perioExamSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type ToothStateDto = {
  toothNumber: number;
  dentition: Dentition;
  status: ToothStatus;
  mobility: number;
  notes: string | null;
  updatedAt: string | null;
};

export type ToothFindingDto = {
  id: string;
  toothNumber: number;
  finding: ToothFinding;
  state: FindingState;
  surfaces: ToothSurface[] | null;
  material: string | null;
  notes: string | null;
  findingDate: string;
  performedAt: string | null;
  practiceId: string | null;
  practiceName: string | null;
  professionalId: string | null;
  professionalName: string | null;
  createdAt: string;
};

export type OdontogramDto = {
  patientId: string;
  teeth: ToothStateDto[];
  findings: ToothFindingDto[];
};

export type PerioMeasurementDto = {
  toothNumber: number;
  probingDepth: number[];
  gingivalMargin: number[];
  bleeding: boolean[];
  plaque: boolean[];
  suppuration: boolean[];
  mobility: number;
  furcation: number;
  isMissing: boolean;
  implant: boolean;
};

export type PerioExamDto = {
  id: string;
  examDate: string;
  professionalId: string | null;
  professionalName: string | null;
  diagnosis: string | null;
  notes: string | null;
  /** Porcentaje de sitios con placa y con sangrado, calculados al guardar. */
  plaqueIndex: number | null;
  bleedingIndex: number | null;
  createdAt: string;
  measurements: PerioMeasurementDto[];
};

export type PerioExamSummaryDto = Omit<PerioExamDto, "measurements"> & {
  teethCount: number;
  deepSites: number;
};
