import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

/**
 * Lee un importe escrito como lo escribe la gente: "18.500,50", "18500.5",
 * "$ 18.500", "1,234.56". Devuelve null si no se entiende.
 *
 * Cuando hay un solo separador seguido de exactamente tres digitos se asume
 * que separa miles: en un arancel, "28.500" son veintiocho mil quinientos y
 * no veintiocho con cincuenta.
 */
export function parseMoneyCell(raw: string): number | null {
  const cleaned = raw.replace(/[^\d,.-]/g, "").trim();
  if (cleaned === "") return 0;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");

  let normalized: string;
  if (lastComma !== -1 && lastDot !== -1) {
    // Con los dos separadores, el ultimo es el decimal.
    normalized =
      lastComma > lastDot
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else {
    const position = Math.max(lastComma, lastDot);
    const separator = lastComma > lastDot ? "," : ".";
    const decimals = position === -1 ? 0 : cleaned.length - position - 1;
    const onlyOne = cleaned.split(separator).length === 2;

    normalized =
      position !== -1 && onlyOne && decimals === 3
        ? cleaned.split(separator).join("") // separador de miles
        : cleaned.replace(",", ".");
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}

/** Importe en pesos, tolerante con el formato de una planilla. */
export const moneyInput = z
  .union([z.number(), z.string()])
  .transform((raw, ctx) => {
    if (typeof raw === "number") return Math.round(raw * 100) / 100;

    const value = parseMoneyCell(raw);
    if (value === null) {
      ctx.addIssue({ code: "custom", message: "Importe invalido" });
      return 0;
    }
    return value;
  })
  .refine((v) => v >= 0, "El importe no puede ser negativo")
  .refine((v) => v <= 999_999_999, "Importe demasiado grande");

const hexColor = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Usá un color en formato #rrggbb");

/* ------------------------------------------------------------------ */
/* Practicas (nomenclador)                                             */
/* ------------------------------------------------------------------ */

export const practiceSchema = z.object({
  code: z.string().trim().min(1, "Poné el codigo").max(24),
  name: z.string().trim().min(2, "Poné el nombre").max(160),
  category: z.string().trim().min(2, "Poné una categoria").max(80).default("General"),
  description: z.string().trim().max(1000).optional(),
  defaultDurationMin: z.coerce
    .number()
    .int("Los minutos van enteros")
    .min(5, "Minimo 5 minutos")
    .max(480, "Maximo 8 horas")
    .default(30),
  basePrice: moneyInput.default(0),
  requiresTooth: z.boolean().default(false),
  requiresSurfaces: z.boolean().default(false),
  color: hexColor.default("#0ea5e9"),
  isActive: z.boolean().default(true),
});

export type PracticeValues = z.output<typeof practiceSchema>;

export const practiceUpdateSchema = practiceSchema.partial();
export type PracticeUpdateValues = z.output<typeof practiceUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Obras sociales y planes                                             */
/* ------------------------------------------------------------------ */

export const insurerSchema = z.object({
  name: z.string().trim().min(2, "Poné el nombre").max(160),
  code: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().email("Email invalido").max(160).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional(),
  isActive: z.boolean().default(true),
});

export type InsurerValues = z.output<typeof insurerSchema>;

export const insurerUpdateSchema = insurerSchema.partial();
export type InsurerUpdateValues = z.output<typeof insurerUpdateSchema>;

export const insurancePlanSchema = z.object({
  name: z.string().trim().min(1, "Poné el nombre del plan").max(120),
  code: z.string().trim().max(40).optional(),
  isActive: z.boolean().default(true),
});

export type InsurancePlanValues = z.output<typeof insurancePlanSchema>;

export const insurancePlanUpdateSchema = insurancePlanSchema.partial();
export type InsurancePlanUpdateValues = z.output<typeof insurancePlanUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Precios pactados por plan                                           */
/* ------------------------------------------------------------------ */

export const planPriceSchema = z.object({
  practiceId: uuid,
  /** Lo que reconoce la obra social. */
  coveredAmount: moneyInput.default(0),
  /** Coseguro: lo que pone el paciente. */
  patientAmount: moneyInput.default(0),
  requiresAuthorization: z.boolean().default(false),
});

export type PlanPriceValues = z.output<typeof planPriceSchema>;

/**
 * Carga masiva del arancel de un plan a partir del arancel propio del
 * consultorio: "esta obra social reconoce el 70% y el resto es coseguro".
 */
export const planPriceBulkSchema = z.object({
  /** Solo las practicas de esta categoria; vacio = todas. */
  category: z.string().trim().max(80).optional(),
  coveredPct: z.coerce.number().min(0, "Minimo 0%").max(100, "Maximo 100%"),
  /** Si el resto del arancel lo paga el paciente o se pierde (bonificado). */
  chargeRemainderToPatient: z.boolean().default(true),
  requiresAuthorization: z.boolean().default(false),
  /** No pisar los precios ya cargados a mano. */
  onlyMissing: z.boolean().default(false),
});

export type PlanPriceBulkValues = z.output<typeof planPriceBulkSchema>;

/* ------------------------------------------------------------------ */
/* Importacion del nomenclador                                         */
/* ------------------------------------------------------------------ */

export const practiceImportSchema = z.object({
  /** Pegado de una planilla: CSV, punto y coma o tabulado. */
  text: z.string().min(3, "Pegá al menos una fila").max(500_000),
  /** Solo previsualizar: no escribe nada. */
  dryRun: z.boolean().default(true),
  /** Actualizar las practicas cuyo codigo ya existe. */
  updateExisting: z.boolean().default(true),
});

export type PracticeImportValues = z.output<typeof practiceImportSchema>;

/** Columnas que entiende el importador, con los nombres que suele traer una planilla. */
export const IMPORT_COLUMNS = [
  { key: "code", labels: ["codigo", "código", "code", "cod", "nomenclador"] },
  { key: "name", labels: ["nombre", "practica", "práctica", "prestacion", "prestación", "descripcion", "descripción", "name"] },
  { key: "category", labels: ["categoria", "categoría", "rubro", "grupo", "category"] },
  { key: "basePrice", labels: ["precio", "arancel", "importe", "valor", "price", "monto"] },
  { key: "defaultDurationMin", labels: ["duracion", "duración", "minutos", "min", "duration"] },
  { key: "requiresTooth", labels: ["pieza", "diente", "requierepieza", "requiere_pieza"] },
] as const;

export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];

export type ImportedRow = {
  /** Numero de linea en el texto pegado, para poder señalar el error. */
  line: number;
  code: string;
  name: string;
  category: string;
  basePrice: string;
  defaultDurationMin: string;
  requiresTooth: string;
};

export type ParsedImport = {
  /** Que columna cayo en cada posicion; null si no se reconocio. */
  columns: (ImportColumnKey | null)[];
  /** True si la primera fila eran encabezados y se descarto. */
  hadHeader: boolean;
  rows: ImportedRow[];
  /** Lineas que no se pudieron leer, con el motivo. */
  problems: { line: number; detail: string }[];
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Parte una linea respetando las comillas dobles de un CSV. */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (char === separator && !quoted) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Lee un nomenclador pegado desde una planilla.
 *
 * Vive en el contrato a proposito: la vista previa del navegador y la
 * importacion del servidor usan exactamente el mismo parser, asi que lo que se
 * ve antes de confirmar es lo que se va a guardar.
 */
export function parsePracticeImport(text: string): ParsedImport {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line, index) => ({ line: index + 1, raw: line }))
    .filter((entry) => entry.raw.trim() !== "");

  const problems: { line: number; detail: string }[] = [];
  if (lines.length === 0) return { columns: [], hadHeader: false, rows: [], problems };

  // Separador: el que mas aparece en la primera linea.
  const first = lines[0].raw;
  const separator = ([";", "\t", ","] as const)
    .map((candidate) => ({ candidate, count: first.split(candidate).length }))
    .sort((a, b) => b.count - a.count)[0].candidate;

  const headerCells = splitLine(first, separator);
  const headerKeys = headerCells.map((cell) => {
    const key = normalize(cell);
    return IMPORT_COLUMNS.find((column) => column.labels.some((label) => normalize(label) === key))?.key ?? null;
  });

  // Es encabezado si al menos dos celdas coinciden con columnas conocidas.
  const hadHeader = headerKeys.filter(Boolean).length >= 2;
  const columns: (ImportColumnKey | null)[] = hadHeader
    ? headerKeys
    : // Sin encabezado se asume el orden mas habitual de un nomenclador.
      (["code", "name", "basePrice", "category", "defaultDurationMin", "requiresTooth"] as ImportColumnKey[]).slice(
        0,
        Math.max(2, headerCells.length),
      );

  const rows: ImportedRow[] = [];
  const seen = new Set<string>();

  for (const entry of lines.slice(hadHeader ? 1 : 0)) {
    const cells = splitLine(entry.raw, separator);
    const pick = (key: ImportColumnKey): string => {
      const index = columns.indexOf(key);
      return index === -1 ? "" : (cells[index] ?? "").trim();
    };

    const code = pick("code");
    const name = pick("name");

    if (!code && !name) {
      problems.push({ line: entry.line, detail: "Fila vacia" });
      continue;
    }
    if (!code) {
      problems.push({ line: entry.line, detail: `Sin codigo: "${name}"` });
      continue;
    }
    if (!name) {
      problems.push({ line: entry.line, detail: `Sin nombre: codigo ${code}` });
      continue;
    }
    if (seen.has(code.toUpperCase())) {
      problems.push({ line: entry.line, detail: `Codigo repetido en el pegado: ${code}` });
      continue;
    }
    seen.add(code.toUpperCase());

    rows.push({
      line: entry.line,
      code,
      name,
      category: pick("category"),
      basePrice: pick("basePrice"),
      defaultDurationMin: pick("defaultDurationMin"),
      requiresTooth: pick("requiresTooth"),
    });
  }

  return { columns, hadHeader, rows, problems };
}

