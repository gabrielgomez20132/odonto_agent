import { z } from "zod";

/**
 * Contrato compartido entre be/ y fe/. Solo depende de zod, nunca de Nest ni
 * de Drizzle, para que el frontend lo pueda importar sin arrastrar el servidor.
 */

export const uuid = z.string().uuid("Identificador invalido");

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
});

export type Pagination = z.output<typeof paginationSchema>;

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
};

/** Forma de todo error que devuelve la API. */
export type ApiErrorBody = {
  statusCode: number;
  error: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export const userRoles = ["owner", "admin", "odontologo", "asistente", "recepcion"] as const;
export type UserRole = (typeof userRoles)[number];

export const ROLE_LABEL: Record<UserRole, string> = {
  owner: "Titular",
  admin: "Administracion",
  odontologo: "Odontologo/a",
  asistente: "Asistente",
  recepcion: "Recepcion",
};
