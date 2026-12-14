import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type {
  CalendarAccountDto,
  CalendarAccountUpdateValues,
  CalendarConnectValues,
  CalendarEventDto,
  CalendarStatusDto,
  CalendarSyncResultDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  appointments,
  calendarAccounts,
  calendarEvents,
  clinics,
  professionals,
} from "../../database/schema/index";
import { decryptSecret, encryptSecret, hasEncryptionKey } from "../../common/crypto";
import type { RequestUser } from "../../common/types";
import {
  CalendarDriverError,
  GoogleCalendarDriver,
  SimulatedCalendarDriver,
  type CalendarDriver,
  type OutboundEvent,
} from "./drivers";

/** Espera antes de cada reintento, en minutos. Despues de la ultima, se rinde. */
const BACKOFF_MINUTES = [1, 5, 15, 60, 180];

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);
  private readonly driver: CalendarDriver;
  readonly googleConfigured: boolean;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    config: ConfigService,
  ) {
    const clientId = config.get<string>("GOOGLE_CLIENT_ID") ?? "";
    const clientSecret = config.get<string>("GOOGLE_CLIENT_SECRET") ?? "";
    this.googleConfigured = Boolean(clientId && clientSecret);

    const requested = config.get<string>("CALENDAR_DRIVER") ?? "simulado";
    if (requested === "google" && this.googleConfigured) {
      this.driver = new GoogleCalendarDriver(clientId, clientSecret);
    } else {
      if (requested === "google") {
        this.logger.warn(
          "CALENDAR_DRIVER=google pero faltan GOOGLE_CLIENT_ID/SECRET: se usa el simulador.",
        );
      }
      this.driver = new SimulatedCalendarDriver();
    }
  }

  /* ================================================================ */
  /* Cuentas                                                           */
  /* ================================================================ */

  async status(user: RequestUser): Promise<CalendarStatusDto> {
    return {
      driver: this.driver.name,
      googleConfigured: this.googleConfigured,
      canStoreTokens: hasEncryptionKey(),
      accounts: await this.accounts(user),
    };
  }

  /**
   * Un profesional ve solo su cuenta; administracion las ve todas. Los tokens
   * nunca salen: lo unico que se informa es si la cuenta puede escribir.
   */
  async accounts(user: RequestUser): Promise<CalendarAccountDto[]> {
    const onlyMine = user.role === "odontologo" && user.professionalId;

    const rows = await this.db
      .select({
        id: calendarAccounts.id,
        professionalId: calendarAccounts.professionalId,
        firstName: professionals.firstName,
        lastName: professionals.lastName,
        provider: calendarAccounts.provider,
        calendarId: calendarAccounts.calendarId,
        accountEmail: calendarAccounts.accountEmail,
        includePatientName: calendarAccounts.includePatientName,
        syncEnabled: calendarAccounts.syncEnabled,
        hasRefreshToken: sql<boolean>`${calendarAccounts.refreshToken} is not null`,
        lastSyncAt: calendarAccounts.lastSyncAt,
        lastError: calendarAccounts.lastError,
        createdAt: calendarAccounts.createdAt,
        pending: sql<number>`(
          select count(*)::int from calendar_events ce
          where ce.account_id = ${sql.raw('"calendar_accounts"."id"')} and ce.status = 'pendiente'
        )`,
        failed: sql<number>`(
          select count(*)::int from calendar_events ce
          where ce.account_id = ${sql.raw('"calendar_accounts"."id"')} and ce.status = 'fallido'
        )`,
        synced: sql<number>`(
          select count(*)::int from calendar_events ce
          where ce.account_id = ${sql.raw('"calendar_accounts"."id"')} and ce.status = 'sincronizado'
        )`,
      })
      .from(calendarAccounts)
      .innerJoin(professionals, eq(professionals.id, calendarAccounts.professionalId))
      .where(
        and(
          eq(calendarAccounts.clinicId, user.clinicId),
          onlyMine ? eq(calendarAccounts.professionalId, user.professionalId!) : undefined,
        ),
      )
      .orderBy(asc(professionals.lastName));

    return rows.map((row) => ({
      id: row.id,
      professionalId: row.professionalId,
      professionalName: `${row.lastName}, ${row.firstName}`,
      provider: row.provider,
      calendarId: row.calendarId,
      accountEmail: row.accountEmail,
      includePatientName: row.includePatientName,
      syncEnabled: row.syncEnabled,
      isReady: row.provider === "simulado" || Boolean(row.hasRefreshToken),
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      lastError: row.lastError,
      pending: Number(row.pending),
      failed: Number(row.failed),
      synced: Number(row.synced),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * Conecta (o reconecta) el calendario de un profesional. Si vienen tokens,
   * se guardan cifrados; sin clave de cifrado la conexion se rechaza en vez de
   * guardarlos en claro.
   */
  async connect(user: RequestUser, values: CalendarConnectValues): Promise<CalendarAccountDto> {
    const professional = await this.db.query.professionals.findFirst({
      where: and(
        eq(professionals.id, values.professionalId),
        eq(professionals.clinicId, user.clinicId),
      ),
    });
    if (!professional) throw new NotFoundException("El profesional no existe");

    // Un odontologo solo conecta su propio calendario.
    if (user.role === "odontologo" && user.professionalId !== values.professionalId) {
      throw new ConflictException("Solo podés conectar tu propio calendario.");
    }

    const hasTokens = Boolean(values.accessToken || values.refreshToken);
    if (hasTokens && !hasEncryptionKey()) {
      throw new BadRequestException(
        "Falta ENCRYPTION_KEY en el servidor: sin ella no guardamos tokens de Google.",
      );
    }
    if (values.provider === "google" && !values.refreshToken) {
      throw new BadRequestException(
        "Google no devolvio refresh token. Volvé a autorizar pidiendo acceso sin conexion.",
      );
    }

    const tokenExpiresAt = values.expiresIn
      ? new Date(Date.now() + values.expiresIn * 1000)
      : null;

    const row = {
      clinicId: user.clinicId,
      professionalId: values.professionalId,
      provider: values.provider,
      calendarId: values.calendarId,
      accountEmail: values.accountEmail ?? null,
      accessToken: values.accessToken ? encryptSecret(values.accessToken) : null,
      refreshToken: values.refreshToken ? encryptSecret(values.refreshToken) : null,
      tokenExpiresAt,
      scope: values.scope ?? null,
      includePatientName: values.includePatientName,
      syncEnabled: true,
      lastError: null,
      updatedAt: new Date(),
    };

    const [saved] = await this.db
      .insert(calendarAccounts)
      .values(row)
      .onConflictDoUpdate({
        target: [
          calendarAccounts.clinicId,
          calendarAccounts.professionalId,
          calendarAccounts.provider,
        ],
        set: row,
      })
      .returning({ id: calendarAccounts.id });

    await this.resync(user, saved.id);
    return this.account(user, saved.id);
  }

  private async account(user: RequestUser, id: string): Promise<CalendarAccountDto> {
    const found = (await this.accounts(user)).find((a) => a.id === id);
    if (!found) throw new NotFoundException("La conexion no existe");
    return found;
  }

  async update(
    user: RequestUser,
    id: string,
    values: CalendarAccountUpdateValues,
  ): Promise<CalendarAccountDto> {
    await this.account(user, id);

    await this.db
      .update(calendarAccounts)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(calendarAccounts.id, id), eq(calendarAccounts.clinicId, user.clinicId)));

    // Cambiar el calendario destino o si se manda el nombre obliga a reescribir
    // los eventos futuros: lo que ya esta afuera quedo con los datos viejos.
    if (values.calendarId !== undefined || values.includePatientName !== undefined) {
      await this.resync(user, id);
    }

    return this.account(user, id);
  }

  /**
   * Desconectar borra los tokens y deja encolado el borrado de los eventos
   * futuros que el sistema habia creado: si el profesional se va, su calendario
   * no se queda con turnos del consultorio.
   */
  async disconnect(user: RequestUser, id: string): Promise<void> {
    await this.account(user, id);

    await this.db
      .update(calendarEvents)
      .set({ action: "borrar", status: "pendiente", attempts: 0, nextAttemptAt: null })
      .where(
        and(
          eq(calendarEvents.accountId, id),
          sql`${calendarEvents.externalId} is not null`,
          sql`${calendarEvents.status} <> 'cancelado'`,
        ),
      );

    await this.sync(user);

    await this.db
      .delete(calendarAccounts)
      .where(and(eq(calendarAccounts.id, id), eq(calendarAccounts.clinicId, user.clinicId)));
  }

  /* ================================================================ */
  /* Encolado                                                          */
  /* ================================================================ */

  /**
   * Marca un turno para sincronizar. Lo llama la agenda al crear, editar,
   * cambiar de estado o borrar un turno; si el profesional no tiene calendario
   * conectado no hace nada.
   */
  async enqueueAppointment(
    clinicId: string,
    appointmentId: string,
    action: "crear" | "actualizar" | "borrar" = "actualizar",
  ): Promise<void> {
    const appointment = await this.db.query.appointments.findFirst({
      where: and(eq(appointments.id, appointmentId), eq(appointments.clinicId, clinicId)),
      columns: { id: true, professionalId: true },
    });

    // Turno borrado: hay que sacar lo que ya se habia publicado afuera.
    if (!appointment) {
      await this.db
        .update(calendarEvents)
        .set({ action: "borrar", status: "pendiente", attempts: 0, nextAttemptAt: null, updatedAt: new Date() })
        .where(
          and(
            eq(calendarEvents.clinicId, clinicId),
            eq(calendarEvents.appointmentId, appointmentId),
            sql`${calendarEvents.externalId} is not null`,
          ),
        );
      return;
    }

    const accounts = await this.db.query.calendarAccounts.findMany({
      where: and(
        eq(calendarAccounts.clinicId, clinicId),
        eq(calendarAccounts.professionalId, appointment.professionalId),
        eq(calendarAccounts.syncEnabled, true),
      ),
      columns: { id: true },
    });
    if (accounts.length === 0) return;

    for (const account of accounts) {
      await this.db
        .insert(calendarEvents)
        .values({
          clinicId,
          accountId: account.id,
          appointmentId,
          action: action === "borrar" ? "borrar" : "crear",
          status: "pendiente",
          attempts: 0,
          nextAttemptAt: null,
        })
        .onConflictDoUpdate({
          target: [calendarEvents.accountId, calendarEvents.appointmentId],
          set: {
            // Si el evento todavia no existe afuera sigue siendo un alta;
            // si ya existe, se actualiza (o se borra, si el turno se va).
            action:
              action === "borrar"
                ? "borrar"
                : sql`case when ${calendarEvents.externalId} is null
                    then 'crear'::calendar_action
                    else 'actualizar'::calendar_action end`,
            status: "pendiente",
            attempts: 0,
            nextAttemptAt: null,
            lastError: null,
            updatedAt: new Date(),
          },
        });
    }
  }

  /**
   * Vuelve a publicar la agenda futura del profesional. Se usa al conectar la
   * cuenta y al cambiar el calendario destino.
   */
  async resync(user: RequestUser, accountId: string): Promise<{ queued: number }> {
    const account = await this.db.query.calendarAccounts.findFirst({
      where: and(eq(calendarAccounts.id, accountId), eq(calendarAccounts.clinicId, user.clinicId)),
    });
    if (!account) throw new NotFoundException("La conexion no existe");

    const upcoming = await this.db.query.appointments.findMany({
      where: and(
        eq(appointments.clinicId, user.clinicId),
        eq(appointments.professionalId, account.professionalId),
        gte(appointments.startsAt, new Date()),
      ),
      columns: { id: true },
      limit: 500,
    });

    for (const appointment of upcoming) {
      await this.enqueueAppointment(user.clinicId, appointment.id, "actualizar");
    }

    return { queued: upcoming.length };
  }

  /* ================================================================ */
  /* Cola                                                              */
  /* ================================================================ */

  async queue(user: RequestUser, limit = 60): Promise<CalendarEventDto[]> {
    const rows = await this.db
      .select({
        id: calendarEvents.id,
        accountId: calendarEvents.accountId,
        appointmentId: calendarEvents.appointmentId,
        action: calendarEvents.action,
        status: calendarEvents.status,
        attempts: calendarEvents.attempts,
        externalId: calendarEvents.externalId,
        lastError: calendarEvents.lastError,
        syncedAt: calendarEvents.syncedAt,
        nextAttemptAt: calendarEvents.nextAttemptAt,
        startsAt: appointments.startsAt,
        firstName: professionals.firstName,
        lastName: professionals.lastName,
        patientName: sql<string | null>`(
          select p.last_name || ', ' || p.first_name from patients p
          where p.id = ${appointments.patientId}
        )`,
      })
      .from(calendarEvents)
      .innerJoin(calendarAccounts, eq(calendarAccounts.id, calendarEvents.accountId))
      .innerJoin(professionals, eq(professionals.id, calendarAccounts.professionalId))
      .leftJoin(appointments, eq(appointments.id, calendarEvents.appointmentId))
      .where(eq(calendarEvents.clinicId, user.clinicId))
      .orderBy(desc(calendarEvents.updatedAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      professionalName: `${row.lastName}, ${row.firstName}`,
      appointmentId: row.appointmentId,
      patientName: row.patientName,
      startsAt: row.startsAt?.toISOString() ?? null,
      action: row.action,
      status: row.status,
      attempts: row.attempts,
      externalId: row.externalId,
      lastError: row.lastError,
      syncedAt: row.syncedAt?.toISOString() ?? null,
      nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
    }));
  }

  /**
   * Corre la cola de esta clinica hasta vaciarla. El worker procesa de a
   * tandas para no acaparar el proceso, pero cuando alguien aprieta
   * "sincronizar ahora" espera que termine, no que quede la mitad.
   */
  async sync(user: RequestUser, limit = 50, maxRounds = 20): Promise<CalendarSyncResultDto> {
    const total: CalendarSyncResultDto = { processed: 0, ok: 0, failed: 0, driver: this.driver.name };

    for (let round = 0; round < maxRounds; round++) {
      const result = await this.process({ clinicId: user.clinicId, limit });
      total.processed += result.processed;
      total.ok += result.ok;
      total.failed += result.failed;
      if (result.processed < limit) break;
    }

    return total;
  }

  /**
   * Toma las filas pendientes que ya pueden reintentarse y las ejecuta. Sin
   * `clinicId` procesa todas las clinicas: asi lo llama el worker.
   */
  async process({ clinicId, limit = 50 }: { clinicId?: string; limit?: number }): Promise<CalendarSyncResultDto> {
    const now = new Date();

    const pending = await this.db
      .select({
        id: calendarEvents.id,
        accountId: calendarEvents.accountId,
        appointmentId: calendarEvents.appointmentId,
        externalId: calendarEvents.externalId,
        action: calendarEvents.action,
        attempts: calendarEvents.attempts,
      })
      .from(calendarEvents)
      .innerJoin(calendarAccounts, eq(calendarAccounts.id, calendarEvents.accountId))
      .where(
        and(
          eq(calendarEvents.status, "pendiente"),
          eq(calendarAccounts.syncEnabled, true),
          or(isNull(calendarEvents.nextAttemptAt), lte(calendarEvents.nextAttemptAt, now)),
          clinicId ? eq(calendarEvents.clinicId, clinicId) : undefined,
        ),
      )
      .orderBy(asc(calendarEvents.updatedAt))
      .limit(limit);

    let ok = 0;
    let failed = 0;

    for (const row of pending) {
      try {
        await this.runOne(row);
        ok++;
      } catch (error) {
        failed++;
        await this.markFailed(row.id, row.attempts, error);
      }
    }

    if (pending.length > 0) {
      const touched = [...new Set(pending.map((row) => row.accountId))];
      await this.db
        .update(calendarAccounts)
        .set({ lastSyncAt: new Date() })
        .where(inArray(calendarAccounts.id, touched));
    }

    return { processed: pending.length, ok, failed, driver: this.driver.name };
  }

  private async runOne(row: {
    id: string;
    accountId: string;
    appointmentId: string | null;
    externalId: string | null;
    action: "crear" | "actualizar" | "borrar";
  }): Promise<void> {
    const account = await this.db.query.calendarAccounts.findFirst({
      where: eq(calendarAccounts.id, row.accountId),
    });
    if (!account) throw new CalendarDriverError("La conexion ya no existe.", false);

    const driverAccount = {
      id: account.id,
      calendarId: account.calendarId,
      accessToken: account.accessToken ? decryptSecret(account.accessToken) : null,
      refreshToken: account.refreshToken ? decryptSecret(account.refreshToken) : null,
      tokenExpiresAt: account.tokenExpiresAt,
    };

    /* --- Borrado ---------------------------------------------------- */
    if (row.action === "borrar" || !row.appointmentId) {
      if (row.externalId) {
        const { refreshed } = await this.driver.remove(driverAccount, row.externalId);
        if (refreshed) await this.saveRefreshed(account.id, refreshed);
      }
      await this.db
        .update(calendarEvents)
        .set({
          status: "cancelado",
          externalId: null,
          syncedAt: new Date(),
          lastError: null,
          updatedAt: new Date(),
        })
        .where(eq(calendarEvents.id, row.id));
      return;
    }

    /* --- Alta o actualizacion ---------------------------------------- */
    const event = await this.buildEvent(row.appointmentId, account.includePatientName);
    if (!event) throw new CalendarDriverError("El turno ya no existe.", false);

    const { externalId, refreshed } = await this.driver.upsert(driverAccount, row.externalId, event);
    if (refreshed) await this.saveRefreshed(account.id, refreshed);

    await this.db
      .update(calendarEvents)
      .set({
        externalId,
        status: "sincronizado",
        action: "actualizar",
        attempts: 0,
        nextAttemptAt: null,
        lastError: null,
        syncedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(calendarEvents.id, row.id));
  }

  /**
   * Arma el evento que se publica afuera. Con `includePatientName` apagado, el
   * calendario externo recibe iniciales: alcanza para reconocer el turno sin
   * exponer quien es el paciente.
   */
  private async buildEvent(
    appointmentId: string,
    includePatientName: boolean,
  ): Promise<OutboundEvent | null> {
    const appointment = await this.db.query.appointments.findFirst({
      where: eq(appointments.id, appointmentId),
      with: {
        patient: { columns: { firstName: true, lastName: true, mobile: true } },
        location: { columns: { name: true, address: true, city: true } },
        practice: { columns: { name: true } },
        chair: { columns: { name: true } },
      },
    });
    if (!appointment) return null;

    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, appointment.clinicId),
      columns: { name: true, timezone: true },
    });

    const who = includePatientName
      ? `${appointment.patient.firstName} ${appointment.patient.lastName}`
      : `${appointment.patient.firstName.charAt(0)}${appointment.patient.lastName.charAt(0)}`.toUpperCase();

    const practice = appointment.practice?.name ?? "Turno";
    const cancelled = appointment.status === "cancelado" || appointment.status === "ausente";

    const description = [
      `${practice} · ${appointment.durationMin} min`,
      includePatientName && appointment.patient.mobile ? `Tel: ${appointment.patient.mobile}` : null,
      appointment.chair ? `Sillon: ${appointment.chair.name}` : null,
      appointment.reason ? `Motivo: ${appointment.reason}` : null,
      `Estado: ${appointment.status}`,
      "",
      `Agendado en ${clinic?.name ?? "el consultorio"}. Este evento lo mantiene el sistema:`,
      "los cambios que hagas acá no vuelven a la agenda del consultorio.",
    ]
      .filter((line): line is string => line !== null)
      .join("\n");

    return {
      summary: `${cancelled ? "[Cancelado] " : ""}${practice} · ${who}`,
      description,
      location: [appointment.location.name, appointment.location.address, appointment.location.city]
        .filter(Boolean)
        .join(", "),
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      timezone: clinic?.timezone ?? "America/Argentina/Buenos_Aires",
      cancelled,
    };
  }

  private async saveRefreshed(accountId: string, refreshed: { accessToken: string; expiresAt: Date }) {
    await this.db
      .update(calendarAccounts)
      .set({
        accessToken: encryptSecret(refreshed.accessToken),
        tokenExpiresAt: refreshed.expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(calendarAccounts.id, accountId));
  }

  /**
   * Un fallo pasajero vuelve a la cola con espera creciente; uno definitivo
   * (credenciales revocadas, turno inexistente) se marca fallido de una, para
   * no golpear la API de Google en vano.
   */
  private async markFailed(id: string, attempts: number, error: unknown): Promise<void> {
    const retryable = error instanceof CalendarDriverError ? error.retryable : true;
    const next = attempts + 1;
    const wait = BACKOFF_MINUTES[attempts];
    const giveUp = !retryable || wait === undefined;
    const message = error instanceof Error ? error.message : String(error);

    await this.db
      .update(calendarEvents)
      .set({
        attempts: next,
        status: giveUp ? "fallido" : "pendiente",
        nextAttemptAt: giveUp ? null : new Date(Date.now() + wait * 60_000),
        lastError: message.slice(0, 1000),
        updatedAt: new Date(),
      })
      .where(eq(calendarEvents.id, id));

    const [row] = await this.db
      .select({ accountId: calendarEvents.accountId })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, id))
      .limit(1);

    if (row) {
      await this.db
        .update(calendarAccounts)
        .set({ lastError: message.slice(0, 1000) })
        .where(eq(calendarAccounts.id, row.accountId));
    }

    this.logger.warn(`Sincronizacion fallida (${next} intento/s): ${message}`);
  }

  /** Reencola lo que quedo fallido, para el boton "reintentar". */
  async retryFailed(user: RequestUser): Promise<{ queued: number }> {
    const rows = await this.db
      .update(calendarEvents)
      .set({ status: "pendiente", attempts: 0, nextAttemptAt: null, lastError: null, updatedAt: new Date() })
      .where(
        and(eq(calendarEvents.clinicId, user.clinicId), eq(calendarEvents.status, "fallido")),
      )
      .returning({ id: calendarEvents.id });

    return { queued: rows.length };
  }
}
