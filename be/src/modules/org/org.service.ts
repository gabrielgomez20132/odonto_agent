import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type {
  ChairDetailDto,
  ChairUpdateValues,
  ChairValues,
  ClinicUpdateValues,
  LocationDetailDto,
  LocationUpdateValues,
  LocationValues,
  OrgSettingsDto,
  ProfessionalDetailDto,
  ProfessionalUpdateValues,
  ProfessionalValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  chairs,
  clinics,
  locations,
  professionalLocations,
  professionals,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

@Injectable()
export class OrgService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ================================================================ */
  /* Todo junto                                                        */
  /* ================================================================ */

  async settings(clinicId: string): Promise<OrgSettingsDto> {
    const [clinic, clinicLocations, clinicProfessionals] = await Promise.all([
      this.clinic(clinicId),
      this.locations(clinicId),
      this.professionals(clinicId),
    ]);

    return { clinic, locations: clinicLocations, professionals: clinicProfessionals };
  }

  /* ================================================================ */
  /* Consultorio                                                       */
  /* ================================================================ */

  private async clinic(clinicId: string): Promise<OrgSettingsDto["clinic"]> {
    const row = await this.db.query.clinics.findFirst({ where: eq(clinics.id, clinicId) });
    if (!row) throw new NotFoundException("La clinica no existe");

    const settings = row.settings ?? {};
    return {
      id: row.id,
      name: row.name,
      taxId: row.taxId,
      email: row.email,
      phone: row.phone,
      timezone: row.timezone,
      plan: row.plan,
      defaultSlotMinutes: settings.defaultSlotMinutes ?? 30,
      agendaStartHour: settings.agendaStartHour ?? 8,
      agendaEndHour: settings.agendaEndHour ?? 20,
      remindersEnabled: settings.remindersEnabled ?? true,
    };
  }

  /**
   * Datos del consultorio y preferencias de agenda. Las preferencias viven en
   * un jsonb, asi que se mezclan con lo que ya habia en vez de pisarlo: si
   * manana se agrega una opcion, la de hoy no se pierde.
   */
  async updateClinic(user: RequestUser, values: ClinicUpdateValues): Promise<OrgSettingsDto["clinic"]> {
    const current = await this.db.query.clinics.findFirst({ where: eq(clinics.id, user.clinicId) });
    if (!current) throw new NotFoundException("La clinica no existe");

    if (values.agendaEndHour <= values.agendaStartHour) {
      throw new ConflictException("La hora de cierre tiene que ser posterior a la de apertura.");
    }

    await this.db
      .update(clinics)
      .set({
        name: values.name,
        taxId: values.taxId || null,
        email: values.email || null,
        phone: values.phone || null,
        timezone: values.timezone,
        settings: {
          ...(current.settings ?? {}),
          defaultSlotMinutes: values.defaultSlotMinutes,
          agendaStartHour: values.agendaStartHour,
          agendaEndHour: values.agendaEndHour,
          remindersEnabled: values.remindersEnabled,
        },
        updatedAt: new Date(),
      })
      .where(eq(clinics.id, user.clinicId));

    return this.clinic(user.clinicId);
  }

  /* ================================================================ */
  /* Sedes y sillones                                                  */
  /* ================================================================ */

  async locations(clinicId: string): Promise<LocationDetailDto[]> {
    const rows = await this.db
      .select({
        id: locations.id,
        name: locations.name,
        address: locations.address,
        city: locations.city,
        province: locations.province,
        postalCode: locations.postalCode,
        phone: locations.phone,
        timezone: locations.timezone,
        color: locations.color,
        isActive: locations.isActive,
        appointmentsCount: sql<number>`(
          select count(*)::int from appointments a where a.location_id = ${sql.raw('"locations"."id"')}
        )`,
      })
      .from(locations)
      .where(eq(locations.clinicId, clinicId))
      .orderBy(asc(locations.name));

    if (rows.length === 0) return [];

    const chairRows = await this.db
      .select({
        id: chairs.id,
        locationId: chairs.locationId,
        name: chairs.name,
        color: chairs.color,
        sortOrder: chairs.sortOrder,
        isActive: chairs.isActive,
        appointmentsCount: sql<number>`(
          select count(*)::int from appointments a where a.chair_id = ${sql.raw('"chairs"."id"')}
        )`,
      })
      .from(chairs)
      .where(inArray(chairs.locationId, rows.map((row) => row.id)))
      .orderBy(asc(chairs.sortOrder), asc(chairs.name));

    return rows.map((row) => ({
      ...row,
      appointmentsCount: Number(row.appointmentsCount),
      chairs: chairRows
        .filter((chair) => chair.locationId === row.id)
        .map((chair) => ({ ...chair, appointmentsCount: Number(chair.appointmentsCount) })),
    }));
  }

  private async location(clinicId: string, id: string): Promise<LocationDetailDto> {
    const found = (await this.locations(clinicId)).find((row) => row.id === id);
    if (!found) throw new NotFoundException("La sede no existe");
    return found;
  }

  async createLocation(user: RequestUser, values: LocationValues): Promise<LocationDetailDto> {
    const [row] = await this.db
      .insert(locations)
      .values({
        clinicId: user.clinicId,
        name: values.name,
        address: values.address || null,
        city: values.city || null,
        province: values.province || null,
        postalCode: values.postalCode || null,
        phone: values.phone || null,
        timezone: values.timezone,
        color: values.color,
        isActive: values.isActive,
      })
      .returning({ id: locations.id });

    return this.location(user.clinicId, row.id);
  }

  async updateLocation(
    user: RequestUser,
    id: string,
    values: LocationUpdateValues,
  ): Promise<LocationDetailDto> {
    await this.location(user.clinicId, id);

    await this.db
      .update(locations)
      .set({
        ...values,
        ...(values.address !== undefined ? { address: values.address || null } : {}),
        ...(values.city !== undefined ? { city: values.city || null } : {}),
        ...(values.province !== undefined ? { province: values.province || null } : {}),
        ...(values.postalCode !== undefined ? { postalCode: values.postalCode || null } : {}),
        ...(values.phone !== undefined ? { phone: values.phone || null } : {}),
      })
      .where(and(eq(locations.id, id), eq(locations.clinicId, user.clinicId)));

    return this.location(user.clinicId, id);
  }

  /**
   * Una sede con turnos no se borra: los turnos viejos quedarian sin sede y la
   * agenda historica dejaria de tener sentido. Se desactiva.
   */
  async removeLocation(user: RequestUser, id: string): Promise<void> {
    const location = await this.location(user.clinicId, id);
    if (location.appointmentsCount > 0) {
      throw new ConflictException(
        "Esta sede tiene turnos agendados. Desactivala en vez de borrarla.",
      );
    }
    await this.db
      .delete(locations)
      .where(and(eq(locations.id, id), eq(locations.clinicId, user.clinicId)));
  }

  async createChair(user: RequestUser, locationId: string, values: ChairValues): Promise<ChairDetailDto> {
    await this.location(user.clinicId, locationId);

    const [row] = await this.db
      .insert(chairs)
      .values({ locationId, ...values })
      .returning({ id: chairs.id });

    return this.chair(user.clinicId, row.id);
  }

  private async chair(clinicId: string, id: string): Promise<ChairDetailDto> {
    const found = (await this.locations(clinicId))
      .flatMap((location) => location.chairs)
      .find((chair) => chair.id === id);

    if (!found) throw new NotFoundException("El sillon no existe");
    return found;
  }

  async updateChair(user: RequestUser, id: string, values: ChairUpdateValues): Promise<ChairDetailDto> {
    await this.chair(user.clinicId, id);
    // Mover un sillon a otra sede solo vale si la sede es de la misma clinica.
    if (values.locationId) await this.location(user.clinicId, values.locationId);

    await this.db.update(chairs).set(values).where(eq(chairs.id, id));
    return this.chair(user.clinicId, id);
  }

  async removeChair(user: RequestUser, id: string): Promise<void> {
    const chair = await this.chair(user.clinicId, id);
    if (chair.appointmentsCount > 0) {
      throw new ConflictException(
        "Este sillon tiene turnos agendados. Desactivalo en vez de borrarlo.",
      );
    }
    await this.db.delete(chairs).where(eq(chairs.id, id));
  }

  /* ================================================================ */
  /* Profesionales                                                     */
  /* ================================================================ */

  async professionals(clinicId: string): Promise<ProfessionalDetailDto[]> {
    const rows = await this.db
      .select({
        id: professionals.id,
        firstName: professionals.firstName,
        lastName: professionals.lastName,
        licenseNumber: professionals.licenseNumber,
        specialty: professionals.specialty,
        email: professionals.email,
        phone: professionals.phone,
        color: professionals.color,
        commissionPct: professionals.commissionPct,
        isActive: professionals.isActive,
        hasUser: sql<boolean>`${professionals.userId} is not null`,
        appointmentsCount: sql<number>`(
          select count(*)::int from appointments a
          where a.professional_id = ${sql.raw('"professionals"."id"')}
        )`,
      })
      .from(professionals)
      .where(eq(professionals.clinicId, clinicId))
      .orderBy(asc(professionals.lastName), asc(professionals.firstName));

    if (rows.length === 0) return [];

    const assignments = await this.db
      .select({
        professionalId: professionalLocations.professionalId,
        locationId: professionalLocations.locationId,
      })
      .from(professionalLocations)
      .where(inArray(professionalLocations.professionalId, rows.map((row) => row.id)));

    return rows.map((row) => ({
      ...row,
      hasUser: Boolean(row.hasUser),
      appointmentsCount: Number(row.appointmentsCount),
      locationIds: assignments
        .filter((entry) => entry.professionalId === row.id)
        .map((entry) => entry.locationId),
    }));
  }

  private async professional(clinicId: string, id: string): Promise<ProfessionalDetailDto> {
    const found = (await this.professionals(clinicId)).find((row) => row.id === id);
    if (!found) throw new NotFoundException("El profesional no existe");
    return found;
  }

  async createProfessional(
    user: RequestUser,
    values: ProfessionalValues,
  ): Promise<ProfessionalDetailDto> {
    const [row] = await this.db
      .insert(professionals)
      .values({
        clinicId: user.clinicId,
        firstName: values.firstName,
        lastName: values.lastName,
        licenseNumber: values.licenseNumber || null,
        specialty: values.specialty || null,
        email: values.email || null,
        phone: values.phone || null,
        color: values.color,
        commissionPct: values.commissionPct,
        isActive: values.isActive,
      })
      .returning({ id: professionals.id });

    await this.setLocations(user.clinicId, row.id, values.locationIds);
    return this.professional(user.clinicId, row.id);
  }

  async updateProfessional(
    user: RequestUser,
    id: string,
    values: ProfessionalUpdateValues,
  ): Promise<ProfessionalDetailDto> {
    await this.professional(user.clinicId, id);

    const { locationIds, ...rest } = values;
    await this.db
      .update(professionals)
      .set({
        ...rest,
        ...(rest.licenseNumber !== undefined ? { licenseNumber: rest.licenseNumber || null } : {}),
        ...(rest.specialty !== undefined ? { specialty: rest.specialty || null } : {}),
        ...(rest.email !== undefined ? { email: rest.email || null } : {}),
        ...(rest.phone !== undefined ? { phone: rest.phone || null } : {}),
      })
      .where(and(eq(professionals.id, id), eq(professionals.clinicId, user.clinicId)));

    if (locationIds !== undefined) await this.setLocations(user.clinicId, id, locationIds);

    return this.professional(user.clinicId, id);
  }

  /** Reemplaza las sedes del profesional, verificando que sean de su clinica. */
  private async setLocations(clinicId: string, professionalId: string, locationIds: string[]) {
    await this.db
      .delete(professionalLocations)
      .where(eq(professionalLocations.professionalId, professionalId));

    if (locationIds.length === 0) return;

    const valid = await this.db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.clinicId, clinicId), inArray(locations.id, locationIds)));

    if (valid.length !== locationIds.length) {
      throw new NotFoundException("Alguna de las sedes elegidas no existe");
    }

    await this.db
      .insert(professionalLocations)
      .values(valid.map((location) => ({ professionalId, locationId: location.id })));
  }

  /**
   * Un profesional con turnos no se borra: quedarian turnos y produccion sin
   * dueno. Se desactiva y deja de aparecer al agendar.
   */
  async removeProfessional(user: RequestUser, id: string): Promise<void> {
    const professional = await this.professional(user.clinicId, id);
    if (professional.appointmentsCount > 0) {
      throw new ConflictException(
        "Este profesional tiene turnos agendados. Desactivalo en vez de borrarlo.",
      );
    }
    await this.db
      .delete(professionals)
      .where(and(eq(professionals.id, id), eq(professionals.clinicId, user.clinicId)));
  }
}
