import { z } from "zod";
import { uuid } from "./common";
import { paymentMethods, type PaymentMethod } from "./treatments";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha invalida");

export const cashDayQuerySchema = z.object({
  /** yyyy-MM-dd. Por defecto, hoy. */
  date: isoDate.optional(),
  /** Sin sede, se ve todo el consultorio junto. */
  locationId: uuid.optional(),
});

export type CashDayQuery = z.output<typeof cashDayQuerySchema>;

export const cashClosureSchema = z.object({
  locationId: uuid,
  date: isoDate,
  /** Lo que se conto en el cajon al cerrar. */
  countedCash: z.coerce
    .number()
    .min(0, "El efectivo contado no puede ser negativo")
    .max(999_999_999),
  notes: z.string().trim().max(500).optional(),
});

export type CashClosureValues = z.output<typeof cashClosureSchema>;

export type CashMovementDto = {
  id: string;
  patientId: string;
  patientName: string;
  amount: number;
  method: PaymentMethod;
  isRefund: boolean;
  reference: string | null;
  notes: string | null;
  locationId: string | null;
  locationName: string | null;
  /** Quien lo cargo, que es lo primero que se pregunta cuando no cuadra. */
  createdByName: string | null;
  createdAt: string;
};

export type CashByMethodDto = {
  method: PaymentMethod;
  /** Cobros menos devoluciones. */
  amount: number;
  count: number;
};

export type CashClosureDto = {
  id: string;
  closedOn: string;
  locationId: string;
  locationName: string;
  expectedCash: number;
  countedCash: number;
  difference: number;
  totals: Record<string, number> | null;
  notes: string | null;
  closedByName: string | null;
  closedAt: string;
};

export type CashDayDto = {
  date: string;
  locationId: string | null;
  locationName: string | null;
  /** Suma de cobros, sin restar devoluciones. */
  collected: number;
  /** Devoluciones del dia, en positivo. */
  refunded: number;
  /** Lo que quedo: cobros menos devoluciones. */
  net: number;
  /** Solo efectivo: es lo unico que se cuenta en el cajon. */
  cash: number;
  byMethod: CashByMethodDto[];
  movements: CashMovementDto[];
  /** Turnos atendidos ese dia, para tener contexto al lado de la plata. */
  appointmentsDone: number;
  /** El cierre de esa fecha y sede, si ya se hizo. */
  closure: CashClosureDto | null;
  /** Sedes para el selector. */
  locations: { id: string; name: string }[];
  /** Ultimos cierres, para ver la racha de diferencias. */
  recentClosures: CashClosureDto[];
};

export const CASH_METHOD_ORDER: PaymentMethod[] = [...paymentMethods];
