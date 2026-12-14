import { z } from "zod";
import { uuid } from "./common";
import { toothNumberSchema, toothSurfaces } from "./odontogram";

/* ------------------------------------------------------------------ */
/* Vocabulario                                                         */
/* ------------------------------------------------------------------ */

export const planStatuses = [
  "borrador",
  "presentado",
  "aceptado",
  "en_proceso",
  "completado",
  "cancelado",
] as const;
export type PlanStatus = (typeof planStatuses)[number];

export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  borrador: "Borrador",
  presentado: "Presentado al paciente",
  aceptado: "Aceptado",
  en_proceso: "En proceso",
  completado: "Completado",
  cancelado: "Cancelado",
};

export const itemStatuses = ["pendiente", "autorizado", "realizado", "cancelado"] as const;
export type ItemStatus = (typeof itemStatuses)[number];

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  pendiente: "Pendiente",
  autorizado: "Autorizado",
  realizado: "Realizado",
  cancelado: "Cancelado",
};

export const paymentMethods = [
  "efectivo",
  "debito",
  "credito",
  "transferencia",
  "mercado_pago",
  "cheque",
  "obra_social",
  "otro",
] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  efectivo: "Efectivo",
  debito: "Debito",
  credito: "Credito",
  transferencia: "Transferencia",
  mercado_pago: "Mercado Pago",
  cheque: "Cheque",
  obra_social: "Obra social",
  otro: "Otro",
};

/* ------------------------------------------------------------------ */
/* Entradas                                                            */
/* ------------------------------------------------------------------ */

/** Importe en pesos. Se valida con dos decimales porque asi viaja a la base. */
const money = z.coerce
  .number()
  .min(0, "El importe no puede ser negativo")
  .max(999_999_999, "Importe demasiado grande")
  .transform((v) => Math.round(v * 100) / 100);

export const planSchema = z.object({
  name: z.string().trim().min(2, "Poné un nombre al plan").max(160).default("Plan de tratamiento"),
  professionalId: uuid.optional().nullable(),
  /** Plan de la obra social con el que se presupuesta. */
  insurancePlanId: uuid.optional().nullable(),
  notes: z.string().trim().max(2000).optional(),
});

export type PlanValues = z.output<typeof planSchema>;

export const planUpdateSchema = planSchema.partial().extend({
  status: z.enum(planStatuses).optional(),
});

export type PlanUpdateValues = z.output<typeof planUpdateSchema>;

/**
 * Una linea del plan. `unitPrice` es por unidad; `coveredAmount` y
 * `patientAmount` son totales de la linea, ya con la cantidad adentro. Se
 * guardan por separado porque un descuento o un coseguro hacen que no siempre
 * sumen el total.
 */
export const planItemSchema = z.object({
  practiceId: uuid,
  toothNumber: toothNumberSchema.optional().nullable(),
  surfaces: z.array(z.enum(toothSurfaces)).max(6).optional(),
  quantity: z.coerce.number().int().min(1).max(32).default(1),
  unitPrice: money,
  coveredAmount: money.default(0),
  patientAmount: money,
  professionalId: uuid.optional().nullable(),
  notes: z.string().trim().max(1000).optional(),
});

export type PlanItemValues = z.output<typeof planItemSchema>;

export const planItemUpdateSchema = planItemSchema.partial().extend({
  status: z.enum(itemStatuses).optional(),
  /** Fecha de realizacion en formato yyyy-MM-dd. */
  performedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  appointmentId: uuid.optional().nullable(),
  authorizationCode: z.string().trim().max(60).optional(),
});

export type PlanItemUpdateValues = z.output<typeof planItemUpdateSchema>;

export const paymentSchema = z.object({
  amount: money.refine((v) => v > 0, "El importe tiene que ser mayor a cero"),
  method: z.enum(paymentMethods).default("efectivo"),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida").optional(),
  locationId: uuid.optional().nullable(),
  planItemId: uuid.optional().nullable(),
  reference: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(1000).optional(),
  /** Una devolucion se guarda como pago con signo invertido. */
  isRefund: z.boolean().default(false),
});

export type PaymentValues = z.output<typeof paymentSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type PlanItemDto = {
  id: string;
  planId: string | null;
  practiceId: string;
  practiceName: string;
  practiceCode: string;
  toothNumber: number | null;
  surfaces: string[] | null;
  status: ItemStatus;
  quantity: number;
  unitPrice: number;
  coveredAmount: number;
  patientAmount: number;
  authorizationCode: string | null;
  notes: string | null;
  professionalId: string | null;
  professionalName: string | null;
  performedAt: string | null;
  createdAt: string;
};

export type TreatmentPlanDto = {
  id: string;
  name: string;
  status: PlanStatus;
  notes: string | null;
  professionalId: string | null;
  professionalName: string | null;
  insurancePlanId: string | null;
  insurancePlanName: string | null;
  totalAmount: number;
  coveredAmount: number;
  patientAmount: number;
  /** Cuanto de lo presupuestado ya se realizo. */
  doneAmount: number;
  itemsCount: number;
  doneCount: number;
  presentedAt: string | null;
  acceptedAt: string | null;
  createdAt: string;
  items: PlanItemDto[];
};

export type TreatmentPlanSummaryDto = Omit<TreatmentPlanDto, "items">;

export type PaymentDto = {
  id: string;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
  reference: string | null;
  notes: string | null;
  isRefund: boolean;
  locationId: string | null;
  planItemId: string | null;
  createdAt: string;
};

/** Un movimiento de la cuenta corriente: un cargo o un pago. */
export type AccountMovementDto = {
  kind: "cargo" | "pago";
  id: string;
  date: string;
  detail: string;
  /** Positivo suma deuda, negativo la baja. */
  amount: number;
  method: PaymentMethod | null;
  toothNumber: number | null;
};

export type AccountSummaryDto = {
  /** Suma de lo realizado que le corresponde pagar al paciente. */
  charged: number;
  /** Suma de lo cobrado, neto de devoluciones. */
  paid: number;
  /** Positivo significa que el paciente debe. */
  balance: number;
  /** Presupuestado y todavia no realizado. */
  budgeted: number;
  movements: AccountMovementDto[];
};

/** Precio sugerido para una practica segun la cobertura del paciente. */
export type PriceSuggestionDto = {
  practiceId: string;
  unitPrice: number;
  coveredAmount: number;
  patientAmount: number;
  requiresAuthorization: boolean;
  source: "plan" | "lista";
};
