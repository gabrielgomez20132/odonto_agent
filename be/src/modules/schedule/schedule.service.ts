import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import {
  ACTIVE_STATUSES,
  WEEKDAY_LABEL,
  type SlotDto,
  type SlotQuery,
  type AvailabilityIssue,
  type ProfessionalScheduleDto,
  type ScheduleBlockDto,
  type ScheduleBlockValues,
  type SchedulePageDto,
  type WorkingHoursValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  appointments,
  chairs,
  clinics,
  locations,
  professionalLocations,
  professionals,
  scheduleBlocks,
  workingHours,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/** "09:00:00" -> "09:00". La base devuelve `time` con segundos. */
function hhmm(value: string): string {
  return value.slice(0, 5);
}

/** Minutos desde la medianoche, para comparar horas sin pelear con fechas. */
function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function minutesFromText(value: string): number {
  const [hours, minutes] = hhmm(value).split(":");
  return Number(hours) * 60 + Number(minutes);
}

@Injectable()
export class ScheduleService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ================================================================ */
  /* Lectura                                                           */
  /* ================================================================ */

  async page(clinicId: string): Promise<SchedulePageDto> {
    const [clinicLocations, clinicChairs, schedules, blocks] = await Promise.all([
      this.db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(and(eq(locations.clinicId, clinicId), eq(locations.isActive, true)))
        .orderBy(asc(locations.name)),
      this.db
        .select({ id: chairs.id, locationId: chairs.locationId, name: chairs.name })
        .from(chairs)
        .innerJoin(locations, eq(locations.id, chairs.locationId))
        .where(and(eq(locations.clinicId, clinicId), eq(chairs.isActive, true)))
        .orderBy(asc(chairs.sortOrder), asc(chairs.name)),
      this.professionalSchedules(clinicId),
      this.listBlocks(clinicId),
    ]);

    return { professionals: schedules, locations: clinicLocations, chairs: clinicChairs, blocks };
  }

  async professionalSchedules(clinicId: string): Promise<ProfessionalScheduleDto[]> {
    const [people, hours, sedes] = await Promise.all([
      this.db
        .select({
          id: professionals.id,
          firstName: professionals.firstName,
          lastName: professionals.lastName,
          color: professionals.color,
        })
        .from(professionals)
        .where(and(eq(professionals.clinicId, clinicId), eq(professionals.isActive, true)))
        .orderBy(asc(professionals.lastName), asc(professionals.firstName)),
      this.db
        .select({
          id: workingHours.id,
          professionalId: workingHours.professionalId,
          locationId: workingHours.locationId,
          locationName: locations.name,
          weekday: workingHours.weekday,
          startTime: workingHours.startTime,
          endTime: workingHours.endTime,
          isActive: workingHours.isActive,
        })
        .from(workingHours)
        .innerJoin(professionals, eq(professionals.id, workingHours.professionalId))
        .innerJoin(locations, eq(locations.id, workingHours.locationId))
        .where(eq(professionals.clinicId, clinicId))
        .orderBy(asc(workingHours.weekday), asc(workingHours.startTime)),
      this.db
        .select({
          professionalId: professionalLocations.professionalId,
          locationId: professionalLocations.locationId,
        })
        .from(professionalLocations)
        .innerJoin(professionals, eq(professionals.id, professionalLocations.professionalId))
        .where(eq(professionals.clinicId, clinicId)),
    ]);

    return people.map((person) => ({
      professionalId: person.id,
      professionalName: `${person.lastName}, ${person.firstName}`,
      color: person.color,
      locationIds: sedes.filter((s) => s.professionalId === person.id).map((s) => s.locationId),
      hours: hours
        .filter((hour) => hour.professionalId === person.id)
        .map((hour) => ({
          id: hour.id,
          locationId: hour.locationId,
          locationName: hour.locationName,
          weekday: hour.weekday,
          startTime: hhmm(hour.startTime),
          endTime: hhmm(hour.endTime),
          isActive: hour.isActive,
        })),
    }));
  }

  async listBlocks(clinicId: string): Promise<ScheduleBlockDto[]> {
    const rows = await this.db
      .select({
        id: scheduleBlocks.id,
        locationId: scheduleBlocks.locationId,
        locationName: locations.name,
        professionalId: scheduleBlocks.professionalId,
        professionalFirst: professionals.firstName,
        professionalLast: professionals.lastName,
        chairId: scheduleBlocks.chairId,
        chairName: chairs.name,
        reason: scheduleBlocks.reason,
        notes: scheduleBlocks.notes,
        startsAt: scheduleBlocks.startsAt,
        endsAt: scheduleBlocks.endsAt,
        appointmentsInRange: sql<number>`(
          select count(*)::int from appointments a
          where a.clinic_id = ${scheduleBlocks.clinicId}
            and a.starts_at < ${scheduleBlocks.endsAt}
            and a.ends_at > ${scheduleBlocks.startsAt}
            and a.status in ('programado', 'confirmado', 'en_sala')
            and (${scheduleBlocks.locationId} is null or a.location_id = ${scheduleBlocks.locationId})
            and (${scheduleBlocks.professionalId} is null or a.professional_id = ${scheduleBlocks.professionalId})
            and (${scheduleBlocks.chairId} is null or a.chair_id = ${scheduleBlocks.chairId})
        )`,
      })
      .from(scheduleBlocks)
      .leftJoin(locations, eq(locations.id, scheduleBlocks.locationId))
      .leftJoin(professionals, eq(professionals.id, scheduleBlocks.professionalId))
      .leftJoin(chairs, eq(chairs.id, scheduleBlocks.chairId))
      .where(eq(scheduleBlocks.clinicId, clinicId))
      .orderBy(asc(scheduleBlocks.startsAt));

    const ahora = Date.now();

    return rows.map((row) => ({
      id: row.id,
      locationId: row.locationId,
      locationName: row.locationName,
      professionalId: row.professionalId,
      professionalName: row.professionalLast ? `${row.professionalLast}, ${row.professionalFirst}` : null,
      chairId: row.chairId,
      chairName: row.chairName,
      reason: row.reason,
      notes: row.notes,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      appointmentsInRange: Number(row.appointmentsInRange),
      isPast: row.endsAt.getTime() < ahora,
    }));
  }

  /* ================================================================ */
  /* Horarios de atencion                                              */
  /* ================================================================ */

  /**
   * Se reemplaza la semana entera del profesional: la pantalla manda como
   * queda, no que fila cambio. Es mucho mas facil de razonar.
   */
  async setWorkingHours(
    user: RequestUser,
    professionalId: string,
    values: WorkingHoursValues,
  ): Promise<ProfessionalScheduleDto> {
    const professional = await this.db.query.professionals.findFirst({
      where: and(eq(professionals.id, professionalId), eq(professionals.clinicId, user.clinicId)),
      columns: { id: true },
    });
    if (!professional) throw new NotFoundException("El profesional no existe");

    const locationIds = [...new Set(values.hours.map((hour) => hour.locationId))];
    if (locationIds.length > 0) {
      const validas = await this.db
        .select({ id: locations.id })
        .from(locations)
        .where(and(eq(locations.clinicId, user.clinicId), inArray(locations.id, locationIds)));

      if (validas.length !== locationIds.length) {
        throw new NotFoundException("Alguna de las sedes no existe");
      }
    }

    // Dos tramos del mismo dia y sede no se pueden pisar: seria ambiguo.
    for (const locationId of locationIds) {
      for (let weekday = 0; weekday <= 6; weekday++) {
        const tramos = values.hours
          .filter((hour) => hour.locationId === locationId && hour.weekday === weekday)
          .sort((a, b) => a.startTime.localeCompare(b.startTime));

        for (let i = 1; i < tramos.length; i++) {
          if (tramos[i].startTime < tramos[i - 1].endTime) {
            throw new ConflictException(
              `Los tramos del ${WEEKDAY_LABEL[weekday].toLowerCase()} se pisan entre si.`,
            );
          }
        }
      }
    }

    await this.db.delete(workingHours).where(eq(workingHours.professionalId, professionalId));

    if (values.hours.length > 0) {
      await this.db.insert(workingHours).values(
        values.hours.map((hour) => ({
          professionalId,
          locationId: hour.locationId,
          weekday: hour.weekday,
          startTime: `${hour.startTime}:00`,
          endTime: `${hour.endTime}:00`,
          isActive: hour.isActive,
        })),
      );
    }

    const schedules = await this.professionalSchedules(user.clinicId);
    const found = schedules.find((schedule) => schedule.professionalId === professionalId);
    if (!found) throw new NotFoundException("El profesional no existe");
    return found;
  }

  /* ================================================================ */
  /* Bloqueos                                                          */
  /* ================================================================ */

  private async assertScope(clinicId: string, values: ScheduleBlockValues) {
    if (values.locationId) {
      const row = await this.db.query.locations.findFirst({
        where: and(eq(locations.id, values.locationId), eq(locations.clinicId, clinicId)),
        columns: { id: true },
      });
      if (!row) throw new NotFoundException("La sede no existe");
    }
    if (values.professionalId) {
      const row = await this.db.query.professionals.findFirst({
        where: and(eq(professionals.id, values.professionalId), eq(professionals.clinicId, clinicId)),
        columns: { id: true },
      });
      if (!row) throw new NotFoundException("El profesional no existe");
    }
    if (values.chairId) {
      const row = await this.db
        .select({ id: chairs.id })
        .from(chairs)
        .innerJoin(locations, eq(locations.id, chairs.locationId))
        .where(and(eq(chairs.id, values.chairId), eq(locations.clinicId, clinicId)))
        .limit(1);
      if (row.length === 0) throw new NotFoundException("El sillon no existe");
    }
  }

  private async blockDetail(clinicId: string, id: string): Promise<ScheduleBlockDto> {
    const all = await this.listBlocks(clinicId);
    const found = all.find((block) => block.id === id);
    if (!found) throw new NotFoundException("El bloqueo no existe");
    return found;
  }

  async createBlock(user: RequestUser, values: ScheduleBlockValues): Promise<ScheduleBlockDto> {
    await this.assertScope(user.clinicId, values);

    const [created] = await this.db
      .insert(scheduleBlocks)
      .values({
        clinicId: user.clinicId,
        locationId: values.locationId ?? null,
        professionalId: values.professionalId ?? null,
        chairId: values.chairId ?? null,
        reason: values.reason,
        notes: values.notes ?? null,
        startsAt: new Date(values.startsAt),
        endsAt: new Date(values.endsAt),
        createdBy: user.id,
      })
      .returning({ id: scheduleBlocks.id });

    return this.blockDetail(user.clinicId, created.id);
  }

  async updateBlock(
    user: RequestUser,
    id: string,
    values: ScheduleBlockValues,
  ): Promise<ScheduleBlockDto> {
    await this.assertScope(user.clinicId, values);

    const [updated] = await this.db
      .update(scheduleBlocks)
      .set({
        locationId: values.locationId ?? null,
        professionalId: values.professionalId ?? null,
        chairId: values.chairId ?? null,
        reason: values.reason,
        notes: values.notes ?? null,
        startsAt: new Date(values.startsAt),
        endsAt: new Date(values.endsAt),
      })
      .where(and(eq(scheduleBlocks.id, id), eq(scheduleBlocks.clinicId, user.clinicId)))
      .returning({ id: scheduleBlocks.id });

    if (!updated) throw new NotFoundException("El bloqueo no existe");
    return this.blockDetail(user.clinicId, updated.id);
  }

  async removeBlock(user: RequestUser, id: string): Promise<void> {
    const [deleted] = await this.db
      .delete(scheduleBlocks)
      .where(and(eq(scheduleBlocks.id, id), eq(scheduleBlocks.clinicId, user.clinicId)))
      .returning({ id: scheduleBlocks.id });

    if (!deleted) throw new NotFoundException("El bloqueo no existe");
  }


  /* ================================================================ */
  /* Huecos libres                                                     */
  /* ================================================================ */

  /**
   * Devuelve los proximos huecos donde realmente se puede agendar: se arma la
   * grilla desde los horarios de atencion y se van descartando los bloqueos,
   * los turnos ya tomados y todo lo que ya paso.
   *
   * Es lo que el asistente de WhatsApp le ofrece al paciente, asi que no puede
   * ofrecer nada que despues la agenda rechace.
   */
  async findSlots(clinicId: string, query: SlotQuery): Promise<SlotDto[]> {
    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, clinicId),
      columns: { settings: true },
    });
    const paso = Number((clinic?.settings as { defaultSlotMinutes?: number } | null)?.defaultSlotMinutes ?? 30);

    const desde = query.from ? new Date(`${query.from}T00:00:00`) : new Date();
    const hasta = new Date(desde);
    hasta.setDate(hasta.getDate() + query.days);

    const [hours, blocks, tomados, sedes, chairRows] = await Promise.all([
      this.db
        .select({
          professionalId: workingHours.professionalId,
          professionalFirst: professionals.firstName,
          professionalLast: professionals.lastName,
          locationId: workingHours.locationId,
          locationName: locations.name,
          weekday: workingHours.weekday,
          startTime: workingHours.startTime,
          endTime: workingHours.endTime,
        })
        .from(workingHours)
        .innerJoin(professionals, eq(professionals.id, workingHours.professionalId))
        .innerJoin(locations, eq(locations.id, workingHours.locationId))
        .where(
          and(
            eq(professionals.clinicId, clinicId),
            eq(professionals.isActive, true),
            eq(workingHours.isActive, true),
            query.locationId ? eq(workingHours.locationId, query.locationId) : undefined,
            query.professionalId ? eq(workingHours.professionalId, query.professionalId) : undefined,
          ),
        ),
      this.db
        .select({
          locationId: scheduleBlocks.locationId,
          professionalId: scheduleBlocks.professionalId,
          chairId: scheduleBlocks.chairId,
          startsAt: scheduleBlocks.startsAt,
          endsAt: scheduleBlocks.endsAt,
        })
        .from(scheduleBlocks)
        .where(
          and(
            eq(scheduleBlocks.clinicId, clinicId),
            sql`${scheduleBlocks.endsAt} > ${desde} and ${scheduleBlocks.startsAt} < ${hasta}`,
          ),
        ),
      this.db
        .select({
          professionalId: appointments.professionalId,
          chairId: appointments.chairId,
          startsAt: appointments.startsAt,
          endsAt: appointments.endsAt,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.clinicId, clinicId),
            inArray(appointments.status, ACTIVE_STATUSES),
            sql`${appointments.endsAt} > ${desde} and ${appointments.startsAt} < ${hasta}`,
          ),
        ),
      this.db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(and(eq(locations.clinicId, clinicId), eq(locations.isActive, true))),
      this.db
        .select({ id: chairs.id, locationId: chairs.locationId })
        .from(chairs)
        .innerJoin(locations, eq(locations.id, chairs.locationId))
        .where(and(eq(locations.clinicId, clinicId), eq(chairs.isActive, true)))
        .orderBy(asc(chairs.sortOrder), asc(chairs.name)),
    ]);

    if (hours.length === 0 || sedes.length === 0) return [];

    const libres: SlotDto[] = [];
    const ahora = Date.now();
    const cursor = new Date(desde);
    cursor.setHours(0, 0, 0, 0);

    for (let dia = 0; dia <= query.days && libres.length < query.limit; dia++) {
      const fecha = new Date(cursor);
      fecha.setDate(fecha.getDate() + dia);
      const weekday = fecha.getDay();

      const tramosDelDia = hours.filter((hour) => hour.weekday === weekday);

      for (const tramo of tramosDelDia) {
        const abre = minutesFromText(tramo.startTime);
        const cierra = minutesFromText(tramo.endTime);

        for (let minuto = abre; minuto + query.durationMin <= cierra; minuto += paso) {
          if (libres.length >= query.limit) break;

          const inicio = new Date(fecha);
          inicio.setHours(0, minuto, 0, 0);
          const fin = new Date(inicio.getTime() + query.durationMin * 60_000);

          // Nada en el pasado, ni dentro de la proxima hora: nadie llega.
          if (inicio.getTime() < ahora + 60 * 60_000) continue;

          const bloqueado = blocks.some(
            (block) =>
              block.startsAt < fin &&
              block.endsAt > inicio &&
              (!block.locationId || block.locationId === tramo.locationId) &&
              (!block.professionalId || block.professionalId === tramo.professionalId),
          );
          if (bloqueado) continue;

          const ocupadoProfesional = tomados.some(
            (turno) =>
              turno.professionalId === tramo.professionalId &&
              turno.startsAt < fin &&
              turno.endsAt > inicio,
          );
          if (ocupadoProfesional) continue;

          // Un sillon libre de esa sede, si la sede tiene sillones cargados.
          const sillonesSede = chairRows.filter((chair) => chair.locationId === tramo.locationId);
          const sillon =
            sillonesSede.find(
              (chair) =>
                !tomados.some(
                  (turno) => turno.chairId === chair.id && turno.startsAt < fin && turno.endsAt > inicio,
                ) &&
                !blocks.some(
                  (block) =>
                    block.chairId === chair.id && block.startsAt < fin && block.endsAt > inicio,
                ),
            ) ?? null;

          if (sillonesSede.length > 0 && !sillon) continue;

          libres.push({
            startsAt: inicio.toISOString(),
            endsAt: fin.toISOString(),
            professionalId: tramo.professionalId,
            professionalName: `${tramo.professionalLast}, ${tramo.professionalFirst}`,
            locationId: tramo.locationId,
            locationName: tramo.locationName,
            chairId: sillon?.id ?? null,
          });
        }
      }
    }

    return libres
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, query.limit);
  }

  /* ================================================================ */
  /* El chequeo que usa la agenda al guardar un turno                  */
  /* ================================================================ */

  /**
   * Devuelve el primer motivo por el que ese hueco no deberia usarse, o null.
   * No decide: el que llama avisa y deja agendar igual si insisten.
   */
  async checkAvailability(params: {
    clinicId: string;
    professionalId: string;
    locationId: string;
    chairId?: string | null;
    startsAt: Date;
    endsAt: Date;
  }): Promise<AvailabilityIssue | null> {
    const bloqueo = await this.findBlock(params);
    if (bloqueo) return bloqueo;

    return this.checkWorkingHours(params);
  }

  private async findBlock(params: {
    clinicId: string;
    professionalId: string;
    locationId: string;
    chairId?: string | null;
    startsAt: Date;
    endsAt: Date;
  }): Promise<AvailabilityIssue | null> {
    const rows = await this.db
      .select({
        reason: scheduleBlocks.reason,
        startsAt: scheduleBlocks.startsAt,
        endsAt: scheduleBlocks.endsAt,
      })
      .from(scheduleBlocks)
      .where(
        and(
          eq(scheduleBlocks.clinicId, params.clinicId),
          sql`${scheduleBlocks.startsAt} < ${params.endsAt} and ${scheduleBlocks.endsAt} > ${params.startsAt}`,
          // Sin sede, el bloqueo es de todo el consultorio; lo mismo con el
          // profesional y el sillon.
          or(isNull(scheduleBlocks.locationId), eq(scheduleBlocks.locationId, params.locationId)),
          or(
            isNull(scheduleBlocks.professionalId),
            eq(scheduleBlocks.professionalId, params.professionalId),
          ),
          params.chairId
            ? or(isNull(scheduleBlocks.chairId), eq(scheduleBlocks.chairId, params.chairId))
            : isNull(scheduleBlocks.chairId),
        ),
      )
      .orderBy(asc(scheduleBlocks.startsAt))
      .limit(1);

    if (rows.length === 0) return null;

    const block = rows[0];
    const desde = block.startsAt.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
    const hasta = block.endsAt.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });

    return {
      kind: "bloqueado",
      message: `La agenda esta bloqueada por "${block.reason}" desde el ${desde} hasta el ${hasta}.`,
    };
  }

  private async checkWorkingHours(params: {
    professionalId: string;
    locationId: string;
    startsAt: Date;
    endsAt: Date;
  }): Promise<AvailabilityIssue | null> {
    const hours = await this.db
      .select({
        locationId: workingHours.locationId,
        weekday: workingHours.weekday,
        startTime: workingHours.startTime,
        endTime: workingHours.endTime,
      })
      .from(workingHours)
      .where(
        and(eq(workingHours.professionalId, params.professionalId), eq(workingHours.isActive, true)),
      );

    // Sin horario cargado no hay nada que validar: el consultorio todavia no
    // definio cuando atiende cada uno.
    if (hours.length === 0) return null;

    const weekday = params.startsAt.getDay();
    const tramos = hours.filter(
      (hour) => hour.weekday === weekday && hour.locationId === params.locationId,
    );

    if (tramos.length === 0) {
      return {
        kind: "fuera-de-horario",
        message: `Ese profesional no atiende los ${WEEKDAY_LABEL[weekday].toLowerCase()} en esta sede.`,
      };
    }

    const desde = minutesOfDay(params.startsAt);
    const hasta = minutesOfDay(params.endsAt);
    const entra = tramos.some(
      (tramo) => desde >= minutesFromText(tramo.startTime) && hasta <= minutesFromText(tramo.endTime),
    );

    if (entra) return null;

    const listado = tramos
      .map((tramo) => `${hhmm(tramo.startTime)} a ${hhmm(tramo.endTime)}`)
      .join(" y ");

    return {
      kind: "fuera-de-horario",
      message: `Los ${WEEKDAY_LABEL[weekday].toLowerCase()} atiende de ${listado}.`,
    };
  }
}
