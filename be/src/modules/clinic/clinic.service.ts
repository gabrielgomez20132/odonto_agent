import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { ClinicContextDto } from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  chairs,
  clinics,
  locations,
  practices,
  professionalLocations,
  professionals,
} from "../../database/schema/index";

@Injectable()
export class ClinicService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /**
   * Todo lo que la app necesita para poblar selectores y columnas de agenda.
   * Va en una sola llamada porque el frontend lo pide siempre junto y cambia
   * poco: es el candidato natural a cachear.
   */
  async getContext(clinicId: string): Promise<Omit<ClinicContextDto, "permissions">> {
    const clinic = await this.db.query.clinics.findFirst({ where: eq(clinics.id, clinicId) });
    if (!clinic) throw new NotFoundException("La clinica no existe.");

    const clinicLocations = await this.db.query.locations.findMany({
      where: and(eq(locations.clinicId, clinicId), eq(locations.isActive, true)),
      orderBy: asc(locations.name),
    });

    const locationIds = clinicLocations.map((l) => l.id);

    const [clinicChairs, clinicProfessionals, clinicPractices] = await Promise.all([
      locationIds.length
        ? this.db.query.chairs.findMany({
            where: and(inArray(chairs.locationId, locationIds), eq(chairs.isActive, true)),
            orderBy: [asc(chairs.sortOrder), asc(chairs.name)],
          })
        : Promise.resolve([]),
      this.db.query.professionals.findMany({
        where: and(eq(professionals.clinicId, clinicId), eq(professionals.isActive, true)),
        orderBy: [asc(professionals.lastName), asc(professionals.firstName)],
      }),
      this.db.query.practices.findMany({
        where: and(eq(practices.clinicId, clinicId), eq(practices.isActive, true)),
        orderBy: [asc(practices.category), asc(practices.name)],
      }),
    ]);

    const assignments = clinicProfessionals.length
      ? await this.db
          .select({
            professionalId: professionalLocations.professionalId,
            locationId: professionalLocations.locationId,
          })
          .from(professionalLocations)
          .where(
            inArray(
              professionalLocations.professionalId,
              clinicProfessionals.map((p) => p.id),
            ),
          )
      : [];

    return {
      clinic: {
        id: clinic.id,
        name: clinic.name,
        slug: clinic.slug,
        plan: clinic.plan,
        timezone: clinic.timezone,
        currency: clinic.currency,
        settings: clinic.settings ?? {},
      },
      locations: clinicLocations.map((l) => ({
        id: l.id,
        name: l.name,
        address: l.address,
        city: l.city,
        province: l.province,
        phone: l.phone,
        color: l.color,
      })),
      chairs: clinicChairs.map((c) => ({
        id: c.id,
        locationId: c.locationId,
        name: c.name,
        color: c.color,
        sortOrder: c.sortOrder,
      })),
      professionals: clinicProfessionals.map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        licenseNumber: p.licenseNumber,
        specialty: p.specialty,
        color: p.color,
        locationIds: assignments
          .filter((entry) => entry.professionalId === p.id)
          .map((entry) => entry.locationId),
      })),
      practices: clinicPractices.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        defaultDurationMin: p.defaultDurationMin,
        basePrice: p.basePrice,
        requiresTooth: p.requiresTooth,
        requiresSurfaces: p.requiresSurfaces,
        color: p.color,
      })),
    };
  }
}
