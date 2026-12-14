import { Inject, Injectable } from "@nestjs/common";
import { and, count, eq, gte, lte, sql } from "drizzle-orm";
import type {
  MonthMetricsDto,
  MonthlyActivityDto,
  ProductionByProfessionalDto,
  RecurrenceDto,
  TodayAgendaItemDto,
  TodaySummaryDto,
  TopPracticeDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { appointments, patients, treatmentItems } from "../../database/schema/index";

function startOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function startOfMonth(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function subMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() - months);
  return d;
}

@Injectable()
export class AnalyticsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Resumen del dia: lo primero que mira recepcion al abrir el sistema. */
  async today(clinicId: string, locationId?: string): Promise<TodaySummaryDto> {
    const now = new Date();

    const [row] = await this.db
      .select({
        total: count(),
        confirmados: sql<number>`count(*) filter (where ${appointments.status} = 'confirmado')::int`,
        completados: sql<number>`count(*) filter (where ${appointments.status} = 'completado')::int`,
        ausentes: sql<number>`count(*) filter (where ${appointments.status} = 'ausente')::int`,
        cancelados: sql<number>`count(*) filter (where ${appointments.status} = 'cancelado')::int`,
        enSala: sql<number>`count(*) filter (where ${appointments.status} in ('en_sala','en_atencion'))::int`,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          gte(appointments.startsAt, startOfDay(now)),
          lte(appointments.startsAt, endOfDay(now)),
          locationId ? eq(appointments.locationId, locationId) : undefined,
        ),
      );

    return {
      total: row?.total ?? 0,
      confirmados: Number(row?.confirmados ?? 0),
      completados: Number(row?.completados ?? 0),
      ausentes: Number(row?.ausentes ?? 0),
      cancelados: Number(row?.cancelados ?? 0),
      enSala: Number(row?.enSala ?? 0),
    };
  }

  /** Produccion, pacientes nuevos y ausentismo del mes en curso. */
  async month(clinicId: string): Promise<MonthMetricsDto> {
    const from = startOfMonth(new Date());

    const [[production], [newPatients], [attendance]] = await Promise.all([
      this.db
        .select({
          amount: sql<string>`coalesce(sum(${treatmentItems.unitPrice} * ${treatmentItems.quantity}), 0)`,
          practices: count(),
        })
        .from(treatmentItems)
        .where(
          and(
            eq(treatmentItems.clinicId, clinicId),
            eq(treatmentItems.status, "realizado"),
            gte(treatmentItems.performedAt, from),
          ),
        ),
      this.db
        .select({ value: count() })
        .from(patients)
        .where(and(eq(patients.clinicId, clinicId), gte(patients.createdAt, from))),
      this.db
        .select({
          total: count(),
          ausentes: sql<number>`count(*) filter (where ${appointments.status} = 'ausente')::int`,
          completados: sql<number>`count(*) filter (where ${appointments.status} = 'completado')::int`,
        })
        .from(appointments)
        .where(and(eq(appointments.clinicId, clinicId), gte(appointments.startsAt, from))),
    ]);

    const total = attendance?.total ?? 0;
    const ausentes = Number(attendance?.ausentes ?? 0);

    return {
      production: Number(production?.amount ?? 0),
      practicesDone: production?.practices ?? 0,
      newPatients: newPatients?.value ?? 0,
      appointments: total,
      completed: Number(attendance?.completados ?? 0),
      noShowRate: total > 0 ? (ausentes / total) * 100 : 0,
    };
  }

  /** Produccion por odontologo: quien factura cuanto en el mes. */
  async productionByProfessional(clinicId: string): Promise<ProductionByProfessionalDto[]> {
    const from = startOfMonth(new Date());

    const rows = await this.db.execute(sql`
      select
        p.id::text as id,
        (p.last_name || ', ' || p.first_name) as name,
        p.color as color,
        count(ti.id)::int as practices,
        coalesce(sum(ti.unit_price * ti.quantity), 0)::float as amount
      from professionals p
      left join treatment_items ti
        on ti.professional_id = p.id
        and ti.status = 'realizado'
        and ti.performed_at >= ${from}
      where p.clinic_id = ${clinicId} and p.is_active = true
      group by p.id, p.last_name, p.first_name, p.color
      order by amount desc
    `);

    return (rows.rows ?? []) as unknown as ProductionByProfessionalDto[];
  }

  /** Practicas mas realizadas: de que vive el consultorio. */
  async topPractices(clinicId: string, limit = 8): Promise<TopPracticeDto[]> {
    const from = startOfMonth(subMonths(new Date(), 5));

    const rows = await this.db.execute(sql`
      select
        pr.name as name,
        pr.category as category,
        count(ti.id)::int as total,
        coalesce(sum(ti.unit_price * ti.quantity), 0)::float as amount
      from treatment_items ti
      join practices pr on pr.id = ti.practice_id
      where ti.clinic_id = ${clinicId}
        and ti.status = 'realizado'
        and ti.performed_at >= ${from}
      group by pr.name, pr.category
      order by total desc
      limit ${limit}
    `);

    return (rows.rows ?? []) as unknown as TopPracticeDto[];
  }

  /** Evolucion mensual: turnos atendidos, perdidos y pacientes nuevos. */
  async monthlyActivity(clinicId: string, months = 6): Promise<MonthlyActivityDto[]> {
    const from = startOfMonth(subMonths(new Date(), months - 1));

    const rows = await this.db.execute(sql`
      with meses as (
        select generate_series(${from}::date, current_date, '1 month')::date as mes
      )
      select
        to_char(m.mes, 'YYYY-MM') as period,
        (
          select count(*)::int from appointments a
          where a.clinic_id = ${clinicId}
            and a.status = 'completado'
            and date_trunc('month', a.starts_at) = date_trunc('month', m.mes)
        ) as completed,
        (
          select count(*)::int from appointments a
          where a.clinic_id = ${clinicId}
            and a.status in ('ausente','cancelado')
            and date_trunc('month', a.starts_at) = date_trunc('month', m.mes)
        ) as missed,
        (
          select count(*)::int from patients p
          where p.clinic_id = ${clinicId}
            and date_trunc('month', p.created_at) = date_trunc('month', m.mes)
        ) as "newPatients"
      from meses m
      order by period
    `);

    return (rows.rows ?? []) as unknown as MonthlyActivityDto[];
  }

  /** Cuantos pacientes vuelven: unico, recurrente o fiel. */
  async recurrence(clinicId: string): Promise<RecurrenceDto> {
    const rows = await this.db.execute(sql`
      select
        count(*) filter (where visitas = 1)::int as unicos,
        count(*) filter (where visitas between 2 and 4)::int as recurrentes,
        count(*) filter (where visitas >= 5)::int as fieles
      from (
        select a.patient_id, count(*)::int as visitas
        from appointments a
        where a.clinic_id = ${clinicId} and a.status = 'completado'
        group by a.patient_id
      ) t
    `);

    const row = (rows.rows?.[0] ?? {}) as { unicos?: number; recurrentes?: number; fieles?: number };
    return {
      unicos: Number(row.unicos ?? 0),
      recurrentes: Number(row.recurrentes ?? 0),
      fieles: Number(row.fieles ?? 0),
    };
  }

  /** Turnos de hoy en orden, para la columna lateral del panel. */
  async todayAgenda(clinicId: string, locationId?: string, limit = 12): Promise<TodayAgendaItemDto[]> {
    const now = new Date();

    const rows = await this.db.execute(sql`
      select
        a.id::text as id,
        a.starts_at as "startsAt",
        a.status::text as status,
        (p.last_name || ', ' || p.first_name) as "patientName",
        p.id::text as "patientId",
        coalesce(pr.name, a.reason, 'Consulta') as practice,
        (prof.last_name || ', ' || prof.first_name) as professional,
        prof.color as color,
        c.name as chair
      from appointments a
      join patients p on p.id = a.patient_id
      join professionals prof on prof.id = a.professional_id
      left join practices pr on pr.id = a.practice_id
      left join chairs c on c.id = a.chair_id
      where a.clinic_id = ${clinicId}
        and a.starts_at >= ${startOfDay(now)}
        and a.starts_at <= ${endOfDay(now)}
        ${locationId ? sql`and a.location_id = ${locationId}` : sql``}
      order by a.starts_at
      limit ${limit}
    `);

    return (rows.rows ?? []).map((row) => {
      const item = row as unknown as TodayAgendaItemDto & { startsAt: Date | string };
      return { ...item, startsAt: new Date(item.startsAt).toISOString() };
    });
  }
}
