import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import {
  ACTIVE_STATUSES,
  type AgendaQuery,
  type AppointmentDto,
  type AppointmentStatus,
  type AppointmentValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  appointments,
  auditLog,
  chairs,
  locations,
  patients,
  practices,
  professionals,
  reminders,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { CalendarService } from "../calendar/calendar.service";
import { RemindersService } from "../reminders/reminders.service";
import { ScheduleService } from "../schedule/schedule.service";

@Injectable()
export class AppointmentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly calendar: CalendarService,
    private readonly reminders: RemindersService,
    private readonly schedule: ScheduleService,
  ) {}

  /** Turnos de un rango, con todo lo que la grilla necesita mostrar. */
  async list(clinicId: string, query: AgendaQuery): Promise<AppointmentDto[]> {
    const rows = await this.db
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        durationMin: appointments.durationMin,
        status: appointments.status,
        reason: appointments.reason,
        notes: appointments.notes,
        isFirstVisit: appointments.isFirstVisit,
        sendReminder: appointments.sendReminder,
        isOverbook: appointments.isOverbook,
        patientId: appointments.patientId,
        patientName: sql<string>`${patients.lastName} || ', ' || ${patients.firstName}`,
        patientMobile: patients.mobile,
        patientAlerts: sql<number>`(
          select count(*)::int from medical_alerts ma
          where ma.patient_id = ${patients.id} and ma.is_active = true
        )`,
        professionalId: appointments.professionalId,
        professionalName: sql<string>`${professionals.lastName} || ', ' || ${professionals.firstName}`,
        professionalColor: professionals.color,
        chairId: appointments.chairId,
        chairName: chairs.name,
        practiceId: appointments.practiceId,
        practiceName: practices.name,
        practiceColor: practices.color,
        locationId: appointments.locationId,
        locationName: locations.name,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
      .innerJoin(locations, eq(locations.id, appointments.locationId))
      .leftJoin(chairs, eq(chairs.id, appointments.chairId))
      .leftJoin(practices, eq(practices.id, appointments.practiceId))
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          gte(appointments.startsAt, new Date(query.from)),
          lte(appointments.startsAt, new Date(query.to)),
          query.locationId ? eq(appointments.locationId, query.locationId) : undefined,
          query.professionalId ? eq(appointments.professionalId, query.professionalId) : undefined,
          query.chairId ? eq(appointments.chairId, query.chairId) : undefined,
          query.practiceId ? eq(appointments.practiceId, query.practiceId) : undefined,
        ),
      )
      .orderBy(asc(appointments.startsAt));

    return rows.map((row) => ({
      ...row,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      patientAlerts: Number(row.patientAlerts),
    })) as AppointmentDto[];
  }

  /**
   * Turnos que se pisan con el rango dado, para el mismo profesional o el
   * mismo sillon. Dos turnos se solapan si uno empieza antes de que el otro
   * termine y termina despues de que el otro empieza.
   */
  async findOverlapping(params: {
    clinicId: string;
    startsAt: Date;
    endsAt: Date;
    professionalId: string;
    chairId?: string | null;
    excludeId?: string;
  }) {
    return this.db
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        patientName: sql<string>`${patients.lastName} || ', ' || ${patients.firstName}`,
      })
      .from(appointments)
      .innerJoin(patients, eq(patients.id, appointments.patientId))
      .where(
        and(
          eq(appointments.clinicId, params.clinicId),
          params.excludeId ? ne(appointments.id, params.excludeId) : undefined,
          inArray(appointments.status, ACTIVE_STATUSES),
          sql`${appointments.startsAt} < ${params.endsAt} and ${appointments.endsAt} > ${params.startsAt}`,
          sql`(${appointments.professionalId} = ${params.professionalId}${
            params.chairId ? sql` or ${appointments.chairId} = ${params.chairId}` : sql``
          })`,
        ),
      );
  }

  /** Alta y edicion comparten validacion de solapamiento y encolado de avisos. */
  async save(user: RequestUser, values: AppointmentValues): Promise<{ id: string }> {
    const startsAt = new Date(`${values.date}T${values.time}:00`);
    const endsAt = new Date(startsAt.getTime() + values.durationMin * 60_000);

    const conflicts = await this.findOverlapping({
      clinicId: user.clinicId,
      startsAt,
      endsAt,
      professionalId: values.professionalId,
      chairId: values.chairId ?? null,
      excludeId: values.id,
    });

    // Fuera de horario o sobre un bloqueo se avisa igual que una superposicion:
    // la recepcion decide. Por eso comparten el mismo `force`.
    if (!values.force) {
      const issue = await this.schedule.checkAvailability({
        clinicId: user.clinicId,
        professionalId: values.professionalId,
        locationId: values.locationId,
        chairId: values.chairId ?? null,
        startsAt,
        endsAt,
      });

      if (issue) {
        throw new ConflictException({
          statusCode: 409,
          error: issue.kind === "bloqueado" ? "AppointmentBlocked" : "AppointmentOutsideHours",
          message: issue.message,
        });
      }
    }

    // Un sobreturno se da a sabiendas encima de otro turno: no se frena.
    if (conflicts.length > 0 && !values.force && !values.isOverbook) {
      throw new ConflictException({
        statusCode: 409,
        error: "AppointmentConflict",
        message: `Se superpone con ${conflicts.length} turno(s): ${conflicts
          .map((c) => c.patientName)
          .join(", ")}.`,
        conflicts: conflicts.map((c) => ({
          id: c.id,
          patientName: c.patientName,
          startsAt: c.startsAt.toISOString(),
          endsAt: c.endsAt.toISOString(),
        })),
      });
    }

    const columns = {
      patientId: values.patientId,
      professionalId: values.professionalId,
      locationId: values.locationId,
      chairId: values.chairId ?? null,
      practiceId: values.practiceId ?? null,
      startsAt,
      endsAt,
      durationMin: values.durationMin,
      status: values.status,
      reason: values.reason ?? null,
      notes: values.notes ?? null,
      isFirstVisit: values.isFirstVisit,
      sendReminder: values.sendReminder,
      isOverbook: values.isOverbook,
    };

    if (values.id) {
      const [updated] = await this.db
        .update(appointments)
        .set({ ...columns, updatedAt: new Date() })
        .where(and(eq(appointments.id, values.id), eq(appointments.clinicId, user.clinicId)))
        .returning({ id: appointments.id });

      if (!updated) throw new NotFoundException("No encontramos ese turno.");

      await this.reminders.enqueueForAppointment(user.clinicId, updated.id);
      await this.calendar.enqueueAppointment(user.clinicId, updated.id, "actualizar");
      await this.audit(user, "actualizar", updated.id);
      return { id: updated.id };
    }

    const [created] = await this.db
      .insert(appointments)
      .values({ clinicId: user.clinicId, ...columns, createdBy: user.id })
      .returning({ id: appointments.id });

    await this.reminders.enqueueForAppointment(user.clinicId, created!.id);
    await this.calendar.enqueueAppointment(user.clinicId, created!.id, "crear");
    await this.audit(user, "crear", created!.id);
    return { id: created!.id };
  }

  async changeStatus(
    user: RequestUser,
    id: string,
    status: AppointmentStatus,
    reason?: string,
  ): Promise<void> {
    const now = new Date();
    const patch: Partial<typeof appointments.$inferInsert> = { status, updatedAt: now };

    if (status === "en_sala") patch.arrivedAt = now;
    if (status === "en_atencion") patch.startedAt = now;
    if (status === "completado") patch.completedAt = now;
    if (status === "confirmado") patch.confirmedByPatientAt = now;
    if (status === "cancelado") {
      patch.cancelledAt = now;
      patch.cancelReason = reason ?? null;
    }

    const [updated] = await this.db
      .update(appointments)
      .set(patch)
      .where(and(eq(appointments.id, id), eq(appointments.clinicId, user.clinicId)))
      .returning({ id: appointments.id });

    if (!updated) throw new NotFoundException("No encontramos ese turno.");

    // Si el turno se cae, los recordatorios pendientes no deben salir.
    if (status === "cancelado" || status === "ausente") {
      await this.db
        .update(reminders)
        .set({ status: "cancelado" })
        .where(and(eq(reminders.appointmentId, id), eq(reminders.status, "pendiente")));
    }

    // Un turno cancelado se marca como tal en el calendario externo, no se
    // borra: el profesional ve que ese hueco se libero.
    await this.calendar.enqueueAppointment(user.clinicId, id, "actualizar");
    await this.audit(user, "actualizar", id);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    // Se encola el borrado antes de borrar el turno: despues ya no se sabe a
    // que profesional pertenecia.
    await this.calendar.enqueueAppointment(user.clinicId, id, "borrar");

    const [deleted] = await this.db
      .delete(appointments)
      .where(and(eq(appointments.id, id), eq(appointments.clinicId, user.clinicId)))
      .returning({ id: appointments.id });

    if (!deleted) throw new NotFoundException("No encontramos ese turno.");
    await this.audit(user, "eliminar", id);
  }

  private async audit(
    user: RequestUser,
    action: "crear" | "actualizar" | "eliminar",
    entityId: string,
  ) {
    await this.db.insert(auditLog).values({
      clinicId: user.clinicId,
      userId: user.id,
      action,
      entity: "appointments",
      entityId,
    });
  }
}
