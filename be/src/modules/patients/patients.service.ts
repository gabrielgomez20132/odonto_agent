import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import type {
  ClinicalNoteDto,
  ClinicalNoteValues,
  MedicalRecordValues,
  Paginated,
  PatientDetailDto,
  PatientFilters,
  PatientListItemDto,
  PatientSearchItemDto,
  PatientUpdateValues,
  PatientValues,
  TimelineEntryDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  auditLog,
  clinicalNotes,
  medicalRecords,
  patients,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";

/**
 * En un select sobre una sola tabla Drizzle no antepone el nombre de la tabla,
 * y dentro de las subconsultas correlacionadas "id" queda ambiguo.
 */
const PATIENT_ID = sql.raw('"patients"."id"');

@Injectable()
export class PatientsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /** Listado paginado con busqueda por nombre, documento, historia o contacto. */
  async list(clinicId: string, filters: PatientFilters): Promise<Paginated<PatientListItemDto>> {
    const { q, page, perPage, orderBy, order, onlyActive } = filters;
    const term = q?.trim();

    const where = and(
      eq(patients.clinicId, clinicId),
      onlyActive ? eq(patients.isActive, true) : undefined,
      term
        ? or(
            ilike(patients.firstName, `%${term}%`),
            ilike(patients.lastName, `%${term}%`),
            ilike(patients.docNumber, `%${term}%`),
            ilike(patients.recordNumber, `%${term}%`),
            ilike(patients.email, `%${term}%`),
            ilike(patients.mobile, `%${term}%`),
          )
        : undefined,
    );

    const orderColumn =
      orderBy === "createdAt"
        ? patients.createdAt
        : orderBy === "recordNumber"
          ? patients.recordNumber
          : patients.lastName;
    const direction = order === "desc" ? desc : asc;

    const [rows, [totals]] = await Promise.all([
      this.db
        .select({
          id: patients.id,
          recordNumber: patients.recordNumber,
          firstName: patients.firstName,
          lastName: patients.lastName,
          docType: patients.docType,
          docNumber: patients.docNumber,
          birthDate: patients.birthDate,
          mobile: patients.mobile,
          phone: patients.phone,
          email: patients.email,
          isActive: patients.isActive,
          createdAt: patients.createdAt,
          coverage: sql<string | null>`(
            select i.name
            from patient_coverages pc
            join insurers i on i.id = pc.insurer_id
            where pc.patient_id = ${PATIENT_ID}
            order by pc.is_primary desc
            limit 1
          )`,
          lastVisit: sql<Date | null>`(
            select max(a.starts_at) from appointments a
            where a.patient_id = ${PATIENT_ID} and a.status = 'completado'
          )`,
          nextVisit: sql<Date | null>`(
            select min(a.starts_at) from appointments a
            where a.patient_id = ${PATIENT_ID}
              and a.starts_at >= now()
              and a.status in ('programado', 'confirmado')
          )`,
          alerts: sql<number>`(
            select count(*)::int from medical_alerts ma
            where ma.patient_id = ${PATIENT_ID} and ma.is_active = true
          )`,
        })
        .from(patients)
        .where(where)
        .orderBy(direction(orderColumn), asc(patients.firstName))
        .limit(perPage)
        .offset((page - 1) * perPage),
      this.db.select({ value: count() }).from(patients).where(where),
    ]);

    const total = totals?.value ?? 0;

    return {
      items: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        lastVisit: row.lastVisit ? new Date(row.lastVisit).toISOString() : null,
        nextVisit: row.nextVisit ? new Date(row.nextVisit).toISOString() : null,
        alerts: Number(row.alerts),
      })) as PatientListItemDto[],
      total,
      page,
      perPage,
      pageCount: Math.max(1, Math.ceil(total / perPage)),
    };
  }

  /** Busqueda rapida para el buscador del encabezado y el selector de turnos. */
  async search(clinicId: string, term: string, limit: number): Promise<PatientSearchItemDto[]> {
    const clean = term.trim();

    return this.db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        docNumber: patients.docNumber,
        recordNumber: patients.recordNumber,
        mobile: patients.mobile,
      })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, clinicId),
          eq(patients.isActive, true),
          or(
            ilike(patients.firstName, `%${clean}%`),
            ilike(patients.lastName, `%${clean}%`),
            ilike(patients.docNumber, `%${clean}%`),
            ilike(patients.recordNumber, `%${clean}%`),
          ),
        ),
      )
      .orderBy(asc(patients.lastName))
      .limit(limit);
  }

  /** Ficha completa: datos, cobertura, antecedentes y alertas activas. */
  async findOne(clinicId: string, id: string): Promise<PatientDetailDto> {
    const patient = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, id), eq(patients.clinicId, clinicId)),
      with: {
        medicalRecord: true,
        alerts: { where: (a, { eq: e }) => e(a.isActive, true) },
        coverages: { with: { insurer: true, plan: true } },
      },
    });

    if (!patient) throw new NotFoundException("No encontramos ese paciente.");

    return {
      id: patient.id,
      recordNumber: patient.recordNumber,
      firstName: patient.firstName,
      lastName: patient.lastName,
      docType: patient.docType,
      docNumber: patient.docNumber,
      birthDate: patient.birthDate,
      gender: patient.gender,
      phone: patient.phone,
      mobile: patient.mobile,
      email: patient.email,
      address: patient.address,
      city: patient.city,
      province: patient.province,
      postalCode: patient.postalCode,
      occupation: patient.occupation,
      referredBy: patient.referredBy,
      emergencyContactName: patient.emergencyContactName,
      emergencyContactPhone: patient.emergencyContactPhone,
      notes: patient.notes,
      remindersOptIn: patient.remindersOptIn,
      isActive: patient.isActive,
      createdAt: patient.createdAt.toISOString(),
      medicalRecord: patient.medicalRecord
        ? {
            bloodType: patient.medicalRecord.bloodType,
            allergies: patient.medicalRecord.allergies,
            currentMedication: patient.medicalRecord.currentMedication,
            surgeries: patient.medicalRecord.surgeries,
            familyHistory: patient.medicalRecord.familyHistory,
            observations: patient.medicalRecord.observations,
            conditions: (patient.medicalRecord.conditions ?? {}) as Record<string, boolean>,
            updatedAt: patient.medicalRecord.updatedAt?.toISOString() ?? null,
          }
        : null,
      alerts: patient.alerts.map((a) => ({
        id: a.id,
        severity: a.severity,
        label: a.label,
        detail: a.detail,
      })),
      coverages: patient.coverages.map((c) => ({
        id: c.id,
        insurerName: c.insurer.name,
        planName: c.plan?.name ?? null,
        memberNumber: c.memberNumber,
        isPrimary: c.isPrimary,
      })),
    };
  }

  async create(user: RequestUser, values: PatientValues): Promise<{ id: string }> {
    const recordNumber = await this.nextRecordNumber(user.clinicId);

    const [created] = await this.db
      .insert(patients)
      .values({
        clinicId: user.clinicId,
        recordNumber,
        ...this.toColumns(values),
        createdBy: user.id,
      })
      .returning({ id: patients.id });

    const id = created!.id;

    // La historia clinica existe desde el primer dia, aunque este vacia.
    await this.db.insert(medicalRecords).values({ patientId: id, updatedBy: user.id });
    await this.audit(user, "crear", id);

    return { id };
  }

  /**
   * Actualiza solo los campos que vinieron en el body. `presentKeys` son las
   * claves crudas del request: sin eso no se puede distinguir "no lo mande"
   * de "lo mande vacio para borrarlo".
   */
  async update(
    user: RequestUser,
    id: string,
    values: PatientUpdateValues,
    presentKeys: string[],
  ): Promise<{ id: string }> {
    const columns = this.toColumns(values as PatientValues);
    const patch = Object.fromEntries(
      Object.entries(columns).filter(([key]) => presentKeys.includes(key)),
    );

    if (Object.keys(patch).length === 0) {
      throw new BadRequestException("No enviaste ningun campo para actualizar.");
    }

    const [updated] = await this.db
      .update(patients)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(patients.id, id), eq(patients.clinicId, user.clinicId)))
      .returning({ id: patients.id });

    if (!updated) throw new NotFoundException("No encontramos ese paciente.");
    await this.audit(user, "actualizar", id);

    return { id: updated.id };
  }

  /** Baja logica: deja de aparecer pero la historia clinica se conserva. */
  async archive(user: RequestUser, id: string): Promise<void> {
    const [updated] = await this.db
      .update(patients)
      .set({ isActive: false, updatedAt: new Date() })
      .where(and(eq(patients.id, id), eq(patients.clinicId, user.clinicId)))
      .returning({ id: patients.id });

    if (!updated) throw new NotFoundException("No encontramos ese paciente.");
    await this.audit(user, "eliminar", id);
  }

  /**
   * Evolucion cronologica: notas, turnos, practicas y estudios en una sola
   * linea de tiempo, que es como el profesional lee la historia.
   */
  async timeline(clinicId: string, patientId: string, limit = 60): Promise<TimelineEntryDto[]> {
    const rows = await this.db.execute(sql`
      (
        select
          'nota'::text as kind,
          cn.id::text as id,
          cn.note_date as at,
          coalesce(cn.title, 'Evolucion') as title,
          cn.content as detail,
          (p.last_name || ', ' || p.first_name) as professional,
          null::float as amount
        from clinical_notes cn
        left join professionals p on p.id = cn.professional_id
        where cn.patient_id = ${patientId} and cn.clinic_id = ${clinicId}
      )
      union all
      (
        select
          'turno'::text as kind,
          a.id::text as id,
          a.starts_at as at,
          coalesce(pr.name, a.reason, 'Turno') as title,
          ('Estado: ' || a.status::text || coalesce(' - ' || l.name, '')) as detail,
          (p.last_name || ', ' || p.first_name) as professional,
          null::float as amount
        from appointments a
        left join practices pr on pr.id = a.practice_id
        left join professionals p on p.id = a.professional_id
        left join locations l on l.id = a.location_id
        where a.patient_id = ${patientId} and a.clinic_id = ${clinicId}
      )
      union all
      (
        select
          'practica'::text as kind,
          tf.id::text as id,
          coalesce(tf.performed_at, tf.finding_date::timestamptz) as at,
          (tf.finding::text || ' - pieza ' || tf.tooth_number) as title,
          coalesce(tf.notes, tf.state::text) as detail,
          (p.last_name || ', ' || p.first_name) as professional,
          null::float as amount
        from tooth_findings tf
        left join professionals p on p.id = tf.professional_id
        where tf.patient_id = ${patientId}
          and tf.clinic_id = ${clinicId}
          and tf.treatment_item_id is null
      )
      union all
      (
        select
          'estudio'::text as kind,
          pf.id::text as id,
          coalesce(pf.taken_at, pf.created_at) as at,
          coalesce(pf.title, pf.kind::text) as title,
          pf.description as detail,
          null as professional,
          null::float as amount
        from patient_files pf
        where pf.patient_id = ${patientId}
          and pf.clinic_id = ${clinicId}
          and pf.kind <> 'consentimiento'
      )
      union all
      (
        select
          'consentimiento'::text as kind,
          co.id::text as id,
          coalesce(co.signed_at, co.created_at) as at,
          co.title as title,
          (case
            when co.status = 'firmado' then 'Firmado por ' || coalesce(co.signer_name, 'el paciente')
            when co.status = 'anulado' then 'Anulado' || coalesce(': ' || co.revoke_reason, '')
            else 'Pendiente de firma'
          end) as detail,
          (p.last_name || ', ' || p.first_name) as professional,
          null::float as amount
        from consents co
        left join professionals p on p.id = co.professional_id
        where co.patient_id = ${patientId} and co.clinic_id = ${clinicId}
      )
      union all
      (
        select
          'cargo'::text as kind,
          ti.id::text as id,
          coalesce(ti.performed_at, ti.updated_at) as at,
          (pr.name || case when ti.tooth_number is null then '' else ' — pieza ' || ti.tooth_number end) as title,
          ('Practica realizada' || case when ti.quantity > 1 then ' x' || ti.quantity else '' end) as detail,
          (p.last_name || ', ' || p.first_name) as professional,
          ti.patient_amount::float as amount
        from treatment_items ti
        join practices pr on pr.id = ti.practice_id
        left join professionals p on p.id = ti.professional_id
        where ti.patient_id = ${patientId}
          and ti.clinic_id = ${clinicId}
          and ti.status = 'realizado'
      )
      union all
      (
        select
          'pago'::text as kind,
          pay.id::text as id,
          (case
            when pay.paid_on = current_date then pay.created_at
            else pay.paid_on::timestamptz
          end) as at,
          (case when pay.is_refund then 'Devolucion' else 'Pago recibido' end) as title,
          (pay.method::text || coalesce(' — ' || nullif(pay.reference, ''), '')
            || coalesce(' — ' || nullif(pay.notes, ''), '')) as detail,
          null as professional,
          (case when pay.is_refund then -pay.amount else pay.amount end)::float as amount
        from payments pay
        where pay.patient_id = ${patientId} and pay.clinic_id = ${clinicId}
      )
      order by at desc
      limit ${limit}
    `);

    return (rows.rows ?? []).map((row) => {
      const entry = row as unknown as TimelineEntryDto & { at: Date | string };
      return {
        ...entry,
        at: new Date(entry.at).toISOString(),
        amount: entry.amount === null || entry.amount === undefined ? null : Number(entry.amount),
      };
    });
  }

  async notes(clinicId: string, patientId: string, limit = 10): Promise<ClinicalNoteDto[]> {
    const rows = await this.db.query.clinicalNotes.findMany({
      where: and(eq(clinicalNotes.patientId, patientId), eq(clinicalNotes.clinicId, clinicId)),
      orderBy: desc(clinicalNotes.noteDate),
      limit,
      with: { professional: true, author: { columns: { name: true } } },
    });

    return rows.map((note) => ({
      id: note.id,
      noteDate: note.noteDate.toISOString(),
      title: note.title,
      content: note.content,
      professionalName: note.professional
        ? `${note.professional.firstName} ${note.professional.lastName}`
        : null,
      authorName: note.author?.name ?? null,
    }));
  }

  async addNote(user: RequestUser, patientId: string, values: ClinicalNoteValues): Promise<{ id: string }> {
    await this.assertBelongsToClinic(user.clinicId, patientId);

    const [created] = await this.db
      .insert(clinicalNotes)
      .values({
        clinicId: user.clinicId,
        patientId,
        appointmentId: values.appointmentId ?? null,
        professionalId: values.professionalId ?? user.professionalId ?? null,
        title: values.title ?? null,
        content: values.content,
        toothNumbers: values.toothNumbers ?? null,
        createdBy: user.id,
      })
      .returning({ id: clinicalNotes.id });

    return { id: created!.id };
  }

  async saveMedicalRecord(user: RequestUser, patientId: string, values: MedicalRecordValues): Promise<void> {
    await this.assertBelongsToClinic(user.clinicId, patientId);

    const columns = {
      bloodType: values.bloodType ?? null,
      allergies: values.allergies ?? null,
      currentMedication: values.currentMedication ?? null,
      surgeries: values.surgeries ?? null,
      familyHistory: values.familyHistory ?? null,
      observations: values.observations ?? null,
      conditions: values.conditions,
      updatedBy: user.id,
    };

    await this.db
      .insert(medicalRecords)
      .values({ patientId, ...columns })
      .onConflictDoUpdate({
        target: medicalRecords.patientId,
        set: { ...columns, updatedAt: new Date() },
      });

    await this.audit(user, "actualizar", patientId);
  }

  /* ---------------------------------------------------------------- */

  private async assertBelongsToClinic(clinicId: string, patientId: string): Promise<void> {
    const found = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)),
      columns: { id: true },
    });
    if (!found) throw new NotFoundException("No encontramos ese paciente.");
  }

  private async nextRecordNumber(clinicId: string): Promise<string> {
    const [row] = await this.db
      .select({
        max: sql<number>`coalesce(max(nullif(regexp_replace(record_number, '\\D', '', 'g'), '')::bigint), 999)`,
      })
      .from(patients)
      .where(eq(patients.clinicId, clinicId));
    return String(Number(row?.max ?? 999) + 1);
  }

  private toColumns(values: PatientValues) {
    return {
      firstName: values.firstName,
      lastName: values.lastName,
      docType: values.docType,
      docNumber: values.docNumber ?? null,
      birthDate: values.birthDate ?? null,
      gender: values.gender,
      phone: values.phone ?? null,
      mobile: values.mobile ?? null,
      email: values.email ?? null,
      address: values.address ?? null,
      city: values.city ?? null,
      province: values.province ?? null,
      postalCode: values.postalCode ?? null,
      occupation: values.occupation ?? null,
      referredBy: values.referredBy ?? null,
      emergencyContactName: values.emergencyContactName ?? null,
      emergencyContactPhone: values.emergencyContactPhone ?? null,
      notes: values.notes ?? null,
      remindersOptIn: values.remindersOptIn,
    };
  }

  private async audit(user: RequestUser, action: "crear" | "actualizar" | "eliminar", entityId: string) {
    await this.db.insert(auditLog).values({
      clinicId: user.clinicId,
      userId: user.id,
      action,
      entity: "patients",
      entityId,
    });
  }
}
