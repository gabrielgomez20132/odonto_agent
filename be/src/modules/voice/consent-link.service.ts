import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, eq } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import type { ConsentSignValues, PublicConsentDto } from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { clinics, consents } from "../../database/schema/index";
import { ConsentsService } from "../consents/consents.service";
import { VoiceBus } from "./voice.bus";

/** Cuanto vive el QR: lo justo para que el paciente lo escanee en el consultorio. */
const LINK_TTL_MIN = 30;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Firma del consentimiento desde el celular del paciente.
 *
 * El enlace lleva un token al azar de 192 bits. En la base solo queda su
 * SHA-256, asi que una filtracion de la tabla no regala enlaces de firma. El
 * token vence a los 30 minutos y se invalida apenas se firma.
 */
@Injectable()
export class ConsentLinkService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly consents: ConsentsService,
    private readonly bus: VoiceBus,
  ) {}

  /** Direccion de la web como la ve el celular del paciente. */
  private baseUrl(): string {
    const explicit = this.config.get<string>("PUBLIC_APP_URL");
    const fallback = (this.config.get<string>("CORS_ORIGINS") ?? "http://localhost:3000").split(",")[0]!.trim();
    return (explicit ?? fallback).replace(/\/$/, "");
  }

  async issue(clinicId: string, consentId: string): Promise<{ url: string; expiresAt: string }> {
    const token = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + LINK_TTL_MIN * 60_000);

    const updated = await this.db
      .update(consents)
      .set({ signTokenHash: hash(token), signTokenExpiresAt: expiresAt, updatedAt: new Date() })
      .where(and(eq(consents.id, consentId), eq(consents.clinicId, clinicId), eq(consents.status, "pendiente")))
      .returning({ id: consents.id });

    if (updated.length === 0) throw new ConflictException("Ese consentimiento ya no se puede firmar.");

    return { url: `${this.baseUrl()}/firmar/${token}`, expiresAt: expiresAt.toISOString() };
  }

  private async byToken(token: string) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) throw new NotFoundException("El enlace no es válido.");
    const row = await this.db.query.consents.findFirst({ where: eq(consents.signTokenHash, hash(token)) });
    if (!row) throw new NotFoundException("El enlace no es válido o ya se usó.");
    return row;
  }

  /** Lo que ve el paciente al abrir el QR: el documento y nada mas. */
  async view(token: string): Promise<PublicConsentDto> {
    const row = await this.byToken(token);
    const [consent, clinic] = await Promise.all([
      this.consents.get(row.clinicId, row.id),
      this.db.query.clinics.findFirst({ where: eq(clinics.id, row.clinicId), columns: { name: true } }),
    ]);

    const expired = !row.signTokenExpiresAt || row.signTokenExpiresAt.getTime() < Date.now();
    const status: PublicConsentDto["status"] =
      row.status === "firmado" ? "firmado" : row.status === "anulado" ? "anulado" : expired ? "vencido" : "pendiente";

    return {
      title: consent.title,
      body: consent.body,
      footer: consent.footer,
      clinicName: clinic?.name ?? "Consultorio",
      patientName: consent.patientName,
      professionalName: consent.professionalName,
      expiresAt: (row.signTokenExpiresAt ?? new Date()).toISOString(),
      status,
    };
  }

  async sign(
    token: string,
    values: ConsentSignValues,
    meta: { ip: string | null; userAgent: string | null },
  ): Promise<{ ok: true }> {
    const row = await this.byToken(token);

    if (row.status !== "pendiente") throw new ConflictException("Este consentimiento ya no se puede firmar.");
    if (!row.signTokenExpiresAt || row.signTokenExpiresAt.getTime() < Date.now()) {
      throw new ConflictException("El enlace venció. Pedile al consultorio que genere uno nuevo.");
    }

    const signed = await this.consents.signAsPatient(row.clinicId, row.id, values, meta);

    // Un solo uso: el enlace deja de servir apenas se firma.
    await this.db
      .update(consents)
      .set({ signTokenHash: null, signTokenExpiresAt: null })
      .where(eq(consents.id, row.id));

    // Si la TV del consultorio esta mostrando justo este QR, se entera.
    for (const key of this.bus.keysOf(row.clinicId)) {
      const scene = this.bus.get(key);
      if (scene.consent?.id !== row.id) continue;
      this.bus.patch(key, {
        status: "saved",
        message: `${signed.patientName} firmó el consentimiento. Ya quedó archivado en su historia.`,
        consent: { ...scene.consent, signed: true },
      });
    }

    return { ok: true };
  }
}
