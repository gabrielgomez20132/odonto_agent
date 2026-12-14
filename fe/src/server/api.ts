import "server-only";
import { SignJWT } from "jose";
import type { ApiErrorBody } from "@odonto/be/contract";
import { env } from "@/lib/env";
import { getCurrentUser, type SessionUser } from "./session";

/** Error de la API con el status y los errores por campo que devolvio be/. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors?: Record<string, string[]>,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isConflict(): boolean {
    return this.status === 409;
  }

  get isNotFound(): boolean {
    return this.status === 404;
  }
}

/**
 * Token de servicio: vive 60 segundos y se firma por request con los datos de
 * la sesion. No hay que revocarlo porque si el usuario pierde la sesion en
 * fe/, deja de firmarse.
 */
async function signServiceToken(user: SessionUser): Promise<string> {
  const config = env();
  const secret = new TextEncoder().encode(config.SERVICE_JWT_SECRET);

  return new SignJWT({
    email: user.email,
    role: user.role,
    clinicId: user.clinicId,
    professionalId: user.professionalId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(config.SERVICE_JWT_ISSUER)
    .setAudience(config.SERVICE_JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(secret);
}

type RequestOptions = {
  /** Usuario a usar en vez del de la sesion (para llamadas ya autenticadas). */
  user?: SessionUser;
  /** Parametros de query; los undefined se descartan. */
  query?: Record<string, string | number | boolean | undefined | null>;
  /** Cabeceras extra. Se usa para pasarle a be/ la IP real del navegador. */
  headers?: Record<string, string | undefined>;
  /** Cache de Next. Por defecto no cachea: son datos clinicos que cambian. */
  cache?: RequestCache;
  revalidate?: number;
  tags?: string[];
};

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const base = env().API_URL.replace(/\/$/, "");
  const url = new URL(`${base}${path.startsWith("/") ? path : `/${path}`}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    url.searchParams.set(key, String(value));
  }

  return url.toString();
}

function cleanHeaders(headers: Record<string, string | undefined> = {}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const user = options.user ?? (await getCurrentUser());
  if (!user) throw new ApiError(401, "No hay sesion activa.");

  const token = await signServiceToken(user);

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...cleanHeaders(options.headers),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: options.cache ?? "no-store",
      next: options.revalidate !== undefined || options.tags ? { revalidate: options.revalidate, tags: options.tags } : undefined,
    });
  } catch (cause) {
    // La API caida es el error mas comun en desarrollo: conviene decirlo claro.
    throw new ApiError(503, `No pudimos conectar con la API en ${env().API_URL}. ¿Esta levantada?`, undefined, cause);
  }

  if (response.status === 204) return undefined as T;

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(
      response.status,
      error.message ?? `La API respondio ${response.status}.`,
      error.fieldErrors,
      payload,
    );
  }

  return payload as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>("GET", path, undefined, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("POST", path, body, options),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("PATCH", path, body, options),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>("PUT", path, body, options),
  delete: <T>(path: string, options?: RequestOptions) => request<T>("DELETE", path, undefined, options),
};

/**
 * Subida de archivos. El `FormData` viaja tal cual: no se toca el
 * Content-Type, porque el navegador ya le puso el boundary correcto.
 */
export async function apiUpload<T>(path: string, form: FormData, options: RequestOptions = {}): Promise<T> {
  const user = options.user ?? (await getCurrentUser());
  if (!user) throw new ApiError(401, "No hay sesion activa.");

  const token = await signServiceToken(user);

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, ...cleanHeaders(options.headers) },
      body: form,
      cache: "no-store",
    });
  } catch (cause) {
    throw new ApiError(503, `No pudimos conectar con la API en ${env().API_URL}.`, undefined, cause);
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(
      response.status,
      error.message ?? `La API respondio ${response.status}.`,
      error.fieldErrors,
      payload,
    );
  }

  return payload as T;
}

/**
 * Respuesta cruda de la API, para lo que no es JSON: hoy, el PDF del
 * consentimiento firmado. El binario nunca pasa por el navegador sin sesion.
 */
export async function apiRaw(path: string, options: RequestOptions = {}): Promise<Response> {
  const user = options.user ?? (await getCurrentUser());
  if (!user) throw new ApiError(401, "No hay sesion activa.");

  const token = await signServiceToken(user);
  const response = await fetch(buildUrl(path, options.query), {
    headers: { Authorization: `Bearer ${token}`, ...cleanHeaders(options.headers) },
    cache: "no-store",
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as Partial<ApiErrorBody> | null;
    throw new ApiError(response.status, payload?.message ?? `La API respondio ${response.status}.`);
  }

  return response;
}

/**
 * Llamada sin sesion, autenticada con la clave de servicio. La usa Auth.js
 * para validar credenciales, que es justo cuando todavia no hay usuario.
 */
export async function apiServiceCall<T>(path: string, body: unknown): Promise<T> {
  const config = env();

  const response = await fetch(buildUrl(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-service-key": config.SERVICE_JWT_SECRET,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = (payload ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, error.message ?? `La API respondio ${response.status}.`, error.fieldErrors, payload);
  }

  return payload as T;
}
