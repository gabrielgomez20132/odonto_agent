import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type {
  CashByMethodDto,
  CashClosureDto,
  CashClosureValues,
  CashDayDto,
  CashDayQuery,
  CashMovementDto,
  PaymentMethod,
} from "../../contract";
import { paymentMethods } from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  appointments,
  cashClosures,
  locations,
  patients,
  payments,
  users,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/** "2026-09-12" en la zona del servidor, que es la que usa toda la app. */
function hoy(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function toNumber(value: string | number | null): number {
  return Number(value ?? 0);
}

@Injectable()
export class CashService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ================================================================ */
  /* El dia                                                            */
  /* ================================================================ */

  async day(clinicId: string, query: CashDayQuery): Promise<CashDayDto> {
    const date = query.date ?? hoy();
    const locationId = query.locationId ?? null;

    const scope = and(
      eq(payments.clinicId, clinicId),
      eq(payments.paidOn, date),
      locationId ? eq(payments.locationId, locationId) : undefined,
    );

    const [rows, clinicLocations, turnos, cierre, ultimos] = await Promise.all([
      this.db
        .select({
          id: payments.id,
          patientId: payments.patientId,
          patientFirst: patients.firstName,
          patientLast: patients.lastName,
          amount: payments.amount,
          method: payments.method,
          isRefund: payments.isRefund,
          reference: payments.reference,
          notes: payments.notes,
          locationId: payments.locationId,
          locationName: locations.name,
          createdByName: users.name,
          createdAt: payments.createdAt,
        })
        .from(payments)
        .innerJoin(patients, eq(patients.id, payments.patientId))
        .leftJoin(locations, eq(locations.id, payments.locationId))
        .leftJoin(users, eq(users.id, payments.createdBy))
        .where(scope)
        .orderBy(asc(payments.createdAt)),
      this.db
        .select({ id: locations.id, name: locations.name })
        .from(locations)
        .where(and(eq(locations.clinicId, clinicId), eq(locations.isActive, true)))
        .orderBy(asc(locations.name)),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(appointments)
        .where(
          and(
            eq(appointments.clinicId, clinicId),
            sql`${appointments.startsAt}::date = ${date}::date`,
            inArray(appointments.status, ["completado"]),
            locationId ? eq(appointments.locationId, locationId) : undefined,
          ),
        ),
      locationId ? this.findClosure(clinicId, locationId, date) : Promise.resolve(null),
      this.recentClosures(clinicId, locationId),
    ]);

    const movements: CashMovementDto[] = rows.map((row) => ({
      id: row.id,
      patientId: row.patientId,
      patientName: `${row.patientLast}, ${row.patientFirst}`,
      amount: toNumber(row.amount),
      method: row.method as PaymentMethod,
      isRefund: row.isRefund,
      reference: row.reference,
      notes: row.notes,
      locationId: row.locationId,
      locationName: row.locationName,
      createdByName: row.createdByName,
      createdAt: row.createdAt.toISOString(),
    }));

    const collected = movements
      .filter((movement) => !movement.isRefund)
      .reduce((total, movement) => total + movement.amount, 0);
    const refunded = movements
      .filter((movement) => movement.isRefund)
      .reduce((total, movement) => total + movement.amount, 0);

    const byMethod: CashByMethodDto[] = paymentMethods
      .map((method) => {
        const delMedio = movements.filter((movement) => movement.method === method);
        return {
          method,
          amount: delMedio.reduce(
            (total, movement) => total + (movement.isRefund ? -movement.amount : movement.amount),
            0,
          ),
          count: delMedio.length,
        };
      })
      .filter((entry) => entry.count > 0);

    return {
      date,
      locationId,
      locationName: clinicLocations.find((l) => l.id === locationId)?.name ?? null,
      collected,
      refunded,
      net: collected - refunded,
      cash: byMethod.find((entry) => entry.method === "efectivo")?.amount ?? 0,
      byMethod,
      movements,
      appointmentsDone: Number(turnos[0]?.total ?? 0),
      closure: cierre,
      locations: clinicLocations,
      recentClosures: ultimos,
    };
  }

  /* ================================================================ */
  /* Cierres                                                           */
  /* ================================================================ */

  private mapClosure(row: {
    id: string;
    closedOn: string;
    locationId: string;
    locationName: string | null;
    expectedCash: string;
    countedCash: string;
    difference: string;
    totals: Record<string, number> | null;
    notes: string | null;
    closedByName: string | null;
    closedAt: Date;
  }): CashClosureDto {
    return {
      id: row.id,
      closedOn: row.closedOn,
      locationId: row.locationId,
      locationName: row.locationName ?? "Sede",
      expectedCash: toNumber(row.expectedCash),
      countedCash: toNumber(row.countedCash),
      difference: toNumber(row.difference),
      totals: row.totals,
      notes: row.notes,
      closedByName: row.closedByName,
      closedAt: row.closedAt.toISOString(),
    };
  }

  private closureSelect() {
    return this.db
      .select({
        id: cashClosures.id,
        closedOn: cashClosures.closedOn,
        locationId: cashClosures.locationId,
        locationName: locations.name,
        expectedCash: cashClosures.expectedCash,
        countedCash: cashClosures.countedCash,
        difference: cashClosures.difference,
        totals: cashClosures.totals,
        notes: cashClosures.notes,
        closedByName: users.name,
        closedAt: cashClosures.closedAt,
      })
      .from(cashClosures)
      .leftJoin(locations, eq(locations.id, cashClosures.locationId))
      .leftJoin(users, eq(users.id, cashClosures.closedBy));
  }

  private async findClosure(
    clinicId: string,
    locationId: string,
    date: string,
  ): Promise<CashClosureDto | null> {
    const rows = await this.closureSelect()
      .where(
        and(
          eq(cashClosures.clinicId, clinicId),
          eq(cashClosures.locationId, locationId),
          eq(cashClosures.closedOn, date),
        ),
      )
      .limit(1);

    return rows[0] ? this.mapClosure(rows[0]) : null;
  }

  private async recentClosures(
    clinicId: string,
    locationId: string | null,
  ): Promise<CashClosureDto[]> {
    const rows = await this.closureSelect()
      .where(
        and(
          eq(cashClosures.clinicId, clinicId),
          locationId ? eq(cashClosures.locationId, locationId) : undefined,
        ),
      )
      .orderBy(desc(cashClosures.closedOn))
      .limit(8);

    return rows.map((row) => this.mapClosure(row));
  }

  /**
   * Cierra la caja de un dia y una sede. El esperado se recalcula aca, nunca
   * se toma del navegador: es el numero contra el que se compara el cajon.
   */
  async close(user: RequestUser, values: CashClosureValues): Promise<CashClosureDto> {
    if (values.date > hoy()) {
      throw new BadRequestException("No se puede cerrar la caja de un dia que todavia no paso.");
    }

    const location = await this.db.query.locations.findFirst({
      where: and(eq(locations.id, values.locationId), eq(locations.clinicId, user.clinicId)),
      columns: { id: true },
    });
    if (!location) throw new BadRequestException("La sede no existe");

    const yaEsta = await this.findClosure(user.clinicId, values.locationId, values.date);
    if (yaEsta) {
      throw new ConflictException(
        "La caja de ese dia ya esta cerrada. Si hay que corregirla, reabrila primero.",
      );
    }

    const dia = await this.day(user.clinicId, {
      date: values.date,
      locationId: values.locationId,
    });

    const totals = Object.fromEntries(dia.byMethod.map((entry) => [entry.method, entry.amount]));
    const difference = Number((values.countedCash - dia.cash).toFixed(2));

    const [created] = await this.db
      .insert(cashClosures)
      .values({
        clinicId: user.clinicId,
        locationId: values.locationId,
        closedOn: values.date,
        expectedCash: dia.cash.toFixed(2),
        countedCash: values.countedCash.toFixed(2),
        difference: difference.toFixed(2),
        totals,
        notes: values.notes ?? null,
        closedBy: user.id,
      })
      .returning({ id: cashClosures.id });

    const cierre = await this.findClosure(user.clinicId, values.locationId, values.date);
    if (!cierre) throw new ConflictException("No pudimos leer el cierre recien hecho.");
    return { ...cierre, id: created.id };
  }

  /** Reabrir borra el cierre: el dia vuelve a quedar editable. */
  async reopen(user: RequestUser, id: string): Promise<void> {
    const [deleted] = await this.db
      .delete(cashClosures)
      .where(and(eq(cashClosures.id, id), eq(cashClosures.clinicId, user.clinicId)))
      .returning({ id: cashClosures.id });

    if (!deleted) {
      throw new BadRequestException("Ese cierre no existe.");
    }
  }
}
