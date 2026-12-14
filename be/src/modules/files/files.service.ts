import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import {
  ALLOWED_FILE_TYPES,
  MAX_FILE_BYTES,
  type FileGalleryDto,
  type FileKind,
  type FileUpdateValues,
  type FileUploadValues,
  type PatientFileDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { consents, patientFiles, patients } from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { StorageService } from "../../storage/storage.service";

/** Archivo subido, con lo poco que necesitamos de multer. */
export type UploadedFile = {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
};

export type GalleryFilters = {
  patientId?: string;
  kind?: FileKind;
  from?: string;
  to?: string;
  limit: number;
};

/** Extension a partir del tipo declarado; el nombre original no es confiable. */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/tiff": "tif",
  "application/pdf": "pdf",
  "application/dicom": "dcm",
};

function isImage(mimeType: string): boolean {
  return mimeType.startsWith("image/");
}

@Injectable()
export class FilesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly storage: StorageService,
  ) {}

  /* ================================================================ */
  /* Galeria                                                           */
  /* ================================================================ */

  async gallery(clinicId: string, filters: GalleryFilters): Promise<FileGalleryDto> {
    const where = and(
      eq(patientFiles.clinicId, clinicId),
      filters.patientId ? eq(patientFiles.patientId, filters.patientId) : undefined,
      filters.kind ? eq(patientFiles.kind, filters.kind) : undefined,
      filters.from ? gte(sql`coalesce(${patientFiles.takenAt}, ${patientFiles.createdAt})`, new Date(`${filters.from}T00:00:00`)) : undefined,
      filters.to ? lte(sql`coalesce(${patientFiles.takenAt}, ${patientFiles.createdAt})`, new Date(`${filters.to}T23:59:59`)) : undefined,
    );

    const rows = await this.db
      .select({
        id: patientFiles.id,
        patientId: patientFiles.patientId,
        kind: patientFiles.kind,
        title: patientFiles.title,
        description: patientFiles.description,
        toothNumbers: patientFiles.toothNumbers,
        mimeType: patientFiles.mimeType,
        sizeBytes: patientFiles.sizeBytes,
        width: patientFiles.width,
        height: patientFiles.height,
        thumbnailKey: patientFiles.thumbnailKey,
        takenAt: patientFiles.takenAt,
        createdAt: patientFiles.createdAt,
        firstName: patients.firstName,
        lastName: patients.lastName,
      })
      .from(patientFiles)
      .innerJoin(patients, eq(patients.id, patientFiles.patientId))
      .where(where)
      .orderBy(desc(sql`coalesce(${patientFiles.takenAt}, ${patientFiles.createdAt})`))
      .limit(filters.limit);

    // El conteo por tipo ignora el filtro de tipo: sirve para armar las solapas.
    const counts = await this.db
      .select({ kind: patientFiles.kind, total: sql<number>`count(*)::int` })
      .from(patientFiles)
      .where(
        and(
          eq(patientFiles.clinicId, clinicId),
          filters.patientId ? eq(patientFiles.patientId, filters.patientId) : undefined,
        ),
      )
      .groupBy(patientFiles.kind);

    return {
      items: rows.map((row) => this.toDto(row)),
      total: counts.reduce((sum, row) => sum + Number(row.total), 0),
      byKind: counts
        .map((row) => ({ kind: row.kind, total: Number(row.total) }))
        .sort((a, b) => b.total - a.total),
    };
  }

  private toDto(row: {
    id: string;
    patientId: string;
    kind: FileKind;
    title: string | null;
    description: string | null;
    toothNumbers: number[] | null;
    mimeType: string;
    sizeBytes: number;
    width: number | null;
    height: number | null;
    thumbnailKey: string | null;
    takenAt: Date | null;
    createdAt: Date;
    firstName: string;
    lastName: string;
  }): PatientFileDto {
    return {
      id: row.id,
      patientId: row.patientId,
      patientName: `${row.lastName}, ${row.firstName}`,
      kind: row.kind,
      title: row.title,
      description: row.description,
      toothNumbers: row.toothNumbers,
      mimeType: row.mimeType,
      sizeBytes: Number(row.sizeBytes),
      width: row.width,
      height: row.height,
      hasThumbnail: Boolean(row.thumbnailKey),
      isImage: isImage(row.mimeType),
      takenAt: row.takenAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      uploadedBy: null,
    };
  }

  async get(clinicId: string, id: string): Promise<PatientFileDto> {
    const [row] = await this.db
      .select({
        id: patientFiles.id,
        patientId: patientFiles.patientId,
        kind: patientFiles.kind,
        title: patientFiles.title,
        description: patientFiles.description,
        toothNumbers: patientFiles.toothNumbers,
        mimeType: patientFiles.mimeType,
        sizeBytes: patientFiles.sizeBytes,
        width: patientFiles.width,
        height: patientFiles.height,
        thumbnailKey: patientFiles.thumbnailKey,
        takenAt: patientFiles.takenAt,
        createdAt: patientFiles.createdAt,
        firstName: patients.firstName,
        lastName: patients.lastName,
      })
      .from(patientFiles)
      .innerJoin(patients, eq(patients.id, patientFiles.patientId))
      .where(and(eq(patientFiles.id, id), eq(patientFiles.clinicId, clinicId)))
      .limit(1);

    if (!row) throw new NotFoundException("El estudio no existe");
    return this.toDto(row);
  }

  /* ================================================================ */
  /* Subida                                                            */
  /* ================================================================ */

  /**
   * Guarda un estudio del paciente.
   *
   * La miniatura la genera el navegador antes de subir: el celular ya tiene la
   * imagen en memoria y redimensionarla ahi ahorra ancho de banda y evita meter
   * una libreria de procesamiento de imagenes en el servidor. Si no viene,
   * la galeria muestra el original.
   */
  async upload(
    user: RequestUser,
    patientId: string,
    file: UploadedFile,
    thumbnail: UploadedFile | undefined,
    values: FileUploadValues,
  ): Promise<PatientFileDto> {
    const patient = await this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, user.clinicId)),
      columns: { id: true },
    });
    if (!patient) throw new NotFoundException("El paciente no existe");

    if (!file?.buffer?.length) throw new BadRequestException("No recibimos ningun archivo.");
    if (file.size > MAX_FILE_BYTES) {
      throw new BadRequestException(
        `El archivo pesa ${Math.round(file.size / 1024 / 1024)} MB y el maximo es ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
      );
    }
    if (!(ALLOWED_FILE_TYPES as readonly string[]).includes(file.mimetype)) {
      throw new BadRequestException(`No aceptamos archivos de tipo ${file.mimetype}.`);
    }
    // El sistema emite los consentimientos: no se suben a mano.
    if (values.kind === "consentimiento") {
      throw new BadRequestException("Los consentimientos se generan al firmarlos, no se suben.");
    }

    const [created] = await this.db
      .insert(patientFiles)
      .values({
        clinicId: user.clinicId,
        patientId,
        appointmentId: values.appointmentId ?? null,
        kind: values.kind,
        title: values.title || cleanName(file.originalname),
        description: values.description || null,
        toothNumbers: values.toothNumbers.length > 0 ? values.toothNumbers : null,
        storageKey: "pendiente",
        mimeType: file.mimetype,
        sizeBytes: file.size,
        takenAt: values.takenAt ? new Date(`${values.takenAt}T12:00:00`) : new Date(),
        uploadedBy: user.id,
      })
      .returning({ id: patientFiles.id });

    const extension = EXTENSIONS[file.mimetype] ?? "bin";
    const base = `clinics/${user.clinicId}/patients/${patientId}/${created.id}`;

    try {
      const stored = await this.storage.put(`${base}.${extension}`, file.buffer);

      let thumbnailKey: string | null = null;
      if (thumbnail?.buffer?.length && isImage(thumbnail.mimetype)) {
        const thumb = await this.storage.put(`${base}-thumb.jpg`, thumbnail.buffer);
        thumbnailKey = thumb.key;
      }

      await this.db
        .update(patientFiles)
        .set({ storageKey: stored.key, thumbnailKey })
        .where(eq(patientFiles.id, created.id));
    } catch (error) {
      // Si el binario no se pudo guardar, la fila no tiene sentido.
      await this.db.delete(patientFiles).where(eq(patientFiles.id, created.id));
      throw error;
    }

    return this.get(user.clinicId, created.id);
  }

  /** Devuelve el binario para servirlo por la API. */
  async content(
    clinicId: string,
    id: string,
    variant: "original" | "thumbnail" = "original",
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const [row] = await this.db
      .select({
        storageKey: patientFiles.storageKey,
        thumbnailKey: patientFiles.thumbnailKey,
        mimeType: patientFiles.mimeType,
        title: patientFiles.title,
        kind: patientFiles.kind,
      })
      .from(patientFiles)
      .where(and(eq(patientFiles.id, id), eq(patientFiles.clinicId, clinicId)))
      .limit(1);

    if (!row) throw new NotFoundException("El estudio no existe");

    const useThumbnail = variant === "thumbnail" && row.thumbnailKey;
    const key = useThumbnail ? row.thumbnailKey! : row.storageKey;
    const mimeType = useThumbnail ? "image/jpeg" : row.mimeType;

    const buffer = await this.storage.get(key);
    const extension = EXTENSIONS[mimeType] ?? "bin";

    return {
      buffer,
      mimeType,
      filename: `${slug(row.title ?? row.kind)}.${extension}`,
    };
  }

  async update(user: RequestUser, id: string, values: FileUpdateValues): Promise<PatientFileDto> {
    const current = await this.get(user.clinicId, id);
    if (current.kind === "consentimiento") {
      throw new ConflictException("Un consentimiento firmado no se edita.");
    }
    if (values.kind === "consentimiento") {
      throw new BadRequestException("Ese tipo lo usa el sistema para los consentimientos.");
    }

    await this.db
      .update(patientFiles)
      .set({
        ...(values.kind !== undefined ? { kind: values.kind } : {}),
        ...(values.title !== undefined ? { title: values.title || null } : {}),
        ...(values.description !== undefined ? { description: values.description || null } : {}),
        ...(values.takenAt !== undefined
          ? { takenAt: values.takenAt ? new Date(`${values.takenAt}T12:00:00`) : null }
          : {}),
      })
      .where(and(eq(patientFiles.id, id), eq(patientFiles.clinicId, user.clinicId)));

    return this.get(user.clinicId, id);
  }

  /**
   * Borra el estudio y su binario. Un consentimiento firmado no se toca: es la
   * prueba de lo que el paciente autorizo.
   */
  async remove(user: RequestUser, id: string): Promise<void> {
    const [row] = await this.db
      .select({
        storageKey: patientFiles.storageKey,
        thumbnailKey: patientFiles.thumbnailKey,
        kind: patientFiles.kind,
      })
      .from(patientFiles)
      .where(and(eq(patientFiles.id, id), eq(patientFiles.clinicId, user.clinicId)))
      .limit(1);

    if (!row) throw new NotFoundException("El estudio no existe");
    if (row.kind === "consentimiento") {
      throw new ConflictException(
        "Este PDF es un consentimiento firmado: se anula desde la ficha del paciente, no se borra.",
      );
    }

    // Si el archivo esta enganchado a un consentimiento, la referencia se anula.
    await this.db.update(consents).set({ fileId: null }).where(eq(consents.fileId, id));
    await this.db
      .delete(patientFiles)
      .where(and(eq(patientFiles.id, id), eq(patientFiles.clinicId, user.clinicId)));

    await this.storage.remove(row.storageKey);
    if (row.thumbnailKey) await this.storage.remove(row.thumbnailKey);
  }

  /** Estudios de un paciente, para la ficha. */
  async forPatients(clinicId: string, patientIds: string[]): Promise<PatientFileDto[]> {
    if (patientIds.length === 0) return [];
    const { items } = await this.gallery(clinicId, { limit: 200 });
    return items.filter((item) => patientIds.includes(item.patientId));
  }

  /** Compatibilidad con el listado simple que ya usaba la app. */
  async list(clinicId: string, patientId?: string, limit = 50): Promise<PatientFileDto[]> {
    const { items } = await this.gallery(clinicId, { patientId, limit });
    return items;
  }
}

/** Nombre legible a partir del archivo original, sin la extension. */
function cleanName(original: string): string {
  return original.replace(/\.[^.]+$/, "").slice(0, 160) || "Estudio";
}

function slug(value: string): string {
  return (
    value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 60) || "estudio"
  );
}
