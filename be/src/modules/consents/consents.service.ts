import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  SIGNER_RELATION_OF,
  type ConsentDto,
  type ConsentRevokeValues,
  type ConsentSignValues,
  type ConsentSummaryDto,
  type ConsentTemplateDto,
  type ConsentTemplateUpdateValues,
  type ConsentTemplateValues,
  type ConsentValues,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  clinics,
  consentTemplates,
  consents,
  patientFiles,
  patients,
  practices,
  professionals,
  treatmentItems,
  treatmentPlans,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { StorageService } from "../../storage/storage.service";
import { renderConsentPdf, type SignatureStroke } from "./pdf";

const DATE_ONLY = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "long",
  timeZone: "America/Argentina/Buenos_Aires",
});

const MONEY = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 2,
});

@Injectable()
export class ConsentsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly storage: StorageService,
  ) {}

  /* ================================================================ */
  /* Plantillas                                                        */
  /* ================================================================ */

  async listTemplates(clinicId: string, includeInactive = false): Promise<ConsentTemplateDto[]> {
    const rows = await this.db
      .select({
        id: consentTemplates.id,
        code: consentTemplates.code,
        title: consentTemplates.title,
        body: consentTemplates.body,
        footer: consentTemplates.footer,
        version: consentTemplates.version,
        isActive: consentTemplates.isActive,
        createdAt: consentTemplates.createdAt,
        updatedAt: consentTemplates.updatedAt,
        usageCount: sql<number>`(
          select count(*)::int from consents c where c.template_id = ${sql.raw('"consent_templates"."id"')}
        )`,
      })
      .from(consentTemplates)
      .where(
        and(
          eq(consentTemplates.clinicId, clinicId),
          includeInactive ? undefined : eq(consentTemplates.isActive, true),
        ),
      )
      .orderBy(consentTemplates.title);

    return rows.map((row) => ({
      ...row,
      usageCount: Number(row.usageCount),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async createTemplate(user: RequestUser, values: ConsentTemplateValues): Promise<ConsentTemplateDto> {
    const [row] = await this.db
      .insert(consentTemplates)
      .values({ ...values, clinicId: user.clinicId })
      .returning({ id: consentTemplates.id });

    return this.getTemplate(user.clinicId, row.id);
  }

  async getTemplate(clinicId: string, id: string): Promise<ConsentTemplateDto> {
    const found = (await this.listTemplates(clinicId, true)).find((t) => t.id === id);
    if (!found) throw new NotFoundException("La plantilla no existe");
    return found;
  }

  /**
   * Editar una plantilla no toca los consentimientos ya emitidos: cada uno
   * guarda su propia copia del texto. Si cambia el contenido sube la version,
   * asi se puede saber con que redaccion firmo cada paciente.
   */
  async updateTemplate(
    user: RequestUser,
    id: string,
    values: ConsentTemplateUpdateValues,
  ): Promise<ConsentTemplateDto> {
    const current = await this.db.query.consentTemplates.findFirst({
      where: and(eq(consentTemplates.id, id), eq(consentTemplates.clinicId, user.clinicId)),
    });
    if (!current) throw new NotFoundException("La plantilla no existe");

    const textChanged =
      (values.body !== undefined && values.body !== current.body) ||
      (values.title !== undefined && values.title !== current.title) ||
      (values.footer !== undefined && (values.footer || null) !== current.footer);

    await this.db
      .update(consentTemplates)
      .set({
        ...values,
        version: textChanged ? current.version + 1 : current.version,
        updatedAt: new Date(),
      })
      .where(eq(consentTemplates.id, id));

    return this.getTemplate(user.clinicId, id);
  }

  async removeTemplate(user: RequestUser, id: string): Promise<void> {
    const template = await this.getTemplate(user.clinicId, id);
    if (template.usageCount > 0) {
      throw new ConflictException(
        "Esta plantilla ya se uso para emitir consentimientos. Desactivala en vez de borrarla.",
      );
    }
    await this.db
      .delete(consentTemplates)
      .where(and(eq(consentTemplates.id, id), eq(consentTemplates.clinicId, user.clinicId)));
  }

  /* ================================================================ */
  /* Consentimientos                                                   */
  /* ================================================================ */

  async list(clinicId: string, patientId?: string, limit = 100): Promise<ConsentSummaryDto[]> {
    const rows = await this.rows(clinicId, patientId, undefined, limit);
    return rows.map((row) => {
      const { body: _body, footer: _footer, signature: _signature, ...summary } = this.toDto(row);
      return summary;
    });
  }

  async get(clinicId: string, id: string): Promise<ConsentDto> {
    const [row] = await this.rows(clinicId, undefined, id, 1);
    if (!row) throw new NotFoundException("El consentimiento no existe");
    return this.toDto(row);
  }

  /** Emite el consentimiento con el texto ya resuelto y listo para firmar. */
  async create(user: RequestUser, patientId: string, values: ConsentValues): Promise<ConsentDto> {
    const patient = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, user.clinicId)),
      with: {
        coverages: { with: { insurer: true, plan: true }, limit: 5 },
      },
    });
    if (!patient) throw new NotFoundException("El paciente no existe");

    let title = values.title ?? null;
    let body = values.body ?? null;
    let footer = values.footer ?? null;
    let templateVersion: number | null = null;

    if (values.templateId) {
      const template = await this.db.query.consentTemplates.findFirst({
        where: and(
          eq(consentTemplates.id, values.templateId),
          eq(consentTemplates.clinicId, user.clinicId),
        ),
      });
      if (!template) throw new NotFoundException("La plantilla no existe");
      title = title ?? template.title;
      body = body ?? template.body;
      footer = footer ?? template.footer;
      templateVersion = template.version;
    }

    if (!title || !body) throw new BadRequestException("Falta el texto del consentimiento");

    const professionalId = values.professionalId ?? user.professionalId ?? null;
    const professional = professionalId
      ? await this.db.query.professionals.findFirst({
          where: and(eq(professionals.id, professionalId), eq(professionals.clinicId, user.clinicId)),
        })
      : null;

    const plan = values.treatmentPlanId
      ? await this.db.query.treatmentPlans.findFirst({
          where: and(
            eq(treatmentPlans.id, values.treatmentPlanId),
            eq(treatmentPlans.clinicId, user.clinicId),
          ),
        })
      : null;
    if (values.treatmentPlanId && !plan) throw new NotFoundException("El plan de tratamiento no existe");
    if (plan && plan.patientId !== patientId) {
      throw new BadRequestException("Ese plan es de otro paciente");
    }

    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, user.clinicId),
    });

    const planPractices = plan
      ? await this.db
          .select({
            name: practices.name,
            toothNumber: treatmentItems.toothNumber,
            quantity: treatmentItems.quantity,
          })
          .from(treatmentItems)
          .innerJoin(practices, eq(practices.id, treatmentItems.practiceId))
          .where(eq(treatmentItems.planId, plan.id))
          .orderBy(treatmentItems.createdAt)
      : [];

    const coverage = patient.coverages.find((c) => c.isPrimary) ?? patient.coverages[0];

    const context: Record<string, string> = {
      paciente: `${patient.firstName} ${patient.lastName}`,
      documento: patient.docNumber ? `${patient.docType} ${patient.docNumber}` : "sin documento cargado",
      fecha_nacimiento: patient.birthDate ? DATE_ONLY.format(new Date(`${patient.birthDate}T12:00:00`)) : "-",
      cobertura: coverage
        ? [coverage.insurer?.name, coverage.plan?.name].filter(Boolean).join(" - ")
        : "Particular",
      profesional: professional ? `${professional.firstName} ${professional.lastName}` : "el profesional tratante",
      matricula: professional?.licenseNumber ?? "s/d",
      clinica: clinic?.name ?? "el consultorio",
      fecha: DATE_ONLY.format(new Date()),
      practicas:
        planPractices.length > 0
          ? planPractices
              .map(
                (p) =>
                  `${p.name}${p.toothNumber ? ` (pieza ${p.toothNumber})` : ""}${p.quantity > 1 ? ` x${p.quantity}` : ""}`,
              )
              .join(", ")
          : "las practicas indicadas por el profesional",
      importe: plan
        ? MONEY.format(Number(plan.patientAmount))
        : "el que figura en el presupuesto presentado",
    };

    const [created] = await this.db
      .insert(consents)
      .values({
        clinicId: user.clinicId,
        patientId,
        templateId: values.templateId ?? null,
        templateVersion,
        treatmentPlanId: values.treatmentPlanId ?? null,
        appointmentId: values.appointmentId ?? null,
        professionalId,
        title: fill(title, context),
        body: fill(body, context),
        footer: footer ? fill(footer, context) : null,
        notes: values.notes ?? null,
        createdBy: user.id,
      })
      .returning({ id: consents.id });

    return this.get(user.clinicId, created.id);
  }

  /**
   * El paciente firma en pantalla. Aca se arma el PDF, se archiva en su
   * historia y quedan asentadas la fecha, la hora y la IP desde donde se firmo.
   */
  async sign(
    user: RequestUser,
    id: string,
    values: ConsentSignValues,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<ConsentDto> {
    return this.doSign(user.clinicId, user.id, id, values, meta);
  }

  /**
   * Firma desde el celular del paciente (QR): no hay usuario del consultorio,
   * asi que el PDF queda archivado sin "subido por" y la IP es la del celular.
   */
  async signAsPatient(
    clinicId: string,
    id: string,
    values: ConsentSignValues,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<ConsentDto> {
    return this.doSign(clinicId, null, id, values, meta);
  }

  private async doSign(
    clinicId: string,
    userId: string | null,
    id: string,
    values: ConsentSignValues,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<ConsentDto> {
    const consent = await this.get(clinicId, id);
    if (consent.status === "firmado") throw new ConflictException("Este consentimiento ya esta firmado");
    if (consent.status === "anulado") throw new ConflictException("Este consentimiento esta anulado");

    const patient = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, consent.patientId), eq(patients.clinicId, clinicId)),
    });
    if (!patient) throw new NotFoundException("El paciente no existe");

    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, clinicId),
    });

    const signedAt = new Date();
    const pdf = renderConsentPdf({
      consentId: consent.id,
      clinicName: clinic?.name ?? "Consultorio",
      clinicDetail: [clinic?.taxId ? `CUIT ${clinic.taxId}` : null, clinic?.phone, clinic?.email]
        .filter(Boolean)
        .join("  ·  ") || null,
      title: consent.title,
      body: consent.body,
      footer: consent.footer,
      patientName: `${patient.lastName}, ${patient.firstName}`,
      patientDocument: patient.docNumber ? `${patient.docType} ${patient.docNumber}` : null,
      patientRecord: patient.recordNumber,
      professionalName: consent.professionalName,
      treatmentPlanName: consent.treatmentPlanName,
      signerName: values.signerName,
      signerDocument: values.signerDocument,
      signerRelation: SIGNER_RELATION_OF[values.signerRelation],
      signature: values.signature as SignatureStroke[],
      signedAt,
      signedIp: meta.ip,
    });

    const key = `clinics/${clinicId}/consents/${consent.id}.pdf`;
    const stored = await this.storage.put(key, pdf);

    const fileTitle = `Consentimiento - ${consent.title}`.slice(0, 160);
    const [file] = await this.db
      .insert(patientFiles)
      .values({
        clinicId: clinicId,
        patientId: consent.patientId,
        appointmentId: null,
        kind: "consentimiento",
        title: fileTitle,
        description: `Firmado por ${values.signerName} (${values.signerDocument})`,
        storageKey: stored.key,
        mimeType: "application/pdf",
        sizeBytes: stored.sizeBytes,
        takenAt: signedAt,
        uploadedBy: userId,
      })
      .returning({ id: patientFiles.id });

    await this.db
      .update(consents)
      .set({
        status: "firmado",
        signerName: values.signerName,
        signerDocument: values.signerDocument,
        signerRelation: values.signerRelation,
        signatureStrokes: values.signature,
        signedAt,
        signedIp: meta.ip,
        signedUserAgent: meta.userAgent,
        fileId: file.id,
        updatedAt: signedAt,
      })
      .where(and(eq(consents.id, id), eq(consents.clinicId, clinicId)));

    return this.get(clinicId, id);
  }

  /**
   * Un consentimiento firmado no se borra: se anula con su motivo. El PDF
   * original sigue archivado, porque es la prueba de lo que se firmo.
   */
  async revoke(user: RequestUser, id: string, values: ConsentRevokeValues): Promise<ConsentDto> {
    const consent = await this.get(user.clinicId, id);
    if (consent.status === "anulado") throw new ConflictException("Ya estaba anulado");

    await this.db
      .update(consents)
      .set({
        status: "anulado",
        revokedAt: new Date(),
        revokeReason: values.reason,
        updatedAt: new Date(),
      })
      .where(and(eq(consents.id, id), eq(consents.clinicId, user.clinicId)));

    return this.get(user.clinicId, id);
  }

  /** Solo se borra lo que nunca se firmo. */
  async remove(user: RequestUser, id: string): Promise<void> {
    const consent = await this.get(user.clinicId, id);
    if (consent.status !== "pendiente") {
      throw new ConflictException("Un consentimiento firmado no se borra, se anula.");
    }
    await this.db.delete(consents).where(and(eq(consents.id, id), eq(consents.clinicId, user.clinicId)));
  }

  /** Devuelve el PDF archivado para descargarlo o imprimirlo. */
  async pdf(clinicId: string, id: string): Promise<{ buffer: Buffer; filename: string }> {
    const consent = await this.get(clinicId, id);
    if (consent.status === "pendiente" || !consent.fileId) {
      throw new NotFoundException("El consentimiento todavia no esta firmado");
    }

    const file = await this.db.query.patientFiles.findFirst({
      where: and(eq(patientFiles.id, consent.fileId), eq(patientFiles.clinicId, clinicId)),
    });
    if (!file) throw new NotFoundException("El archivo ya no esta disponible");

    const buffer = await this.storage.get(file.storageKey);
    const slug = consent.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60);

    return { buffer, filename: `consentimiento-${slug || "firmado"}.pdf` };
  }

  /* ================================================================ */
  /* Interno                                                           */
  /* ================================================================ */

  private rows(clinicId: string, patientId: string | undefined, id: string | undefined, limit: number) {
    return this.db.query.consents.findMany({
      where: and(
        eq(consents.clinicId, clinicId),
        patientId ? eq(consents.patientId, patientId) : undefined,
        id ? eq(consents.id, id) : undefined,
      ),
      orderBy: desc(consents.createdAt),
      limit,
      with: {
        patient: { columns: { firstName: true, lastName: true } },
        professional: { columns: { firstName: true, lastName: true } },
        template: { columns: { code: true } },
        treatmentPlan: { columns: { name: true } },
      },
    });
  }

  private toDto(row: Awaited<ReturnType<ConsentsService["rows"]>>[number]): ConsentDto {
    return {
      id: row.id,
      patientId: row.patientId,
      patientName: `${row.patient.lastName}, ${row.patient.firstName}`,
      status: row.status,
      title: row.title,
      body: row.body,
      footer: row.footer,
      templateId: row.templateId,
      templateCode: row.template?.code ?? null,
      templateVersion: row.templateVersion,
      treatmentPlanId: row.treatmentPlanId,
      treatmentPlanName: row.treatmentPlan?.name ?? null,
      professionalId: row.professionalId,
      professionalName: row.professional
        ? `${row.professional.lastName}, ${row.professional.firstName}`
        : null,
      signerName: row.signerName,
      signerDocument: row.signerDocument,
      signerRelation: row.signerRelation,
      signature: row.signatureStrokes ?? null,
      signedAt: row.signedAt?.toISOString() ?? null,
      signedIp: row.signedIp,
      fileId: row.fileId,
      revokedAt: row.revokedAt?.toISOString() ?? null,
      revokeReason: row.revokeReason,
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
    };
  }
}

/** Reemplaza las marcas {{...}} de la plantilla. Lo que no conoce lo deja igual. */
function fill(text: string, context: Record<string, string>): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key: string) => {
    const value = context[key.toLowerCase()];
    return value === undefined ? match : value;
  });
}
