import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import {
  parseMoneyCell,
  parsePracticeImport,
  truthyCell,
  type InsurancePlanDetailDto,
  type InsurancePlanUpdateValues,
  type InsurancePlanValues,
  type InsurerDetailDto,
  type InsurerUpdateValues,
  type InsurerValues,
  type PlanPriceBulkValues,
  type PlanPricesDto,
  type PlanPriceValues,
  type PracticeDetailDto,
  type PracticeImportResultDto,
  type PracticeImportValues,
  type PracticeUpdateValues,
  type PracticeValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  insurancePlans,
  insurers,
  patientCoverages,
  planPractices,
  practices,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/** Los importes viajan como `numeric`, que Drizzle devuelve string. */
function money(value: string | null): number {
  return value === null ? 0 : Math.round(Number(value) * 100) / 100;
}

function amount(value: number): string {
  return value.toFixed(2);
}

@Injectable()
export class CatalogService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ================================================================ */
  /* Practicas                                                         */
  /* ================================================================ */

  async listPractices(
    clinicId: string,
    options: { q?: string; category?: string; includeInactive?: boolean } = {},
  ): Promise<PracticeDetailDto[]> {
    const term = options.q?.trim();
    const PRACTICE_ID = sql.raw('"practices"."id"');

    const rows = await this.db
      .select({
        id: practices.id,
        code: practices.code,
        name: practices.name,
        category: practices.category,
        description: practices.description,
        defaultDurationMin: practices.defaultDurationMin,
        basePrice: practices.basePrice,
        requiresTooth: practices.requiresTooth,
        requiresSurfaces: practices.requiresSurfaces,
        color: practices.color,
        isActive: practices.isActive,
        createdAt: practices.createdAt,
        usageCount: sql<number>`(
          select count(*)::int from treatment_items ti where ti.practice_id = ${PRACTICE_ID}
        ) + (
          select count(*)::int from appointments a where a.practice_id = ${PRACTICE_ID}
        )`,
        plansCount: sql<number>`(
          select count(*)::int from plan_practices pp where pp.practice_id = ${PRACTICE_ID}
        )`,
      })
      .from(practices)
      .where(
        and(
          eq(practices.clinicId, clinicId),
          options.includeInactive ? undefined : eq(practices.isActive, true),
          options.category ? eq(practices.category, options.category) : undefined,
          term
            ? or(ilike(practices.name, `%${term}%`), ilike(practices.code, `%${term}%`))
            : undefined,
        ),
      )
      .orderBy(asc(practices.category), asc(practices.code), asc(practices.name));

    return rows.map((row) => ({
      ...row,
      basePrice: money(row.basePrice),
      usageCount: Number(row.usageCount),
      plansCount: Number(row.plansCount),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getPractice(clinicId: string, id: string): Promise<PracticeDetailDto> {
    const found = (await this.listPractices(clinicId, { includeInactive: true })).find((p) => p.id === id);
    if (!found) throw new NotFoundException("La practica no existe");
    return found;
  }

  async createPractice(user: RequestUser, values: PracticeValues): Promise<PracticeDetailDto> {
    const [row] = await this.db
      .insert(practices)
      .values({
        clinicId: user.clinicId,
        code: values.code,
        name: values.name,
        category: values.category,
        description: values.description ?? null,
        defaultDurationMin: values.defaultDurationMin,
        basePrice: amount(values.basePrice),
        requiresTooth: values.requiresTooth,
        requiresSurfaces: values.requiresSurfaces,
        color: values.color,
        isActive: values.isActive,
      })
      .returning({ id: practices.id });

    return this.getPractice(user.clinicId, row.id);
  }

  async updatePractice(
    user: RequestUser,
    id: string,
    values: PracticeUpdateValues,
  ): Promise<PracticeDetailDto> {
    await this.getPractice(user.clinicId, id);

    const { basePrice, description, ...rest } = values;
    await this.db
      .update(practices)
      .set({
        ...rest,
        ...(description !== undefined ? { description: description || null } : {}),
        ...(basePrice !== undefined ? { basePrice: amount(basePrice) } : {}),
      })
      .where(and(eq(practices.id, id), eq(practices.clinicId, user.clinicId)));

    return this.getPractice(user.clinicId, id);
  }

  /**
   * Una practica que ya se uso en un turno o en un presupuesto no se borra:
   * borrarla dejaria huecos en la historia clinica y en la produccion. Se
   * desactiva y deja de aparecer al cargar, pero lo viejo sigue legible.
   */
  async removePractice(user: RequestUser, id: string): Promise<void> {
    const practice = await this.getPractice(user.clinicId, id);
    if (practice.usageCount > 0) {
      throw new ConflictException(
        "Esta practica ya se uso en turnos o presupuestos. Desactivala en vez de borrarla.",
      );
    }
    await this.db
      .delete(practices)
      .where(and(eq(practices.id, id), eq(practices.clinicId, user.clinicId)));
  }

  /* ================================================================ */
  /* Importacion del nomenclador                                       */
  /* ================================================================ */

  /**
   * Importa un nomenclador pegado desde una planilla. Con `dryRun` no escribe
   * nada y devuelve exactamente lo que haria: es la vista previa que se le
   * muestra al usuario antes de confirmar.
   */
  async importPractices(
    user: RequestUser,
    values: PracticeImportValues,
  ): Promise<PracticeImportResultDto> {
    const parsed = parsePracticeImport(values.text);

    const existing = await this.db.query.practices.findMany({
      where: eq(practices.clinicId, user.clinicId),
      columns: {
        id: true,
        code: true,
        name: true,
        category: true,
        basePrice: true,
        defaultDurationMin: true,
        requiresTooth: true,
      },
    });
    const byCode = new Map(existing.map((row) => [row.code.toUpperCase(), row]));

    const preview: PracticeImportResultDto["preview"] = [];
    const problems = [...parsed.problems];
    const toInsert: (typeof practices.$inferInsert)[] = [];
    const toUpdate: { id: string; values: Partial<typeof practices.$inferInsert> }[] = [];

    for (const row of parsed.rows) {
      const duration = Number.parseInt(row.defaultDurationMin.replace(/[^\d]/g, ""), 10);
      const price = parseMoneyCell(row.basePrice);

      if (row.basePrice.trim() !== "" && price === null) {
        problems.push({ line: row.line, detail: `Precio ilegible: "${row.basePrice}"` });
        continue;
      }

      const parsedRow = {
        code: row.code.slice(0, 24),
        name: row.name.slice(0, 160),
        category: (row.category || "General").slice(0, 80),
        basePrice: price ?? 0,
        defaultDurationMin: Number.isFinite(duration) && duration >= 5 && duration <= 480 ? duration : 30,
        requiresTooth: truthyCell(row.requiresTooth),
      };

      const current = byCode.get(parsedRow.code.toUpperCase());

      if (!current) {
        preview.push({ line: row.line, ...parsedRow, action: "crear" });
        toInsert.push({
          clinicId: user.clinicId,
          code: parsedRow.code,
          name: parsedRow.name,
          category: parsedRow.category,
          basePrice: amount(parsedRow.basePrice),
          defaultDurationMin: parsedRow.defaultDurationMin,
          requiresTooth: parsedRow.requiresTooth,
        });
        continue;
      }

      if (!values.updateExisting) {
        preview.push({ line: row.line, ...parsedRow, action: "sin cambios" });
        continue;
      }

      const changed =
        current.name !== parsedRow.name ||
        current.category !== parsedRow.category ||
        money(current.basePrice) !== parsedRow.basePrice ||
        current.defaultDurationMin !== parsedRow.defaultDurationMin ||
        current.requiresTooth !== parsedRow.requiresTooth;

      preview.push({ line: row.line, ...parsedRow, action: changed ? "actualizar" : "sin cambios" });
      if (changed) {
        toUpdate.push({
          id: current.id,
          values: {
            name: parsedRow.name,
            category: parsedRow.category,
            basePrice: amount(parsedRow.basePrice),
            defaultDurationMin: parsedRow.defaultDurationMin,
            requiresTooth: parsedRow.requiresTooth,
          },
        });
      }
    }

    if (!values.dryRun) {
      await this.db.transaction(async (tx) => {
        if (toInsert.length > 0) await tx.insert(practices).values(toInsert);
        for (const row of toUpdate) {
          await tx
            .update(practices)
            .set(row.values)
            .where(and(eq(practices.id, row.id), eq(practices.clinicId, user.clinicId)));
        }
      });
    }

    return {
      dryRun: values.dryRun,
      created: toInsert.length,
      updated: toUpdate.length,
      skipped: preview.filter((row) => row.action === "sin cambios").length,
      problems,
      preview: preview.slice(0, 200),
    };
  }

  /* ================================================================ */
  /* Obras sociales y planes                                           */
  /* ================================================================ */

  async listInsurers(clinicId: string, includeInactive = false): Promise<InsurerDetailDto[]> {
    const rows = await this.db.query.insurers.findMany({
      where: and(
        eq(insurers.clinicId, clinicId),
        includeInactive ? undefined : eq(insurers.isActive, true),
      ),
      orderBy: asc(insurers.name),
      with: { plans: { orderBy: asc(insurancePlans.name) } },
    });

    if (rows.length === 0) return [];

    const planIds = rows.flatMap((insurer) => insurer.plans.map((plan) => plan.id));

    const [priced, covered] = await Promise.all([
      planIds.length
        ? this.db
            .select({ planId: planPractices.planId, total: sql<number>`count(*)::int` })
            .from(planPractices)
            .where(inArray(planPractices.planId, planIds))
            .groupBy(planPractices.planId)
        : Promise.resolve([]),
      this.db
        .select({
          insurerId: patientCoverages.insurerId,
          planId: patientCoverages.planId,
          total: sql<number>`count(*)::int`,
        })
        .from(patientCoverages)
        .where(inArray(patientCoverages.insurerId, rows.map((r) => r.id)))
        .groupBy(patientCoverages.insurerId, patientCoverages.planId),
    ]);

    const pricedByPlan = new Map(priced.map((row) => [row.planId, Number(row.total)]));
    const patientsByPlan = new Map<string, number>();
    const patientsByInsurer = new Map<string, number>();
    for (const row of covered) {
      const total = Number(row.total);
      patientsByInsurer.set(row.insurerId, (patientsByInsurer.get(row.insurerId) ?? 0) + total);
      if (row.planId) patientsByPlan.set(row.planId, (patientsByPlan.get(row.planId) ?? 0) + total);
    }

    return rows.map((insurer) => ({
      id: insurer.id,
      name: insurer.name,
      code: insurer.code,
      phone: insurer.phone,
      email: insurer.email,
      notes: insurer.notes,
      isActive: insurer.isActive,
      patientsCount: patientsByInsurer.get(insurer.id) ?? 0,
      plans: insurer.plans.map((plan) => ({
        id: plan.id,
        insurerId: insurer.id,
        name: plan.name,
        code: plan.code,
        isActive: plan.isActive,
        pricedCount: pricedByPlan.get(plan.id) ?? 0,
        patientsCount: patientsByPlan.get(plan.id) ?? 0,
      })),
    }));
  }

  private async findInsurer(clinicId: string, id: string) {
    const insurer = await this.db.query.insurers.findFirst({
      where: and(eq(insurers.id, id), eq(insurers.clinicId, clinicId)),
    });
    if (!insurer) throw new NotFoundException("La obra social no existe");
    return insurer;
  }

  async createInsurer(user: RequestUser, values: InsurerValues): Promise<InsurerDetailDto> {
    const [row] = await this.db
      .insert(insurers)
      .values({
        clinicId: user.clinicId,
        name: values.name,
        code: values.code || null,
        phone: values.phone || null,
        email: values.email || null,
        notes: values.notes || null,
        isActive: values.isActive,
      })
      .returning({ id: insurers.id });

    return this.getInsurer(user.clinicId, row.id);
  }

  async getInsurer(clinicId: string, id: string): Promise<InsurerDetailDto> {
    const found = (await this.listInsurers(clinicId, true)).find((i) => i.id === id);
    if (!found) throw new NotFoundException("La obra social no existe");
    return found;
  }

  async updateInsurer(
    user: RequestUser,
    id: string,
    values: InsurerUpdateValues,
  ): Promise<InsurerDetailDto> {
    await this.findInsurer(user.clinicId, id);

    await this.db
      .update(insurers)
      .set({
        ...values,
        ...(values.code !== undefined ? { code: values.code || null } : {}),
        ...(values.phone !== undefined ? { phone: values.phone || null } : {}),
        ...(values.email !== undefined ? { email: values.email || null } : {}),
        ...(values.notes !== undefined ? { notes: values.notes || null } : {}),
      })
      .where(and(eq(insurers.id, id), eq(insurers.clinicId, user.clinicId)));

    return this.getInsurer(user.clinicId, id);
  }

  /** Una obra social con pacientes asociados se desactiva, no se borra. */
  async removeInsurer(user: RequestUser, id: string): Promise<void> {
    const insurer = await this.getInsurer(user.clinicId, id);
    if (insurer.patientsCount > 0) {
      throw new ConflictException(
        "Hay pacientes con esta cobertura cargada. Desactivala en vez de borrarla.",
      );
    }
    await this.db
      .delete(insurers)
      .where(and(eq(insurers.id, id), eq(insurers.clinicId, user.clinicId)));
  }

  async createPlan(
    user: RequestUser,
    insurerId: string,
    values: InsurancePlanValues,
  ): Promise<InsurancePlanDetailDto> {
    await this.findInsurer(user.clinicId, insurerId);

    const [row] = await this.db
      .insert(insurancePlans)
      .values({ insurerId, name: values.name, code: values.code || null, isActive: values.isActive })
      .returning({ id: insurancePlans.id });

    return this.getPlan(user.clinicId, row.id);
  }

  /** Trae el plan verificando que pertenezca a una obra social de la clinica. */
  private async findPlan(clinicId: string, planId: string) {
    const [row] = await this.db
      .select({
        id: insurancePlans.id,
        insurerId: insurancePlans.insurerId,
        name: insurancePlans.name,
        code: insurancePlans.code,
        isActive: insurancePlans.isActive,
        insurerName: insurers.name,
      })
      .from(insurancePlans)
      .innerJoin(insurers, eq(insurers.id, insurancePlans.insurerId))
      .where(and(eq(insurancePlans.id, planId), eq(insurers.clinicId, clinicId)))
      .limit(1);

    if (!row) throw new NotFoundException("El plan no existe");
    return row;
  }

  async getPlan(clinicId: string, planId: string): Promise<InsurancePlanDetailDto> {
    const plan = await this.findPlan(clinicId, planId);
    const insurer = await this.getInsurer(clinicId, plan.insurerId);
    const found = insurer.plans.find((p) => p.id === planId);
    if (!found) throw new NotFoundException("El plan no existe");
    return found;
  }

  async updatePlan(
    user: RequestUser,
    planId: string,
    values: InsurancePlanUpdateValues,
  ): Promise<InsurancePlanDetailDto> {
    await this.findPlan(user.clinicId, planId);

    await this.db
      .update(insurancePlans)
      .set({ ...values, ...(values.code !== undefined ? { code: values.code || null } : {}) })
      .where(eq(insurancePlans.id, planId));

    return this.getPlan(user.clinicId, planId);
  }

  async removePlan(user: RequestUser, planId: string): Promise<void> {
    const plan = await this.getPlan(user.clinicId, planId);
    if (plan.patientsCount > 0) {
      throw new ConflictException(
        "Hay pacientes con este plan cargado. Desactivalo en vez de borrarlo.",
      );
    }
    await this.db.delete(insurancePlans).where(eq(insurancePlans.id, planId));
  }

  /* ================================================================ */
  /* Arancel pactado por plan                                          */
  /* ================================================================ */

  /**
   * El arancel completo del plan: todas las practicas activas del consultorio,
   * con lo pactado al lado cuando existe. Asi se ve de una que falta cargar.
   */
  async planPrices(clinicId: string, planId: string): Promise<PlanPricesDto> {
    const plan = await this.findPlan(clinicId, planId);

    const rows = await this.db
      .select({
        practiceId: practices.id,
        code: practices.code,
        name: practices.name,
        category: practices.category,
        basePrice: practices.basePrice,
        coveredAmount: planPractices.coveredAmount,
        patientAmount: planPractices.patientAmount,
        requiresAuthorization: planPractices.requiresAuthorization,
      })
      .from(practices)
      .leftJoin(
        planPractices,
        and(eq(planPractices.practiceId, practices.id), eq(planPractices.planId, planId)),
      )
      .where(and(eq(practices.clinicId, clinicId), eq(practices.isActive, true)))
      .orderBy(asc(practices.category), asc(practices.code));

    return {
      planId,
      planName: plan.name,
      insurerId: plan.insurerId,
      insurerName: plan.insurerName,
      rows: rows.map((row) => ({
        practiceId: row.practiceId,
        code: row.code,
        name: row.name,
        category: row.category,
        basePrice: money(row.basePrice),
        coveredAmount: row.coveredAmount === null ? null : money(row.coveredAmount),
        patientAmount: row.patientAmount === null ? null : money(row.patientAmount),
        requiresAuthorization: row.requiresAuthorization ?? false,
      })),
    };
  }

  async setPlanPrice(user: RequestUser, planId: string, values: PlanPriceValues): Promise<PlanPricesDto> {
    await this.findPlan(user.clinicId, planId);

    const practice = await this.db.query.practices.findFirst({
      where: and(eq(practices.id, values.practiceId), eq(practices.clinicId, user.clinicId)),
      columns: { id: true },
    });
    if (!practice) throw new NotFoundException("La practica no existe");

    await this.db
      .insert(planPractices)
      .values({
        planId,
        practiceId: values.practiceId,
        coveredAmount: amount(values.coveredAmount),
        patientAmount: amount(values.patientAmount),
        requiresAuthorization: values.requiresAuthorization,
      })
      .onConflictDoUpdate({
        target: [planPractices.planId, planPractices.practiceId],
        set: {
          coveredAmount: amount(values.coveredAmount),
          patientAmount: amount(values.patientAmount),
          requiresAuthorization: values.requiresAuthorization,
        },
      });

    return this.planPrices(user.clinicId, planId);
  }

  async removePlanPrice(user: RequestUser, planId: string, practiceId: string): Promise<void> {
    await this.findPlan(user.clinicId, planId);
    await this.db
      .delete(planPractices)
      .where(and(eq(planPractices.planId, planId), eq(planPractices.practiceId, practiceId)));
  }

  /**
   * Carga masiva a partir del arancel propio: "esta obra social reconoce el
   * 70%". Lo que falta se puede cobrar como coseguro o bonificar.
   */
  async bulkPlanPrices(
    user: RequestUser,
    planId: string,
    values: PlanPriceBulkValues,
  ): Promise<PlanPricesDto> {
    await this.findPlan(user.clinicId, planId);

    const current = await this.planPrices(user.clinicId, planId);
    const target = current.rows.filter(
      (row) =>
        (!values.category || row.category === values.category) &&
        (!values.onlyMissing || row.coveredAmount === null),
    );

    if (target.length > 0) {
      const rows = target.map((row) => {
        const covered = Math.round(row.basePrice * values.coveredPct) / 100;
        const patient = values.chargeRemainderToPatient
          ? Math.round((row.basePrice - covered) * 100) / 100
          : 0;
        return {
          planId,
          practiceId: row.practiceId,
          coveredAmount: amount(covered),
          patientAmount: amount(Math.max(0, patient)),
          requiresAuthorization: values.requiresAuthorization,
        };
      });

      await this.db
        .insert(planPractices)
        .values(rows)
        .onConflictDoUpdate({
          target: [planPractices.planId, planPractices.practiceId],
          set: {
            coveredAmount: sql`excluded.covered_amount`,
            patientAmount: sql`excluded.patient_amount`,
            requiresAuthorization: sql`excluded.requires_authorization`,
          },
        });
    }

    return this.planPrices(user.clinicId, planId);
  }
}