/** Interpreta un "si"/"no"/"x" de planilla. */
export function truthyCell(value: string): boolean {
  const normalized = normalize(value);
  return ["si", "sí", "s", "x", "true", "1", "verdadero", "yes"].includes(normalized);
}

export type PracticeImportResultDto = {
  dryRun: boolean;
  created: number;
  updated: number;
  /** Filas que ya existian y se dejaron como estaban. */
  skipped: number;
  problems: { line: number; detail: string }[];
  /** Muestra de lo que se va a hacer, para la vista previa. */
  preview: {
    line: number;
    code: string;
    name: string;
    category: string;
    basePrice: number;
    defaultDurationMin: number;
    requiresTooth: boolean;
    action: "crear" | "actualizar" | "sin cambios";
  }[];
};

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type PracticeDetailDto = {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  defaultDurationMin: number;
  basePrice: number;
  requiresTooth: boolean;
  requiresSurfaces: boolean;
  color: string;
  isActive: boolean;
  /** Cuantas veces se presupuesto o se realizo: decide si se puede borrar. */
  usageCount: number;
  /** En cuantos planes tiene precio pactado. */
  plansCount: number;
  createdAt: string;
};

export type InsurancePlanDetailDto = {
  id: string;
  insurerId: string;
  name: string;
  code: string | null;
  isActive: boolean;
  /** Practicas con precio pactado en este plan. */
  pricedCount: number;
  /** Pacientes con este plan cargado. */
  patientsCount: number;
};

export type InsurerDetailDto = {
  id: string;
  name: string;
  code: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  isActive: boolean;
  patientsCount: number;
  plans: InsurancePlanDetailDto[];
};

/** Una fila del arancel de un plan: la practica y lo pactado, si hay. */
export type PlanPriceRowDto = {
  practiceId: string;
  code: string;
  name: string;
  category: string;
  basePrice: number;
  /** null cuando el plan no tiene precio pactado para esa practica. */
  coveredAmount: number | null;
  patientAmount: number | null;
  requiresAuthorization: boolean;
};

export type PlanPricesDto = {
  planId: string;
  planName: string;
  insurerId: string;
  insurerName: string;
  rows: PlanPriceRowDto[];
};
