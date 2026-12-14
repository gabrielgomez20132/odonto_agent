import { Logger } from "@nestjs/common";

/**
 * Un evento tal cual se manda afuera. Lo arma el servicio a partir del turno;
 * el driver solo lo traduce al formato del proveedor.
 */
export type OutboundEvent = {
  summary: string;
  description: string;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  /** Se cancela en vez de borrarse cuando el turno se cae. */
  cancelled: boolean;
};

export type DriverAccount = {
  id: string;
  calendarId: string;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
};

/** Tokens renovados que el servicio tiene que volver a guardar. */
export type RefreshedTokens = { accessToken: string; expiresAt: Date };

export interface CalendarDriver {
  readonly name: "google" | "simulado";
  /** Crea o actualiza el evento y devuelve su id externo. */
  upsert(
    account: DriverAccount,
    externalId: string | null,
    event: OutboundEvent,
  ): Promise<{ externalId: string; refreshed?: RefreshedTokens }>;
  remove(
    account: DriverAccount,
    externalId: string,
  ): Promise<{ refreshed?: RefreshedTokens }>;
}

/**
 * Error que el worker sabe interpretar: `retryable` decide si vuelve a la cola
 * o si la fila se marca fallida sin insistir (por ejemplo, credenciales
 * revocadas: reintentar mil veces no la va a arreglar).
 */
export class CalendarDriverError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "CalendarDriverError";
  }
}

/* ------------------------------------------------------------------ */
/* Simulado                                                            */
/* ------------------------------------------------------------------ */

/**
 * Driver de desarrollo. No sale a la red: registra lo que habria mandado y
 * devuelve un id falso. Sirve para probar todo el circuito (encolado,
 * reintentos, borrado) sin credenciales de Google.
 */
export class SimulatedCalendarDriver implements CalendarDriver {
  readonly name = "simulado" as const;
  private readonly logger = new Logger("CalendarSimulado");

  async upsert(account: DriverAccount, externalId: string | null, event: OutboundEvent) {
    const id = externalId ?? `sim-${Math.random().toString(36).slice(2, 12)}`;
    this.logger.log(
      `[${account.calendarId}] ${externalId ? "actualizar" : "crear"} ${id}: ` +
        `${event.summary} (${event.startsAt.toISOString()})${event.cancelled ? " [cancelado]" : ""}`,
    );
    return { externalId: id };
  }

  async remove(account: DriverAccount, externalId: string) {
    this.logger.log(`[${account.calendarId}] borrar ${externalId}`);
    return {};
  }
}

/* ------------------------------------------------------------------ */
/* Google Calendar                                                     */
/* ------------------------------------------------------------------ */

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_API = "https://www.googleapis.com/calendar/v3";

/**
 * Google Calendar por su API REST. Se usa `fetch` a mano en vez de la
 * libreria oficial: son tres llamadas, y evitamos meter googleapis (decenas de
 * megabytes) en la imagen de produccion.
 */
export class GoogleCalendarDriver implements CalendarDriver {
  readonly name = "google" as const;
  private readonly logger = new Logger("CalendarGoogle");

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  private async accessToken(account: DriverAccount): Promise<{ token: string; refreshed?: RefreshedTokens }> {
    const valid =
      account.accessToken &&
      account.tokenExpiresAt &&
      account.tokenExpiresAt.getTime() > Date.now() + 60_000;

    if (valid) return { token: account.accessToken! };

    if (!account.refreshToken) {
      throw new CalendarDriverError(
        "La cuenta no tiene refresh token: hay que volver a conectarla.",
        false,
      );
    }

    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: account.refreshToken,
        grant_type: "refresh_token",
      }),
    }).catch((cause: unknown) => {
      throw new CalendarDriverError(`No pudimos hablar con Google: ${String(cause)}`, true);
    });

    const payload = (await response.json().catch(() => null)) as
      | { access_token?: string; expires_in?: number; error?: string; error_description?: string }
      | null;

    if (!response.ok || !payload?.access_token) {
      // Un refresh token revocado o vencido no se arregla reintentando.
      const permanent = response.status === 400 || response.status === 401;
      throw new CalendarDriverError(
        `Google rechazo el refresh token (${response.status}): ${payload?.error_description ?? payload?.error ?? "sin detalle"}`,
        !permanent,
      );
    }

    const expiresAt = new Date(Date.now() + (payload.expires_in ?? 3600) * 1000);
    return { token: payload.access_token, refreshed: { accessToken: payload.access_token, expiresAt } };
  }

  private body(event: OutboundEvent) {
    return {
      summary: event.summary,
      description: event.description,
      location: event.location ?? undefined,
      status: event.cancelled ? "cancelled" : "confirmed",
      start: { dateTime: event.startsAt.toISOString(), timeZone: event.timezone },
      end: { dateTime: event.endsAt.toISOString(), timeZone: event.timezone },
      // El sistema es la fuente de verdad: no invitamos a nadie ni pedimos
      // que Google mande avisos, de eso se ocupan los recordatorios propios.
      reminders: { useDefault: true },
      source: { title: "Odonto" },
    };
  }

  private async call(
    token: string,
    path: string,
    init: RequestInit,
  ): Promise<{ status: number; payload: unknown }> {
    const response = await fetch(`${GOOGLE_API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    }).catch((cause: unknown) => {
      throw new CalendarDriverError(`No pudimos hablar con Google: ${String(cause)}`, true);
    });

    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    return { status: response.status, payload };
  }

  private fail(status: number, payload: unknown): never {
    const detail =
      (payload as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${status}`;
    // 401/403/404 son problemas de permisos o de datos: insistir no ayuda.
    const retryable = status === 429 || status >= 500;
    throw new CalendarDriverError(`Google respondio ${status}: ${detail}`, retryable);
  }

  async upsert(
    account: DriverAccount,
    externalId: string | null,
    event: OutboundEvent,
  ): Promise<{ externalId: string; refreshed?: RefreshedTokens }> {
    const { token, refreshed } = await this.accessToken(account);
    const calendar = encodeURIComponent(account.calendarId);

    const { status, payload } = externalId
      ? await this.call(token, `/calendars/${calendar}/events/${encodeURIComponent(externalId)}`, {
          method: "PUT",
          body: JSON.stringify(this.body(event)),
        })
      : await this.call(token, `/calendars/${calendar}/events`, {
          method: "POST",
          body: JSON.stringify(this.body(event)),
        });

    // Si el evento ya no existe afuera, lo creamos de nuevo en vez de fallar.
    if (status === 404 && externalId) {
      this.logger.warn(`El evento ${externalId} ya no existe en Google; se crea uno nuevo.`);
      return this.upsert({ ...account, accessToken: token }, null, event);
    }

    if (status < 200 || status >= 300) this.fail(status, payload);

    const id = (payload as { id?: string } | null)?.id;
    if (!id) throw new CalendarDriverError("Google no devolvio el id del evento.", true);

    return { externalId: id, refreshed };
  }

  async remove(account: DriverAccount, externalId: string) {
    const { token, refreshed } = await this.accessToken(account);
    const calendar = encodeURIComponent(account.calendarId);

    const { status, payload } = await this.call(
      token,
      `/calendars/${calendar}/events/${encodeURIComponent(externalId)}`,
      { method: "DELETE" },
    );

    // 404 y 410: el evento ya no esta, que es justo lo que queriamos.
    if (status === 404 || status === 410 || (status >= 200 && status < 300)) return { refreshed };
    this.fail(status, payload);
  }
}
