import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type {
  FindingUpdateValues,
  FindingValues,
  OdontogramDto,
  PerioExamDto,
  PerioExamSummaryDto,
  PerioExamValues,
  ToothFindingDto,
  ToothStateDto,
  ToothStateValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  auditLog,
  patients,
  periodontalExams,
  periodontalMeasurements,
  practices,
  professionals,
  toothFindings,
  toothStates,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/** Seis sitios por pieza; los arreglos siempre viajan con ese largo. */
const SITES = 6;

function sixOf<T>(value: T[] | null | undefined, fallback: T): T[] {
  const list = value ?? [];
  return Array.from({ length: SITES }, (_, i) => list[i] ?? fallback);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

@Injectable()
export class OdontogramService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /**
   * Estado completo del odontograma: el estado de cada pieza mas todos los
   * hallazgos vigentes. El dibujo se arma en el cliente a partir de esto.
   */
  async get(clinicId: string, patientId: string): Promise<OdontogramDto> {
    await this.assertPatient(clinicId, patientId);

    const [states, findings] = await Promise.all([
      this.db.query.toothStates.findMany({
        where: eq(toothStates.patientId, patientId),
        orderBy: asc(toothStates.toothNumber),
      }),
      this.findings(clinicId, patientId),
    ]);

    return {
      patientId,
      teeth: states.map(
        (s): ToothStateDto => ({
          toothNumber: s.toothNumber,
          dentition: s.dentition,
          status: s.status,
          mobility: s.mobility,
          notes: s.notes,
          updatedAt: s.updatedAt?.toISOString() ?? null,
        }),
      ),
      findings,
    };
  }

  /** Registro cronologico de todo lo cargado sobre las piezas. */
  async findings(clinicId: string, patientId: string): Promise<ToothFindingDto[]> {
    const rows = await this.db
      .select({
        id: toothFindings.id,
        toothNumber: toothFindings.toothNumber,
        finding: toothFindings.finding,
        state: toothFindings.state,
        surfaces: toothFindings.surfaces,
        material: toothFindings.material,
        notes: toothFindings.notes,
        findingDate: toothFindings.findingDate,
        performedAt: toothFindings.performedAt,
        practiceId: toothFindings.practiceId,
        practiceName: practices.name,
        professionalId: toothFindings.professionalId,
        professionalName: sql<
          string | null
        >`${professionals.lastName} || ', ' || ${professionals.firstName}`,
        createdAt: toothFindings.createdAt,
      })
      .from(toothFindings)
      .leftJoin(practices, eq(practices.id, toothFindings.practiceId))
      .leftJoin(professionals, eq(professionals.id, toothFindings.professionalId))
      .where(and(eq(toothFindings.patientId, patientId), eq(toothFindings.clinicId, clinicId)))
      .orderBy(desc(toothFindings.findingDate), desc(toothFindings.createdAt));

    return rows.map((row) => ({
      ...row,
      performedAt: row.performedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    })) as ToothFindingDto[];
  }

  /** Estado general de una pieza (ausente, corona, implante, movilidad...). */
  async setToothState(
    user: RequestUser,
    patientId: string,
    toothNumber: number,
    values: ToothStateValues,
  ): Promise<ToothStateDto> {
    await this.assertPatient(user.clinicId, patientId);

    const columns = {
      dentition: values.dentition,
      status: values.status,
      mobility: values.mobility,
      notes: values.notes ?? null,
      updatedBy: user.id,
    };

    const [saved] = await this.db
      .insert(toothStates)
      .values({ patientId, toothNumber, ...columns })
      .onConflictDoUpdate({
        target: [toothStates.patientId, toothStates.toothNumber],
        set: { ...columns, updatedAt: new Date() },
      })
      .returning();

    await this.audit(user, "actualizar", saved!.id);

    return {
      toothNumber: saved!.toothNumber,
      dentition: saved!.dentition,
      status: saved!.status,
      mobility: saved!.mobility,
      notes: saved!.notes,
      updatedAt: saved!.updatedAt?.toISOString() ?? null,
    };
  }

  async addFinding(user: RequestUser, patientId: string, values: FindingValues): Promise<{ id: string }> {
    await this.assertPatient(user.clinicId, patientId);

    const [created] = await this.db
      .insert(toothFindings)
      .values({
        clinicId: user.clinicId,
        patientId,
        toothNumber: values.toothNumber,
        finding: values.finding,
        state: values.state,
        surfaces: values.surfaces?.length ? values.surfaces : null,
        material: values.material ?? null,
        practiceId: values.practiceId ?? null,
        professionalId: values.professionalId ?? user.professionalId ?? null,
        appointmentId: values.appointmentId ?? null,
        notes: values.notes ?? null,
        findingDate: values.findingDate ?? today(),
        // Si nace como realizado, la fecha de ejecucion es la misma.
        performedAt: values.state === "realizado" ? new Date() : null,
        createdBy: user.id,
      })
      .returning({ id: toothFindings.id });

    await this.audit(user, "crear", created!.id);
    return { id: created!.id };
  }

  /**
   * Cambia un hallazgo. El caso mas comun es pasarlo a "realizado", que es lo
   * que hace que el odontograma pase de rojo a azul.
   */
  async updateFinding(user: RequestUser, id: string, values: FindingUpdateValues): Promise<{ id: string }> {
    const current = await this.db.query.toothFindings.findFirst({
      where: and(eq(toothFindings.id, id), eq(toothFindings.clinicId, user.clinicId)),
    });
    if (!current) throw new NotFoundException("No encontramos ese registro.");

    const nextState = values.state ?? current.state;
    const becomesDone = nextState === "realizado" && current.state !== "realizado";

    const [updated] = await this.db
      .update(toothFindings)
      .set({
        finding: values.finding ?? current.finding,
        state: nextState,
        surfaces: values.surfaces !== undefined ? (values.surfaces.length ? values.surfaces : null) : current.surfaces,
        material: values.material !== undefined ? (values.material ?? null) : current.material,
        practiceId: values.practiceId !== undefined ? (values.practiceId ?? null) : current.practiceId,
        professionalId:
          values.professionalId !== undefined ? (values.professionalId ?? null) : current.professionalId,
        notes: values.notes !== undefined ? (values.notes ?? null) : current.notes,
        findingDate: values.findingDate ?? current.findingDate,
        performedAt: becomesDone ? new Date() : nextState === "realizado" ? current.performedAt : null,
        updatedAt: new Date(),
      })
      .where(eq(toothFindings.id, id))
      .returning({ id: toothFindings.id });

    await this.audit(user, "actualizar", id);
    return { id: updated!.id };
  }

  async removeFinding(user: RequestUser, id: string): Promise<void> {
    const [deleted] = await this.db
      .delete(toothFindings)
      .where(and(eq(toothFindings.id, id), eq(toothFindings.clinicId, user.clinicId)))
      .returning({ id: toothFindings.id });

    if (!deleted) throw new NotFoundException("No encontramos ese registro.");
    await this.audit(user, "eliminar", id);
  }

  /* ---------------------------------------------------------------- */
  /* Periodontograma                                                   */
  /* ---------------------------------------------------------------- */

  async listPerioExams(clinicId: string, patientId: string): Promise<PerioExamSummaryDto[]> {
    await this.assertPatient(clinicId, patientId);

    const exams = await this.db.query.periodontalExams.findMany({
      where: eq(periodontalExams.patientId, patientId),
      orderBy: desc(periodontalExams.examDate),
      with: { professional: true, measurements: true },
    });

    return exams.map((exam) => ({
      id: exam.id,
      examDate: exam.examDate,
      professionalId: exam.professionalId,
      professionalName: exam.professional
        ? `${exam.professional.lastName}, ${exam.professional.firstName}`
        : null,
      diagnosis: exam.diagnosis,
      notes: exam.notes,
      plaqueIndex: exam.plaqueIndex,
      bleedingIndex: exam.bleedingIndex,
      createdAt: exam.createdAt.toISOString(),
      teethCount: exam.measurements.filter((m) => !m.isMissing).length,
      // Bolsas de 4 mm o mas: es el numero que define si hay enfermedad activa.
      deepSites: exam.measurements.reduce(
        (acc, m) => acc + (m.probingDepth ?? []).filter((d) => (d ?? 0) >= 4).length,
        0,
      ),
    }));
  }

  async getPerioExam(clinicId: string, examId: string): Promise<PerioExamDto> {
    const exam = await this.db.query.periodontalExams.findFirst({
      where: eq(periodontalExams.id, examId),
      with: { professional: true, measurements: true, patient: { columns: { clinicId: true } } },
    });

    if (!exam || exam.patient.clinicId !== clinicId) {
      throw new NotFoundException("No encontramos ese periodontograma.");
    }

    return {
      id: exam.id,
      examDate: exam.examDate,
      professionalId: exam.professionalId,
      professionalName: exam.professional
        ? `${exam.professional.lastName}, ${exam.professional.firstName}`
        : null,
      diagnosis: exam.diagnosis,
      notes: exam.notes,
      plaqueIndex: exam.plaqueIndex,
      bleedingIndex: exam.bleedingIndex,
      createdAt: exam.createdAt.toISOString(),
      measurements: exam.measurements
        .sort((a, b) => a.toothNumber - b.toothNumber)
        .map((m) => ({
          toothNumber: m.toothNumber,
          probingDepth: sixOf(m.probingDepth, 0),
          gingivalMargin: sixOf(m.gingivalMargin, 0),
          bleeding: sixOf(m.bleeding, false),
          plaque: sixOf(m.plaque, false),
          suppuration: sixOf(m.suppuration, false),
          mobility: m.mobility,
          furcation: m.furcation,
          isMissing: m.isMissing,
          implant: m.implant,
        })),
    };
  }

  /**
   * Guarda un relevamiento completo. Los indices de placa y sangrado se
   * calculan aca y no se piden al cliente: son porcentaje de sitios positivos
   * sobre sitios medidos, y conviene que salgan siempre de la misma cuenta.
   */
  async savePerioExam(
    user: RequestUser,
    patientId: string,
    values: PerioExamValues,
    examId?: string,
  ): Promise<{ id: string }> {
    await this.assertPatient(user.clinicId, patientId);

    const present = values.measurements.filter((m) => !m.isMissing);
    const totalSites = present.length * SITES;

    const positives = (pick: (m: (typeof present)[number]) => boolean[] | undefined) =>
      present.reduce((acc, m) => acc + (pick(m) ?? []).filter(Boolean).length, 0);

    const plaqueIndex = totalSites > 0 ? Math.round((positives((m) => m.plaque) / totalSites) * 100) : 0;
    const bleedingIndex = totalSites > 0 ? Math.round((positives((m) => m.bleeding) / totalSites) * 100) : 0;

    const header = {
      patientId,
      professionalId: values.professionalId ?? user.professionalId ?? null,
      examDate: values.examDate ?? today(),
      diagnosis: values.diagnosis ?? null,
      notes: values.notes ?? null,
      plaqueIndex,
      bleedingIndex,
      createdBy: user.id,
    };

    const id = await this.db.transaction(async (tx) => {
      let targetId = examId;

      if (targetId) {
        const [updated] = await tx
          .update(periodontalExams)
          .set(header)
          .where(eq(periodontalExams.id, targetId))
          .returning({ id: periodontalExams.id });
        if (!updated) throw new NotFoundException("No encontramos ese periodontograma.");

        // Se reemplazan todas las mediciones: es un relevamiento completo.
        await tx.delete(periodontalMeasurements).where(eq(periodontalMeasurements.examId, targetId));
      } else {
        const [created] = await tx
          .insert(periodontalExams)
          .values(header)
          .returning({ id: periodontalExams.id });
        targetId = created!.id;
      }

      await tx.insert(periodontalMeasurements).values(
        values.measurements.map((m) => ({
          examId: targetId!,
          toothNumber: m.toothNumber,
          probingDepth: m.probingDepth,
          gingivalMargin: m.gingivalMargin ?? null,
          bleeding: m.bleeding ?? null,
          plaque: m.plaque ?? null,
          suppuration: m.suppuration ?? null,
          mobility: m.mobility,
          furcation: m.furcation,
          isMissing: m.isMissing,
          implant: m.implant,
        })),
      );

      return targetId!;
    });

    await this.audit(user, examId ? "actualizar" : "crear", id);
    return { id };
  }

  async removePerioExam(user: RequestUser, examId: string): Promise<void> {
    // getPerioExam valida que sea de la clinica del token.
    await this.getPerioExam(user.clinicId, examId);
    await this.db.delete(periodontalExams).where(eq(periodontalExams.id, examId));
    await this.audit(user, "eliminar", examId);
  }

  /* ---------------------------------------------------------------- */

  private async assertPatient(clinicId: string, patientId: string): Promise<void> {
    const found = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)),
      columns: { id: true },
    });
    if (!found) throw new NotFoundException("No encontramos ese paciente.");
  }

  private async audit(user: RequestUser, action: "crear" | "actualizar" | "eliminar", entityId: string) {
    await this.db.insert(auditLog).values({
      clinicId: user.clinicId,
      userId: user.id,
      action,
      entity: "odontograma",
      entityId,
    });
  }
}
