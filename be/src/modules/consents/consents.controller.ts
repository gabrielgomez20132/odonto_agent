import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  consentRevokeSchema,
  consentSchema,
  consentSignSchema,
  consentTemplateSchema,
  consentTemplateUpdateSchema,
  type ConsentRevokeValues,
  type ConsentSignValues,
  type ConsentTemplateUpdateValues,
  type ConsentTemplateValues,
  type ConsentValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { ConsentsService } from "./consents.service";

const listQuery = z.object({
  patientId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const templateQuery = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

@ApiTags("consentimientos")
@ApiBearerAuth("service-token")
@RequirePermission("pacientes")
@Controller()
export class ConsentsController {
  constructor(private readonly consents: ConsentsService) {}

  /* --- Plantillas --------------------------------------------------- */

  @Get("consent-templates")
  @ApiOperation({ summary: "Plantillas de consentimiento informado" })
  listTemplates(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(templateQuery)) query: { includeInactive: boolean },
  ) {
    return this.consents.listTemplates(user.clinicId, query.includeInactive);
  }

  @Post("consent-templates")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Crear una plantilla" })
  createTemplate(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(consentTemplateSchema)) body: ConsentTemplateValues,
  ) {
    return this.consents.createTemplate(user, body);
  }

  @Patch("consent-templates/:id")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Editar una plantilla (sube de version si cambia el texto)" })
  updateTemplate(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(consentTemplateUpdateSchema)) body: ConsentTemplateUpdateValues,
  ) {
    return this.consents.updateTemplate(user, id, body);
  }

  @Delete("consent-templates/:id")
  @RequirePermission("configuracion")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una plantilla que nunca se uso" })
  async removeTemplate(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.consents.removeTemplate(user, id);
  }

  /* --- Consentimientos ---------------------------------------------- */

  @Get("consents")
  @ApiOperation({ summary: "Consentimientos del consultorio" })
  list(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(listQuery)) query: { patientId?: string; limit: number },
  ) {
    return this.consents.list(user.clinicId, query.patientId, query.limit);
  }

  @Get("patients/:patientId/consents")
  @ApiOperation({ summary: "Consentimientos de un paciente" })
  listForPatient(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
  ) {
    return this.consents.list(user.clinicId, patientId);
  }

  @Post("patients/:patientId/consents")
  @ApiOperation({ summary: "Emitir un consentimiento para que lo firme el paciente" })
  create(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Body(zodBody(consentSchema)) body: ConsentValues,
  ) {
    return this.consents.create(user, patientId, body);
  }

  @Get("consents/:id")
  @ApiOperation({ summary: "Un consentimiento con su texto y su firma" })
  get(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.consents.get(user.clinicId, id);
  }

  /**
   * La IP la manda fe/, que es quien ve al navegador del consultorio. Viene en
   * una cabecera propia y no en el cuerpo: el firmante no la elige.
   */
  @Post("consents/:id/sign")
  @ApiOperation({ summary: "Firmar en pantalla: arma el PDF y lo archiva" })
  sign(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(consentSignSchema)) body: ConsentSignValues,
    @Req() request: Request,
    @Headers("x-client-ip") clientIp?: string,
    @Headers("x-client-user-agent") clientAgent?: string,
  ) {
    return this.consents.sign(user, id, body, {
      ip: clientIp?.slice(0, 64) ?? request.ip ?? null,
      userAgent: clientAgent?.slice(0, 400) ?? request.get("user-agent") ?? null,
    });
  }

  @Post("consents/:id/revoke")
  @ApiOperation({ summary: "Anular un consentimiento dejando el motivo" })
  revoke(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(consentRevokeSchema)) body: ConsentRevokeValues,
  ) {
    return this.consents.revoke(user, id, body);
  }

  @Delete("consents/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un consentimiento que todavia no se firmo" })
  async remove(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.consents.remove(user, id);
  }

  @Get("consents/:id/pdf")
  @ApiOperation({ summary: "Descargar el PDF firmado" })
  async pdf(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    const { buffer, filename } = await this.consents.pdf(user.clinicId, id);
    response
      .status(HttpStatus.OK)
      .setHeader("Content-Type", "application/pdf")
      .setHeader("Content-Length", buffer.byteLength)
      .setHeader("Content-Disposition", `inline; filename="${filename}"`)
      .setHeader("Cache-Control", "private, no-store")
      .end(buffer);
  }
}
