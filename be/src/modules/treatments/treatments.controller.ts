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
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  paymentSchema,
  planItemSchema,
  planItemUpdateSchema,
  planSchema,
  planUpdateSchema,
  type PaymentValues,
  type PlanItemUpdateValues,
  type PlanItemValues,
  type PlanUpdateValues,
  type PlanValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { TreatmentsService } from "./treatments.service";

const priceQuery = z.object({
  practiceId: z.string().uuid(),
  insurancePlanId: z.string().uuid().optional(),
});

@ApiTags("tratamientos")
@ApiBearerAuth("service-token")
@RequirePermission("pacientes")
@Controller()
export class TreatmentsController {
  constructor(private readonly treatments: TreatmentsService) {}

  /* --- Planes ------------------------------------------------------ */

  @Get("patients/:patientId/treatment-plans")
  @ApiOperation({ summary: "Planes de tratamiento del paciente" })
  listPlans(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.treatments.listPlans(user.clinicId, patientId);
  }

  @Post("patients/:patientId/treatment-plans")
  @ApiOperation({ summary: "Crear un plan de tratamiento" })
  createPlan(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Body(zodBody(planSchema)) body: PlanValues,
  ) {
    return this.treatments.createPlan(user, patientId, body);
  }

  @Get("treatment-plans/:planId")
  @ApiOperation({ summary: "Un plan con todas sus practicas" })
  getPlan(@CurrentUser() user: RequestUser, @Param("planId", ParseUUIDPipe) planId: string) {
    return this.treatments.getPlan(user.clinicId, planId);
  }

  @Patch("treatment-plans/:planId")
  @ApiOperation({ summary: "Editar el plan o cambiar su estado" })
  updatePlan(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Body(zodBody(planUpdateSchema)) body: PlanUpdateValues,
  ) {
    return this.treatments.updatePlan(user, planId, body);
  }

  @Delete("treatment-plans/:planId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un plan sin practicas realizadas" })
  async removePlan(@CurrentUser() user: RequestUser, @Param("planId", ParseUUIDPipe) planId: string) {
    await this.treatments.removePlan(user, planId);
  }

  /* --- Practicas del plan ------------------------------------------ */

  @Post("treatment-plans/:planId/items")
  @ApiOperation({ summary: "Agregar una practica al plan" })
  addItem(
    @CurrentUser() user: RequestUser,
    @Param("planId", ParseUUIDPipe) planId: string,
    @Body(zodBody(planItemSchema)) body: PlanItemValues,
  ) {
    return this.treatments.addItem(user, planId, body);
  }

  @Patch("treatment-items/:itemId")
  @ApiOperation({ summary: "Editar una practica o marcarla como realizada" })
  updateItem(
    @CurrentUser() user: RequestUser,
    @Param("itemId", ParseUUIDPipe) itemId: string,
    @Body(zodBody(planItemUpdateSchema)) body: PlanItemUpdateValues,
  ) {
    return this.treatments.updateItem(user, itemId, body);
  }

  @Delete("treatment-items/:itemId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una practica no realizada" })
  async removeItem(@CurrentUser() user: RequestUser, @Param("itemId", ParseUUIDPipe) itemId: string) {
    await this.treatments.removeItem(user, itemId);
  }

  @Get("patients/:patientId/price")
  @ApiOperation({ summary: "Precio sugerido segun la cobertura del paciente" })
  suggestPrice(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Query(zodBody(priceQuery)) query: { practiceId: string; insurancePlanId?: string },
  ) {
    return this.treatments.suggestPrice(user.clinicId, patientId, query.practiceId, query.insurancePlanId);
  }

  /* --- Cuenta corriente -------------------------------------------- */

  @Get("patients/:patientId/account")
  @ApiOperation({ summary: "Saldo y movimientos de la cuenta del paciente" })
  account(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.treatments.account(user.clinicId, patientId);
  }

  @Get("patients/:patientId/payments")
  @ApiOperation({ summary: "Cobros registrados al paciente" })
  listPayments(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.treatments.listPayments(user.clinicId, patientId);
  }

  @Post("patients/:patientId/payments")
  @ApiOperation({ summary: "Registrar un cobro o una devolucion" })
  addPayment(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Body(zodBody(paymentSchema)) body: PaymentValues,
  ) {
    return this.treatments.addPayment(user, patientId, body);
  }

  @Delete("payments/:paymentId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un cobro" })
  async removePayment(
    @CurrentUser() user: RequestUser,
    @Param("paymentId", ParseUUIDPipe) paymentId: string,
  ) {
    await this.treatments.removePayment(user, paymentId);
  }
}
