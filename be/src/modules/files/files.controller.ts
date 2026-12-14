import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";
import {
  MAX_FILE_BYTES,
  fileKinds,
  fileUpdateSchema,
  fileUploadSchema,
  type FileUpdateValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { FilesService, type UploadedFile } from "./files.service";

const galleryQuery = z.object({
  patientId: z.string().uuid().optional(),
  kind: z.enum(fileKinds).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(300).default(60),
});

const contentQuery = z.object({
  variant: z.enum(["original", "thumbnail"]).default("original"),
  /** Forzar la descarga en vez de mostrarlo en el navegador. */
  download: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

@ApiTags("imagenes")
@ApiBearerAuth("service-token")
@RequirePermission("imagenes")
@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Get("patient-files")
  @ApiOperation({ summary: "Galeria de estudios con filtros por paciente, tipo y fecha" })
  gallery(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(galleryQuery))
    query: { patientId?: string; kind?: (typeof fileKinds)[number]; from?: string; to?: string; limit: number },
  ) {
    return this.files.gallery(user.clinicId, query);
  }

  /**
   * Subida desde el celular o la PC. Llegan dos archivos: el estudio y, si el
   * navegador la pudo generar, su miniatura.
   */
  @Post("patients/:patientId/files")
  @ApiConsumes("multipart/form-data")
  @ApiOperation({ summary: "Subir una radiografia, foto clinica o documento" })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "file", maxCount: 1 },
        { name: "thumbnail", maxCount: 1 },
      ],
      { limits: { fileSize: MAX_FILE_BYTES, files: 2 } },
    ),
  )
  upload(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @UploadedFiles() uploaded: { file?: UploadedFile[]; thumbnail?: UploadedFile[] },
    @Body(zodBody(fileUploadSchema)) body: z.output<typeof fileUploadSchema>,
  ) {
    return this.files.upload(
      user,
      patientId,
      uploaded?.file?.[0] as UploadedFile,
      uploaded?.thumbnail?.[0],
      body,
    );
  }

  @Get("patient-files/:id")
  @ApiOperation({ summary: "Datos de un estudio" })
  get(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.files.get(user.clinicId, id);
  }

  @Get("patient-files/:id/content")
  @ApiOperation({ summary: "Binario del estudio o su miniatura" })
  async content(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Query(zodBody(contentQuery)) query: { variant: "original" | "thumbnail"; download: boolean },
    @Res() response: Response,
  ) {
    const { buffer, mimeType, filename } = await this.files.content(user.clinicId, id, query.variant);

    response
      .status(HttpStatus.OK)
      .setHeader("Content-Type", mimeType)
      .setHeader("Content-Length", buffer.byteLength)
      .setHeader(
        "Content-Disposition",
        `${query.download ? "attachment" : "inline"}; filename="${filename}"`,
      )
      // Es una imagen clinica: no se cachea en proxies compartidos.
      .setHeader("Cache-Control", "private, max-age=300")
      .end(buffer);
  }

  @Patch("patient-files/:id")
  @ApiOperation({ summary: "Editar el tipo, el titulo o la fecha del estudio" })
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(fileUpdateSchema)) body: FileUpdateValues,
  ) {
    return this.files.update(user, id, body);
  }

  @Delete("patient-files/:id")
  @MinRole("odontologo")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un estudio (los consentimientos no se borran)" })
  async remove(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.files.remove(user, id);
  }
}
