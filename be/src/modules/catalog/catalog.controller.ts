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
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  insurancePlanSchema,
  insurancePlanUpdateSchema,
  insurerSchema,
  insurerUpdateSchema,
  planPriceBulkSchema,
  planPriceSchema,
  practiceImportSchema,
  practiceSchema,
  practiceUpdateSchema,
  type InsurancePlanUpdateValues,
  type InsurancePlanValues,
  type InsurerUpdateValues,
  type InsurerValues,
  type PlanPriceBulkValues,
  type PlanPriceValues,
  type PracticeImportValues,
  type PracticeUpdateValues,
  type PracticeValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { CatalogService } from "./catalog.service";

const boolFlag = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => v === "true");

const practiceQuery = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().trim().max(80).optional(),
  includeInactive: boolFlag,
});

const insurerQuery = z.object({ includeInactive: boolFlag });

@ApiTags("nomenclador")
@ApiBearerAuth("service-token")
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  /* --- Practicas ---------------------------------------------------- */

  @Get("practices")
  @ApiOperation({ summary: "Nomenclador del consultorio" })
  listPractices(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(practiceQuery)) query: { q?: string; category?: string; includeInactive: boolean },
  ) {
    return this.catalog.listPractices(user.clinicId, query);
  }

  @Post("practices")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Crear una practica" })
  createPractice(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(practiceSchema)) body: PracticeValues,
  ) {
    return this.catalog.createPractice(user, body);
  }

  @Post("practices/import")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Importar un nomenclador pegado de una planilla (dryRun para previsualizar)" })
  importPractices(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(practiceImportSchema)) body: PracticeImportValues,
  ) {
    return this.catalog.importPractices(user, body);
  }

  @Get("practices/:id")
  @ApiOperation({ summary: "Una practica" })
  getPractice(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.catalog.getPractice(user.clinicId, id);
  }

  @Patch("practices/:id")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Editar una practica" })
  updatePractice(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(practiceUpdateSchema)) body: PracticeUpdateValues,
  ) {
    return this.catalog.updatePractice(user, id, body);
  }

  @Delete("practices/:id")
  @RequirePermission("configuracion")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una practica que nunca se uso" })
  async removePractice(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.catalog.removePractice(user, id);
  }

  /* --- Obras sociales ----------------------------------------------- */

  @Get("insurers")
  @ApiOperation({ summary: "Obras sociales con sus planes" })
  listInsurers(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(insurerQuery)) query: { includeInactive: boolean },
  ) {
    return this.catalog.listInsurers(user.clinicId, query.includeInactive);
  }

  @Post("insurers")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Crear una obra social" })
  createInsurer(@CurrentUser() user: RequestUser, @Body(zodBody(insurerSchema)) body: InsurerValues) {
    return this.catalog.createInsurer(user, body);
  }

  @Patch("insurers/:id")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Editar una obra social" })
  updateInsurer(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(insurerUpdateSchema)) body: InsurerUpdateValues,
  ) {
    return this.catalog.updateInsurer(user, id, body);
  }

  @Delete("insurers/:id")
  @RequirePermission("configuracion")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una obra social sin pacientes" })
  async removeInsurer(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.catalog.removeInsurer(user, id);
  }

  /* --- Planes -------------------------------------------------------- */

  @Post("insurers/:insurerId/plans")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Agregar un plan a la obra social" })
  createPlan(
    @CurrentUser() user: RequestUser,
    @Param("insurerId", ParseUUIDPipe) insurerId: string,
    @Body(zodBody(insurancePlanSchema)) body: InsurancePlanValues,
  ) {
    return this.catalog.createPlan(user, insurerId, body);
  }

  @Patch("insurance-plans/:planId")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Editar un plan" })
  updatePlan(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Body(zodBody(insurancePlanUpdateSchema)) body: InsurancePlanUpdateValues,
  ) {
    return this.catalog.updatePlan(user, planId, body);
  }

  @Delete("insurance-plans/:planId")
  @RequirePermission("configuracion")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un plan sin pacientes" })
  async removePlan(@CurrentUser() user: RequestUser, @Param("planId", ParseUUIDPipe) planId: string) {
    await this.catalog.removePlan(user, planId);
  }

  /* --- Arancel pactado ------------------------------------------------ */

  @Get("insurance-plans/:planId/prices")
  @ApiOperation({ summary: "Arancel del plan: todas las practicas con lo pactado al lado" })
  planPrices(@CurrentUser() user: RequestUser, @Param("planId", ParseUUIDPipe) planId: string) {
    return this.catalog.planPrices(user.clinicId, planId);
  }

  @Put("insurance-plans/:planId/prices")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Pactar el precio de una practica en el plan" })
  setPlanPrice(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Body(zodBody(planPriceSchema)) body: PlanPriceValues,
  ) {
    return this.catalog.setPlanPrice(user, planId, body);
  }

  @Post("insurance-plans/:planId/prices/bulk")
  @RequirePermission("configuracion")
  @ApiOperation({ summary: "Cargar el arancel del plan como un porcentaje del propio" })
  bulkPlanPrices(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Body(zodBody(planPriceBulkSchema)) body: PlanPriceBulkValues,
  ) {
    return this.catalog.bulkPlanPrices(user, planId, body);
  }

  @Delete("insurance-plans/:planId/prices/:practiceId")
  @RequirePermission("configuracion")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Sacar el precio pactado (vuelve a valer el arancel propio)" })
  async removePlanPrice(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Param("practiceId", ParseUUIDPipe) practiceId: string,
  ) {
    await this.catalog.removePlanPrice(user, planId, practiceId);
  }
}
