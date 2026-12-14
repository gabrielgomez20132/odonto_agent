import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type {
  AccountMovementDto,
  AccountSummaryDto,
  PaymentDto,
  PaymentValues,
  PlanItemDto,
  PlanItemUpdateValues,
  PlanItemValues,
  PlanUpdateValues,
  PlanValues,
  PriceSuggestionDto,
  TreatmentPlanDto,
  TreatmentPlanSummaryDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  auditLog,
  insurancePlans,
  patientCoverages,
  patients,
  payments,
  planPractices,
  practices,
  professionals,
  toothFindings,
  treatmentItems,
  treatmentPlans,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { findingForPractice } from "./practice-findings";

/** Los numeric de Postgres llegan como string: hay que convertirlos una sola vez. */
function money(value: string | number | null | undefined): number {
  return Math.round(Number(value ?? 0) * 100) / 100;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class TreatmentsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ---------------------------------------------------------------- */
  /* Planes                                                            */
  /* ---------------------------------------------------------------- */

  async listPlans(clinicId: string, patientId: string): Promise<TreatmentPlanSummaryDto[]> {
    await this.assertPatient(clinicId, patientId);

    const rows = await this.db.query.treatmentPlans.findMany({
      where: and(eq(treatmentPlans.patientId, patientId), eq(treatmentPlans.clinicId, clinicId)),
      orderBy: desc(treatmentPlans.createdAt),
      with: { professional: true, items: true },
    });

    const insurance = await this.insuranceNames(rows.map((r) => r.planId));

    return rows.map(({ items, ...plan }) => ({
      ...this.planHeader(plan, items, insurance),
    }));
  }

  async getPlan(clinicId: string, planId: string): Promise<TreatmentPlanDto> {
    const plan = await this.db.query.treatmentPlans.findFirst({
      where: and(eq(treatmentPlans.id, planId), eq(treatmentPlans.clinicId, clinicId)),
      with: {
        professional: true,
        items: { with: { practice: true, professional: true } },
      },
    });

    if (!plan) throw new NotFoundException("No encontramos ese plan.");

    const insurance = await this.insuranceNames([plan.planId]);
    const { items, ...header } = plan;

    return {
      ...this.planHeader(header, items, insurance),
      items: items
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .map((item) => this.itemDto(item)),
    };
  }

  async createPlan(user: RequestUser, patientId: string, values: PlanValues): Promise<{ id: string }> {
    await this.assertPatient(user.clinicId, patientId);

    const [created] = await this.db
      .insert(treatmentPlans)
      .values({
        clinicId: user.clinicId,
        patientId,
        name: values.name,
        professionalId: values.professionalId ?? user.professionalId ?? null,
        planId: values.insurancePlanId ?? null,
        notes: values.notes ?? null,
        createdBy: user.id,
      })
      .returning({ id: treatmentPlans.id });

    await this.audit(user, "crear", "treatment_plans", created!.id);
    return { id: created!.id };
  }

  async updatePlan(user: RequestUser, planId: string, values: PlanUpdateValues): Promise<{ id: string }> {
    const current = await this.db.query.treatmentPlans.findFirst({
      where: and(eq(treatmentPlans.id, planId), eq(treatmentPlans.clinicId, user.clinicId)),
    });
    if (!current) throw new NotFoundException("No encontramos ese plan.");

    const status = values.status ?? current.status;

    const [updated] = await this.db
      .update(treatmentPlans)
      .set({
        name: values.name ?? current.name,
        professionalId:
          values.professionalId !== undefined ? (values.professionalId ?? null) : current.professionalId,
        planId: values.insurancePlanId !== undefined ? (values.insurancePlanId ?? null) : current.planId,
        notes: values.notes !== undefined ? (values.notes ?? null) : current.notes,
        status,
        // Las fechas de presentado y aceptado se sellan la primera vez que el
        // plan llega a ese estado y no se vuelven a tocar.
        presentedAt:
          status !== "borrador" && !current.presentedAt ? new Date() : current.presentedAt,
        acceptedAt:
          ["aceptado", "en_proceso", "completado"].includes(status) && !current.acceptedAt
            ? new Date()
            : current.acceptedAt,
        updatedAt: new Date(),
      })
      .where(eq(treatmentPlans.id, planId))
      .returning({ id: treatmentPlans.id });

    await this.audit(user, "actualizar", "treatment_plans", planId);
    return { id: updated!.id };
  }

  async removePlan(user: RequestUser, planId: string): Promise<void> {
    const plan = await this.db.query.treatmentPlans.findFirst({
      where: and(eq(treatmentPlans.id, planId), eq(treatmentPlans.clinicId, user.clinicId)),
      with: { items: { columns: { id: true, status: true } } },
    });
    if (!plan) throw new NotFoundException("No encontramos ese plan.");

    // Un plan con practicas ya realizadas es parte de la historia clinica y de
    // la cuenta corriente: se cancela, no se borra.
    if (plan.items.some((item) => item.status === "realizado")) {
      throw new BadRequestException(
        "El plan tiene practicas realizadas. Cancelalo en vez de borrarlo para no perder el registro.",
      );
    }

    await this.clearFindingsFor(plan.items.map((item) => item.id));
    await this.db.delete(treatmentPlans).where(eq(treatmentPlans.id, planId));
    await this.audit(user, "eliminar", "treatment_plans", planId);
  }

  /* ---------------------------------------------------------------- */
  /* Lineas                                                            */
  /* ---------------------------------------------------------------- */

  async addItem(user: RequestUser, planId: string, values: PlanItemValues): Promise<{ id: string }> {
    const plan = await this.db.query.treatmentPlans.findFirst({
      where: and(eq(treatmentPlans.id, planId), eq(treatmentPlans.clinicId, user.clinicId)),
    });
    if (!plan) throw new NotFoundException("No encontramos ese plan.");

    const practice = await this.db.query.practices.findFirst({
      where: and(eq(practices.id, values.practiceId), eq(practices.clinicId, user.clinicId)),
    });
    if (!practice) throw new NotFoundException("No encontramos esa practica.");

    if (practice.requiresTooth && !values.toothNumber) {
      throw new BadRequestException(`"${practice.name}" se carga sobre una pieza: indica cual.`);
    }

    const [created] = await this.db
      .insert(treatmentItems)
      .values({
        clinicId: user.clinicId,
        planId,
        patientId: plan.patientId,
        practiceId: values.practiceId,
        professionalId: values.professionalId ?? plan.professionalId ?? user.professionalId ?? null,
        toothNumber: values.toothNumber ?? null,
        surfaces: values.surfaces?.length ? values.surfaces : null,
        quantity: values.quantity,
        unitPrice: String(values.unitPrice),
        coveredAmount: String(values.coveredAmount),
        patientAmount: String(values.patientAmount),
        notes: values.notes ?? null,
      })
      .returning({ id: treatmentItems.id });

    await this.syncFinding(user, created!.id, plan.patientId, practice, values.toothNumber ?? null, values.surfaces, "planificado");
    await this.recalcPlan(planId);
    await this.audit(user, "crear", "treatment_items", created!.id);

    return { id: created!.id };
  }

  async updateItem(user: RequestUser, itemId: string, values: PlanItemUpdateValues): Promise<{ id: string }> {
    const current = await this.db.query.treatmentItems.findFirst({
      where: and(eq(treatmentItems.id, itemId), eq(treatmentItems.clinicId, user.clinicId)),
      with: { practice: true },
    });
    if (!current) throw new NotFoundException("No encontramos esa practica.");

    const status = values.status ?? current.status;
    const becomesDone = status === "realizado" && current.status !== "realizado";

    const performedAt = becomesDone
      ? values.performedOn
        ? new Date(`${values.performedOn}T12:00:00`)
        : new Date()
      : status === "realizado"
        ? current.performedAt
        : null;

    const [updated] = await this.db
      .update(treatmentItems)
      .set({
        practiceId: values.practiceId ?? current.practiceId,
        professionalId:
          values.professionalId !== undefined ? (values.professionalId ?? null) : current.professionalId,
        toothNumber: values.toothNumber !== undefined ? (values.toothNumber ?? null) : current.toothNumber,
        surfaces:
          values.surfaces !== undefined ? (values.surfaces.length ? values.surfaces : null) : current.surfaces,
        quantity: values.quantity ?? current.quantity,
        unitPrice: values.unitPrice !== undefined ? String(values.unitPrice) : current.unitPrice,
        coveredAmount:
          values.coveredAmount !== undefined ? String(values.coveredAmount) : current.coveredAmount,
        patientAmount:
          values.patientAmount !== undefined ? String(values.patientAmount) : current.patientAmount,
        authorizationCode:
          values.authorizationCode !== undefined ? values.authorizationCode : current.authorizationCode,
        appointmentId:
          values.appointmentId !== undefined ? (values.appointmentId ?? null) : current.appointmentId,
        notes: values.notes !== undefined ? (values.notes ?? null) : current.notes,
        status,
        performedAt,
        updatedAt: new Date(),
      })
      .where(eq(treatmentItems.id, itemId))
      .returning({ id: treatmentItems.id, planId: treatmentItems.planId });

    // El odontograma sigue el estado de la practica: planificada en rojo,
    // realizada en azul.
    await this.db
      .update(toothFindings)
      .set({
        state: status === "realizado" ? "realizado" : status === "cancelado" ? "anulado" : "planificado",
        performedAt: status === "realizado" ? (performedAt ?? new Date()) : null,
        updatedAt: new Date(),
      })
      .where(eq(toothFindings.treatmentItemId, itemId));

    if (updated?.planId) await this.recalcPlan(updated.planId);
    await this.audit(user, "actualizar", "treatment_items", itemId);

    return { id: itemId };
  }

  async removeItem(user: RequestUser, itemId: string): Promise<void> {
    const current = await this.db.query.treatmentItems.findFirst({
      where: and(eq(treatmentItems.id, itemId), eq(treatmentItems.clinicId, user.clinicId)),
    });
    if (!current) throw new NotFoundException("No encontramos esa practica.");

    if (current.status === "realizado") {
      throw new BadRequestException(
        "La practica ya esta realizada y forma parte de la cuenta del paciente. Marcala como cancelada en vez de borrarla.",
      );
    }

    await this.clearFindingsFor([itemId]);
    await this.db.delete(treatmentItems).where(eq(treatmentItems.id, itemId));

    if (current.planId) await this.recalcPlan(current.planId);
    await this.audit(user, "eliminar", "treatment_items", itemId);
  }

  /**
   * Precio sugerido: si el paciente tiene cobertura y hay precio pactado para
   * esa practica, se usa ese; si no, el del nomenclador y todo a cargo del
   * paciente.
   */
  async suggestPrice(
    clinicId: string,
    patientId: string,
    practiceId: string,
    insurancePlanId?: string,
  ): Promise<PriceSuggestionDto> {
    const practice = await this.db.query.practices.findFirst({
      where: and(eq(practices.id, practiceId), eq(practices.clinicId, clinicId)),
    });
    if (!practice) throw new NotFoundException("No encontramos esa practica.");

    const basePrice = money(practice.basePrice);

    const planId =
      insurancePlanId ??
      (
        await this.db.query.patientCoverages.findFirst({
          where: eq(patientCoverages.patientId, patientId),
          orderBy: desc(patientCoverages.isPrimary),
          columns: { planId: true },
        })
      )?.planId ??
      undefined;

    if (planId) {
      const agreed = await this.db.query.planPractices.findFirst({
        where: and(eq(planPractices.planId, planId), eq(planPractices.practiceId, practiceId)),
      });

      if (agreed) {
        const covered = money(agreed.coveredAmount);
        const patient = money(agreed.patientAmount);
        return {
          practiceId,
          unitPrice: covered + patient || basePrice,
          coveredAmount: covered,
          patientAmount: patient,
          requiresAuthorization: agreed.requiresAuthorization,
          source: "plan",
        };
      }
    }

    return {
      practiceId,
      unitPrice: basePrice,
      coveredAmount: 0,
      patientAmount: basePrice,
      requiresAuthorization: false,
      source: "lista",
    };
  }

  /* ---------------------------------------------------------------- */
  /* Cuenta corriente                                                  */
  /* ---------------------------------------------------------------- */

  async account(clinicId: string, patientId: string): Promise<AccountSummaryDto> {
    await this.assertPatient(clinicId, patientId);

    // Las sumas se hacen en SQL con numeric: sumar dinero en punto flotante
    // arrastra centavos de error.
    const [[charges], [collected]] = await Promise.all([
      this.db
        .select({
          charged: sql<string>`coalesce(sum(${treatmentItems.patientAmount}) filter (where ${treatmentItems.status} = 'realizado'), 0)`,
          budgeted: sql<string>`coalesce(sum(${treatmentItems.patientAmount}) filter (where ${treatmentItems.status} in ('pendiente','autorizado')), 0)`,
        })
        .from(treatmentItems)
        .where(and(eq(treatmentItems.clinicId, clinicId), eq(treatmentItems.patientId, patientId))),
      this.db
        .select({
          paid: sql<string>`coalesce(sum(case when ${payments.isRefund} then -${payments.amount} else ${payments.amount} end), 0)`,
        })
        .from(payments)
        .where(and(eq(payments.clinicId, clinicId), eq(payments.patientId, patientId))),
    ]);

    const charged = money(charges?.charged);
    const paid = money(collected?.paid);

    const rows = await this.db.execute(sql`
      (
        select
          'cargo'::text as kind,
          ti.id::text as id,
          coalesce(ti.performed_at, ti.updated_at) as date,
          (pr.name || case when ti.tooth_number is null then '' else ' — pieza ' || ti.tooth_number end) as detail,
          ti.patient_amount::float as amount,
          null::text as method,
          ti.tooth_number as tooth_number
        from treatment_items ti
        join practices pr on pr.id = ti.practice_id
        where ti.clinic_id = ${clinicId}
          and ti.patient_id = ${patientId}
          and ti.status = 'realizado'
      )
      union all
      (
        select
          'pago'::text as kind,
          p.id::text as id,
          p.paid_on::timestamptz as date,
          (case when p.is_refund then 'Devolucion' else 'Pago' end ||
            coalesce(' — ' || nullif(p.reference, ''), '')) as detail,
          (case when p.is_refund then p.amount else -p.amount end)::float as amount,
          p.method::text as method,
          null::smallint as tooth_number
        from payments p
        where p.clinic_id = ${clinicId} and p.patient_id = ${patientId}
      )
      order by date desc
      limit 200
    `);

    const movements = (rows.rows ?? []).map((row) => {
      const movement = row as unknown as AccountMovementDto & { date: Date | string };
      return { ...movement, date: new Date(movement.date).toISOString(), amount: money(movement.amount) };
    });

    return {
      charged,
      paid,
      balance: Math.round((charged - paid) * 100) / 100,
      budgeted: money(charges?.budgeted),
      movements,
    };
  }

  async listPayments(clinicId: string, patientId: string): Promise<PaymentDto[]> {
    await this.assertPatient(clinicId, patientId);

    const rows = await this.db.query.payments.findMany({
      where: and(eq(payments.clinicId, clinicId), eq(payments.patientId, patientId)),
      orderBy: desc(payments.paidOn),
    });

    return rows.map((p) => ({
      id: p.id,
      amount: money(p.amount),
      method: p.method,
      paidOn: p.paidOn,
      reference: p.reference,
      notes: p.notes,
      isRefund: p.isRefund,
      locationId: p.locationId,
      planItemId: p.planItemId,
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async addPayment(user: RequestUser, patientId: string, values: PaymentValues): Promise<{ id: string }> {
    await this.assertPatient(user.clinicId, patientId);

    const [created] = await this.db
      .insert(payments)
      .values({
        clinicId: user.clinicId,
        patientId,
        locationId: values.locationId ?? null,
        planItemId: values.planItemId ?? null,
        amount: String(values.amount),
        method: values.method,
        paidOn: values.paidOn ?? today(),
        reference: values.reference ?? null,
        notes: values.notes ?? null,
        isRefund: values.isRefund,
        createdBy: user.id,
      })
      .returning({ id: payments.id });

    await this.audit(user, "crear", "payments", created!.id);
    return { id: created!.id };
  }

  async removePayment(user: RequestUser, paymentId: string): Promise<void> {
    const [deleted] = await this.db
      .delete(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.clinicId, user.clinicId)))
      .returning({ id: payments.id });

    if (!deleted) throw new NotFoundException("No encontramos ese cobro.");
    await this.audit(user, "eliminar", "payments", paymentId);
  }

  /* ---------------------------------------------------------------- */

  private planHeader(
    plan: typeof treatmentPlans.$inferSelect & { professional?: { firstName: string; lastName: string } | null },
    items: (typeof treatmentItems.$inferSelect)[],
    insurance: Map<string, string>,
  ): TreatmentPlanSummaryDto {
    const active = items.filter((item) => item.status !== "cancelado");
    const done = active.filter((item) => item.status === "realizado");

    const sum = (list: typeof items, pick: (item: (typeof items)[number]) => string) =>
      money(list.reduce((acc, item) => acc + Number(pick(item)), 0));

    return {
      id: plan.id,
      name: plan.name,
      status: plan.status,
      notes: plan.notes,
      professionalId: plan.professionalId,
      professionalName: plan.professional
        ? `${plan.professional.lastName}, ${plan.professional.firstName}`
        : null,
      insurancePlanId: plan.planId,
      insurancePlanName: plan.planId ? (insurance.get(plan.planId) ?? null) : null,
      totalAmount: money(
        active.reduce((acc, item) => acc + Number(item.unitPrice) * item.quantity, 0),
      ),
      coveredAmount: sum(active, (item) => item.coveredAmount),
      patientAmount: sum(active, (item) => item.patientAmount),
      doneAmount: sum(done, (item) => item.patientAmount),
      itemsCount: active.length,
      doneCount: done.length,
      presentedAt: plan.presentedAt?.toISOString() ?? null,
      acceptedAt: plan.acceptedAt?.toISOString() ?? null,
      createdAt: plan.createdAt.toISOString(),
    };
  }

  private itemDto(
    item: typeof treatmentItems.$inferSelect & {
      practice?: { name: string; code: string } | null;
      professional?: { firstName: string; lastName: string } | null;
    },
  ): PlanItemDto {
    return {
      id: item.id,
      planId: item.planId,
      practiceId: item.practiceId,
      practiceName: item.practice?.name ?? "Practica",
      practiceCode: item.practice?.code ?? "",
      toothNumber: item.toothNumber,
      surfaces: item.surfaces,
      status: item.status,
      quantity: item.quantity,
      unitPrice: money(item.unitPrice),
      coveredAmount: money(item.coveredAmount),
      patientAmount: money(item.patientAmount),
      authorizationCode: item.authorizationCode,
      notes: item.notes,
      professionalId: item.professionalId,
      professionalName: item.professional
        ? `${item.professional.lastName}, ${item.professional.firstName}`
        : null,
      performedAt: item.performedAt?.toISOString() ?? null,
      createdAt: item.createdAt.toISOString(),
    };
  }

  /** Guarda los totales en la cabecera para no recalcularlos en cada listado. */
  private async recalcPlan(planId: string): Promise<void> {
    await this.db.execute(sql`
      update treatment_plans p
      set
        total_amount = coalesce(t.total, 0),
        covered_amount = coalesce(t.covered, 0),
        patient_amount = coalesce(t.patient, 0),
        updated_at = now()
      from (
        select
          sum(unit_price * quantity) as total,
          sum(covered_amount) as covered,
          sum(patient_amount) as patient
        from treatment_items
        where plan_id = ${planId} and status <> 'cancelado'
      ) t
      where p.id = ${planId}
    `);
  }

  private async syncFinding(
    user: RequestUser,
    itemId: string,
    patientId: string,
    practice: typeof practices.$inferSelect,
    toothNumber: number | null,
    surfaces: string[] | undefined,
    state: "planificado" | "realizado",
  ): Promise<void> {
    if (!toothNumber) return;

    const finding = findingForPractice(practice.name, practice.category);
    if (!finding) return;

    await this.db.insert(toothFindings).values({
      clinicId: user.clinicId,
      patientId,
      toothNumber,
      finding,
      state,
      surfaces: surfaces?.length ? (surfaces as never) : null,
      practiceId: practice.id,
      professionalId: user.professionalId ?? null,
      treatmentItemId: itemId,
      findingDate: today(),
      createdBy: user.id,
    });
  }

  /** Al borrar una linea se va tambien la marca que dejo en el odontograma. */
  private async clearFindingsFor(itemIds: string[]): Promise<void> {
    if (itemIds.length === 0) return;
    await this.db.delete(toothFindings).where(inArray(toothFindings.treatmentItemId, itemIds));
  }

  private async insuranceNames(planIds: (string | null)[]): Promise<Map<string, string>> {
    const ids = planIds.filter((id): id is string => Boolean(id));
    if (ids.length === 0) return new Map();

    const rows = await this.db.query.insurancePlans.findMany({
      where: inArray(insurancePlans.id, ids),
      with: { insurer: true },
    });

    return new Map(rows.map((row) => [row.id, `${row.insurer.name} ${row.name}`]));
  }

  private async assertPatient(clinicId: string, patientId: string): Promise<void> {
    const found = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)),
      columns: { id: true },
    });
    if (!found) throw new NotFoundException("No encontramos ese paciente.");
  }

  private async audit(
    user: RequestUser,
    action: "crear" | "actualizar" | "eliminar",
    entity: string,
    entityId: string,
  ): Promise<void> {
    await this.db.insert(auditLog).values({
      clinicId: user.clinicId,
      userId: user.id,
      action,
      entity,
      entityId,
    });
  }
}
