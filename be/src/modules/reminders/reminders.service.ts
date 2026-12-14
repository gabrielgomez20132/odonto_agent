import { ConflictException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import type {
  ReminderDto,
  ReminderSendResultDto,
  ReminderStatusDto,
  ReminderTemplateDto,
  ReminderTemplateUpdateValues,
  ReminderTemplateValues,
  ReminderTestValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { appointments, patients, reminderTemplates, reminders } from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import {
  ReminderDriverError,
  SimulatedReminderDriver,
  WhatsAppDriver,
  toE164,
  type ReminderDriver,
} from "./drivers";

/** Espera antes de cada reintento, en minutos. Despues de la ultima, se rinde. */
const BACKOFF_MINUTES = [2, 10, 30, 120];

/** Ventana para asociar una respuesta entrante con el ultimo recordatorio. */
const REPLY_WINDOW_HOURS = 72;

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);
  private readonly driver: ReminderDriver;
  readonly whatsappConfigured: boolean;
  private readonly appSecret: string;
  private readonly verifyToken: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
  ) {
    const phoneNumberId = config.get<string>("WHATSAPP_PHONE_NUMBER_ID") ?? "";
    const token = config.get<string>("WHATSAPP_TOKEN") ?? "";
    this.whatsappConfigured = Boolean(phoneNumberId && token);
    this.appSecret = config.get<string>("WHATSAPP_APP_SECRET") ?? "";
    this.verifyToken = config.get<string>("WHATSAPP_VERIFY_TOKEN") ?? "";

    const requested = config.get<string>("REMINDERS_DRIVER") ?? "simulado";
    if (requested === "whatsapp" && this.whatsappConfigured) {
      this.driver = new WhatsAppDriver(phoneNumberId, token);
    } else {
      if (requested === "whatsapp") {
        this.logger.warn(
          "REMINDERS_DRIVER=whatsapp pero faltan WHATSAPP_PHONE_NUMBER_ID/TOKEN: se usa el simulador.",
        );
      }
      this.driver = new SimulatedReminderDriver();
    }
  }

  /* ================================================================ */
  /* Plantillas                                                        */
  /* ================================================================ */

  async templates(clinicId: string, includeInactive = true): Promise<ReminderTemplateDto[]> {
    const rows = await this.db
      .select({
        id: reminderTemplates.id,
        name: reminderTemplates.name,
        channel: reminderTemplates.channel,
        body: reminderTemplates.body,
        offsetMinutes: reminderTemplates.offsetMinutes,
        allowsReply: reminderTemplates.allowsReply,
        providerTemplate: reminderTemplates.providerTemplate,
        providerLanguage: reminderTemplates.providerLanguage,
        providerVariables: reminderTemplates.providerVariables,
        isActive: reminderTemplates.isActive,
        usageCount: sql<number>`(
          select count(*)::int from reminders r
          where r.template_id = ${sql.raw('"reminder_templates"."id"')}
        )`,
      })
      .from(reminderTemplates)
      .where(
        and(
          eq(reminderTemplates.clinicId, clinicId),
          includeInactive ? undefined : eq(reminderTemplates.isActive, true),
        ),
      )
      .orderBy(desc(reminderTemplates.offsetMinutes));

    return rows.map((row) => ({ ...row, usageCount: Number(row.usageCount) }));
  }

  private async template(clinicId: string, id: string): Promise<ReminderTemplateDto> {
    const found = (await this.templates(clinicId)).find((t) => t.id === id);
    if (!found) throw new NotFoundException("La plantilla no existe");
    return found;
  }

  async createTemplate(user: RequestUser, values: ReminderTemplateValues): Promise<ReminderTemplateDto> {
    const [row] = await this.db
      .insert(reminderTemplates)
      .values({
        clinicId: user.clinicId,
        name: values.name,
        channel: values.channel,
        body: values.body,
        offsetMinutes: values.offsetMinutes,
        allowsReply: values.allowsReply,
        providerTemplate: values.providerTemplate || null,
        providerLanguage: values.providerLanguage,
        providerVariables: values.providerVariables ?? null,
        isActive: values.isActive,
      })
      .returning({ id: reminderTemplates.id });

    return this.template(user.clinicId, row.id);
  }

  async updateTemplate(
    user: RequestUser,
    id: string,
    values: ReminderTemplateUpdateValues,
  ): Promise<ReminderTemplateDto> {
    await this.template(user.clinicId, id);

    await this.db
      .update(reminderTemplates)
      .set({
        ...values,
        ...(values.providerTemplate !== undefined
          ? { providerTemplate: values.providerTemplate || null }
          : {}),
        ...(values.providerVariables !== undefined
          ? { providerVariables: values.providerVariables ?? null }
          : {}),
      })
      .where(and(eq(reminderTemplates.id, id), eq(reminderTemplates.clinicId, user.clinicId)));

    return this.template(user.clinicId, id);
  }

  /** Una plantilla que ya mando mensajes se desactiva; borrarla perderia el historial. */
  async removeTemplate(user: RequestUser, id: string): Promise<void> {
    const template = await this.template(user.clinicId, id);
    if (template.usageCount > 0) {
      throw new ConflictException(
        "Esta plantilla ya se uso para enviar recordatorios. Desactivala en vez de borrarla.",
      );
    }
    await this.db
      .delete(reminderTemplates)
      .where(and(eq(reminderTemplates.id, id), eq(reminderTemplates.clinicId, user.clinicId)));
  }

  /* ================================================================ */
  /* Encolado                                                          */
  /* ================================================================ */

  /**
   * Encola los recordatorios de un turno segun las plantillas activas.
   * Reemplaza los pendientes: mover el turno reprograma el aviso en vez de
   * mandar dos, y cancelarlo lo da de baja.
   */
  async enqueueForAppointment(clinicId: string, appointmentId: string): Promise<void> {
    const appointment = await this.db.query.appointments.findFirst({
      where: and(eq(appointments.id, appointmentId), eq(appointments.clinicId, clinicId)),
      with: { patient: true, professional: true, location: true, clinic: true },
    });
    if (!appointment) return;

    await this.db
      .update(reminders)
      .set({ status: "cancelado" })
      .where(and(eq(reminders.appointmentId, appointmentId), eq(reminders.status, "pendiente")));

    if (!appointment.patient.remindersOptIn) return;
    if (!appointment.sendReminder) return;
    if (appointment.status === "cancelado" || appointment.status === "ausente") return;

    const raw = appointment.patient.mobile ?? appointment.patient.phone;
    if (!raw) return;

    const destination = toE164(raw) ?? raw;

    const templates = await this.db.query.reminderTemplates.findMany({
      where: and(eq(reminderTemplates.clinicId, clinicId), eq(reminderTemplates.isActive, true)),
    });

    const vars: Record<string, string> = {
      paciente: appointment.patient.firstName,
      fecha: appointment.startsAt.toLocaleDateString("es-AR", {
        timeZone: appointment.clinic.timezone,
      }),
      hora: appointment.startsAt.toLocaleTimeString("es-AR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: appointment.clinic.timezone,
      }),
      profesional: `${appointment.professional.firstName} ${appointment.professional.lastName}`,
      sede: appointment.location.name,
      direccion: appointment.location.address ?? "",
      clinica: appointment.clinic.name,
    };

    const rows = templates
      .map((template) => {
        const scheduledFor = new Date(
          appointment.startsAt.getTime() - template.offsetMinutes * 60_000,
        );
        // Un aviso cuya hora ya paso no tiene sentido encolarlo.
        if (scheduledFor <= new Date()) return null;

        const order = template.providerVariables ?? ["paciente", "fecha", "hora"];

        return {
          clinicId,
          appointmentId: appointment.id,
          patientId: appointment.patientId,
          templateId: template.id,
          channel: template.channel,
          destination,
          body: render(template.body, vars),
          templateParams: order.map((key) => vars[key] ?? ""),
          scheduledFor,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (rows.length > 0) await this.db.insert(reminders).values(rows);
  }

  /* ================================================================ */
  /* Cola                                                              */
  /* ================================================================ */

  async queue(clinicId: string, limit = 60): Promise<ReminderDto[]> {
    const rows = await this.db
      .select({
        id: reminders.id,
        patientId: reminders.patientId,
        appointmentId: reminders.appointmentId,
        channel: reminders.channel,
        destination: reminders.destination,
        body: reminders.body,
        status: reminders.status,
        scheduledFor: reminders.scheduledFor,
        sentAt: reminders.sentAt,
        deliveredAt: reminders.deliveredAt,
        readAt: reminders.readAt,
        reply: reminders.reply,
        repliedAt: reminders.repliedAt,
        attempts: reminders.attempts,
        nextAttemptAt: reminders.nextAttemptAt,
        lastError: reminders.lastError,
        appointmentAt: appointments.startsAt,
        templateName: reminderTemplates.name,
        firstName: patients.firstName,
        lastName: patients.lastName,
      })
      .from(reminders)
      .innerJoin(patients, eq(patients.id, reminders.patientId))
      .leftJoin(appointments, eq(appointments.id, reminders.appointmentId))
      .leftJoin(reminderTemplates, eq(reminderTemplates.id, reminders.templateId))
      .where(eq(reminders.clinicId, clinicId))
      .orderBy(desc(reminders.scheduledFor))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      patientId: row.patientId,
      patientName: `${row.lastName}, ${row.firstName}`,
      appointmentId: row.appointmentId,
      appointmentAt: row.appointmentAt?.toISOString() ?? null,
      templateName: row.templateName,
      channel: row.channel,
      destination: row.destination,
      body: row.body,
      status: row.status,
      scheduledFor: row.scheduledFor.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      readAt: row.readAt?.toISOString() ?? null,
      reply: row.reply,
      repliedAt: row.repliedAt?.toISOString() ?? null,
      attempts: row.attempts,
      nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
      lastError: row.lastError,
    }));
  }

  async status(clinicId: string): Promise<ReminderStatusDto> {
    const [counts] = await this.db
      .select({
        pending: sql<number>`count(*) filter (where ${reminders.status} = 'pendiente')::int`,
        sent: sql<number>`count(*) filter (where ${reminders.status} in ('enviado','entregado','leido','respondido'))::int`,
        failed: sql<number>`count(*) filter (where ${reminders.status} = 'fallido')::int`,
      })
      .from(reminders)
      .where(eq(reminders.clinicId, clinicId));

    // Pacientes con turno futuro y sin telefono: no les va a llegar nada.
    const [{ withoutPhone }] = await this.db
      .select({ withoutPhone: sql<number>`count(distinct ${appointments.patientId})::int` })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          gte(appointments.startsAt, new Date()),
          sql`coalesce(nullif(${patients.mobile}, ''), nullif(${patients.phone}, '')) is null`,
        ),
      );

    return {
      driver: this.driver.name,
      whatsappConfigured: this.whatsappConfigured,
      webhookSecured: Boolean(this.appSecret),
      webhookPath: "/api/v1/reminders/webhook",
      pending: Number(counts?.pending ?? 0),
      sent: Number(counts?.sent ?? 0),
      failed: Number(counts?.failed ?? 0),
      withoutPhone: Number(withoutPhone ?? 0),
    };
  }

  /* ================================================================ */
  /* Envio                                                             */
  /* ================================================================ */

  /**
   * Manda todo lo vencido de esta clinica, no una tanda. El worker va de a
   * poco; el boton "enviar ahora" tiene que terminar el trabajo.
   */
  async sendNow(user: RequestUser, limit = 50, maxRounds = 20): Promise<ReminderSendResultDto> {
    const total: ReminderSendResultDto = { processed: 0, sent: 0, failed: 0, driver: this.driver.name };

    for (let round = 0; round < maxRounds; round++) {
      const result = await this.process({ clinicId: user.clinicId, limit });
      total.processed += result.processed;
      total.sent += result.sent;
      total.failed += result.failed;
      // Si fallaron todas, la siguiente vuelta traeria las mismas: se corta.
      if (result.processed < limit || result.sent === 0) break;
    }

    return total;
  }

  /**
   * Manda los recordatorios que ya vencieron. Sin `clinicId` procesa todas las
   * clinicas: asi lo llama el worker.
   */
  async process({
    clinicId,
    limit = 50,
  }: { clinicId?: string; limit?: number }): Promise<ReminderSendResultDto> {
    const now = new Date();

    const pending = await this.db
      .select({
        id: reminders.id,
        destination: reminders.destination,
        body: reminders.body,
        templateParams: reminders.templateParams,
        attempts: reminders.attempts,
        providerTemplate: reminderTemplates.providerTemplate,
        providerLanguage: reminderTemplates.providerLanguage,
      })
      .from(reminders)
      .leftJoin(reminderTemplates, eq(reminderTemplates.id, reminders.templateId))
      .where(
        and(
          eq(reminders.status, "pendiente"),
          lte(reminders.scheduledFor, now),
          or(isNull(reminders.nextAttemptAt), lte(reminders.nextAttemptAt, now)),
          clinicId ? eq(reminders.clinicId, clinicId) : undefined,
        ),
      )
      .orderBy(asc(reminders.scheduledFor))
      .limit(limit);

    let sent = 0;
    let failed = 0;

    for (const row of pending) {
      try {
        const to = toE164(row.destination);
        if (!to) {
          throw new ReminderDriverError(`No pudimos interpretar el numero "${row.destination}".`, false);
        }

        const { providerMessageId } = await this.driver.send({
          to,
          body: row.body,
          template: row.providerTemplate ?? null,
          language: row.providerLanguage ?? "es_AR",
          params: row.templateParams ?? [],
        });

        await this.db
          .update(reminders)
          .set({
            status: "enviado",
            sentAt: new Date(),
            providerMessageId,
            nextAttemptAt: null,
            lastError: null,
          })
          .where(eq(reminders.id, row.id));

        sent++;
      } catch (error) {
        failed++;
        await this.markFailed(row.id, row.attempts, error);
      }
    }

    return { processed: pending.length, sent, failed, driver: this.driver.name };
  }

  private async markFailed(id: string, attempts: number, error: unknown): Promise<void> {
    const retryable = error instanceof ReminderDriverError ? error.retryable : true;
    const wait = BACKOFF_MINUTES[attempts];
    const giveUp = !retryable || wait === undefined;
    const message = error instanceof Error ? error.message : String(error);

    await this.db
      .update(reminders)
      .set({
        attempts: attempts + 1,
        status: giveUp ? "fallido" : "pendiente",
        nextAttemptAt: giveUp ? null : new Date(Date.now() + wait * 60_000),
        lastError: message.slice(0, 1000),
      })
      .where(eq(reminders.id, id));

    this.logger.warn(`Recordatorio no enviado (${attempts + 1} intento/s): ${message}`);
  }

  /**
   * Texto libre a un celular, por el mismo canal de los recordatorios. Lo usa
   * el asistente de voz para mandar un presupuesto. Ojo: con WhatsApp real,
   * Meta solo acepta texto libre dentro de las 24 horas de que el paciente
   * escribio; fuera de esa ventana hace falta una plantilla aprobada.
   */
  async sendText(to: string, body: string): Promise<{ providerMessageId: string; simulated: boolean; to: string }> {
    const destination = toE164(to);
    if (!destination) throw new ConflictException("No pudimos interpretar el celular del paciente.");

    const sent = await this.driver.send({ to: destination, body, template: null, language: "es_AR", params: [] });
    return { ...sent, simulated: this.driver.name === "simulado", to: destination };
  }

  /** Mensaje suelto para probar que el proveedor este bien configurado. */
  async test(user: RequestUser, values: ReminderTestValues): Promise<{ providerMessageId: string }> {
    const to = toE164(values.destination);
    if (!to) throw new ConflictException("No pudimos interpretar ese numero de celular.");

    const template = values.templateId
      ? await this.template(user.clinicId, values.templateId)
      : null;

    return this.driver.send({
      to,
      body: values.body,
      template: template?.providerTemplate ?? null,
      language: template?.providerLanguage ?? "es_AR",
      params: ["Prueba", new Date().toLocaleDateString("es-AR"), "00:00"],
    });
  }

  async cancel(user: RequestUser, id: string): Promise<void> {
    const [row] = await this.db
      .update(reminders)
      .set({ status: "cancelado" })
      .where(
        and(
          eq(reminders.id, id),
          eq(reminders.clinicId, user.clinicId),
          eq(reminders.status, "pendiente"),
        ),
      )
      .returning({ id: reminders.id });

    if (!row) throw new NotFoundException("Ese recordatorio no esta pendiente de envio.");
  }

  /** Devuelve a la cola lo que quedo fallido o cancelado. */
  async retry(user: RequestUser, id?: string): Promise<{ queued: number }> {
    const rows = await this.db
      .update(reminders)
      .set({ status: "pendiente", attempts: 0, nextAttemptAt: null, lastError: null })
      .where(
        and(
          eq(reminders.clinicId, user.clinicId),
          id ? eq(reminders.id, id) : eq(reminders.status, "fallido"),
        ),
      )
      .returning({ id: reminders.id });

    return { queued: rows.length };
  }

  /* ================================================================ */
  /* Webhook del proveedor                                             */
  /* ================================================================ */

  get webhookVerifyToken(): string {
    return this.verifyToken;
  }

  get webhookAppSecret(): string {
    return this.appSecret;
  }

  /**
   * Procesa lo que manda Meta: cambios de estado de los mensajes que salieron
   * y respuestas de los pacientes. Un "si" confirma el turno y un "no" lo
   * cancela, que es lo que hace que el recordatorio sirva de verdad.
   */
  async handleWebhook(payload: unknown): Promise<{
    statuses: number;
    replies: number;
    /** Lo que no era respuesta a un recordatorio: se lo lleva el asistente. */
    unhandled: { from: string; text: string }[];
  }> {
    let statuses = 0;
    let replies = 0;
    const unhandled: { from: string; text: string }[] = [];

    for (const change of this.changes(payload)) {
      for (const status of change.statuses ?? []) {
        if (await this.applyStatus(status)) statuses++;
      }
      for (const message of change.messages ?? []) {
        if (await this.applyReply(message)) {
          replies++;
          continue;
        }

        const from = message.from;
        const text = message.text?.body ?? message.button?.text ?? "";
        if (from && text) unhandled.push({ from, text });
      }
    }

    return { statuses, replies, unhandled };
  }

  private changes(payload: unknown): WhatsAppChange[] {
    const entries = (payload as { entry?: { changes?: { value?: WhatsAppChange }[] }[] } | null)?.entry;
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry) =>
      (entry.changes ?? []).map((change) => change.value ?? {}).filter(Boolean),
    );
  }

  private async applyStatus(status: WhatsAppStatus): Promise<boolean> {
    if (!status.id) return false;

    const patch: Partial<typeof reminders.$inferInsert> = {};
    const at = status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date();

    if (status.status === "sent") patch.status = "enviado";
    if (status.status === "delivered") {
      patch.status = "entregado";
      patch.deliveredAt = at;
    }
    if (status.status === "read") {
      patch.status = "leido";
      patch.readAt = at;
    }
    if (status.status === "failed") {
      patch.status = "fallido";
      patch.lastError = status.errors?.[0]?.title ?? "El proveedor rechazo el mensaje.";
    }
    if (Object.keys(patch).length === 0) return false;

    const [row] = await this.db
      .update(reminders)
      .set(patch)
      .where(
        and(
          eq(reminders.providerMessageId, status.id),
          // Una respuesta ya registrada pesa mas que un "entregado" tardio.
          sql`${reminders.status} <> 'respondido'`,
        ),
      )
      .returning({ id: reminders.id });

    return Boolean(row);
  }

  private async applyReply(message: WhatsAppMessage): Promise<boolean> {
    const from = message.from;
    const text = message.text?.body ?? message.button?.text ?? "";
    if (!from || !text) return false;

    const reply = interpretReply(text);
    if (!reply) return false;

    // Se busca el ultimo recordatorio que salio a ese numero.
    const since = new Date(Date.now() - REPLY_WINDOW_HOURS * 3_600_000);
    const [target] = await this.db
      .select({
        id: reminders.id,
        clinicId: reminders.clinicId,
        appointmentId: reminders.appointmentId,
        allowsReply: reminderTemplates.allowsReply,
      })
      .from(reminders)
      .leftJoin(reminderTemplates, eq(reminderTemplates.id, reminders.templateId))
      .where(and(eq(reminders.destination, from), gte(reminders.sentAt, since)))
      // Los avisos de una misma tanda salen en la misma transaccion y comparten
      // sent_at al milisegundo: sin el id de desempate, cual gana es azar.
      .orderBy(desc(reminders.sentAt), desc(reminders.id))
      .limit(1);

    if (!target || target.allowsReply === false) return false;

    await this.db
      .update(reminders)
      .set({ status: "respondido", reply, repliedAt: new Date() })
      .where(eq(reminders.id, target.id));

    // La respuesta mueve el turno: para eso se manda el recordatorio.
    const now = new Date();
    if (reply === "confirma") {
      await this.db
        .update(appointments)
        .set({ status: "confirmado", confirmedByPatientAt: now, updatedAt: now })
        .where(
          and(
            eq(appointments.id, target.appointmentId),
            eq(appointments.clinicId, target.clinicId),
            sql`${appointments.status} = 'programado'`,
          ),
        );
    }

    if (reply === "cancela") {
      await this.db
        .update(appointments)
        .set({
          status: "cancelado",
          cancelledAt: now,
          cancelReason: "Cancelado por el paciente desde el recordatorio",
          updatedAt: now,
        })
        .where(
          and(
            eq(appointments.id, target.appointmentId),
            eq(appointments.clinicId, target.clinicId),
            sql`${appointments.status} in ('programado', 'confirmado')`,
          ),
        );

      await this.db
        .update(reminders)
        .set({ status: "cancelado" })
        .where(
          and(
            eq(reminders.appointmentId, target.appointmentId),
            eq(reminders.status, "pendiente"),
          ),
        );
    }

    this.logger.log(`Respuesta de ${from}: ${reply}`);
    return true;
  }
}

type WhatsAppStatus = {
  id?: string;
  status?: string;
  timestamp?: string;
  errors?: { title?: string }[];
};

type WhatsAppMessage = {
  from?: string;
  text?: { body?: string };
  button?: { text?: string };
};

type WhatsAppChange = {
  statuses?: WhatsAppStatus[];
  messages?: WhatsAppMessage[];
};

function render(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => vars[key] ?? "");
}

/**
 * Interpreta la respuesta del paciente. Se queda corto a proposito: ante la
 * duda no toca el turno, porque cancelar un turno por error es peor que no
 * entender un mensaje.
 */
export function interpretReply(text: string): "confirma" | "cancela" | "reprograma" | null {
  const clean = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();

  if (!clean) return null;

  const words = clean.split(/\s+/);
  const has = (...options: string[]) => options.some((option) => words.includes(option));

  if (has("reprogramar", "reprogramo", "cambiar", "mover", "otro")) return "reprograma";
  if (has("no", "cancelar", "cancelo", "anular", "2")) return "cancela";
  if (has("si", "s", "confirmo", "confirmar", "confirmado", "ok", "dale", "1")) return "confirma";

  return null;
}
