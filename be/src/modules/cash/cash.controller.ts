import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { cashClosureSchema, cashDayQuerySchema, type CashClosureValues } from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { CashService } from "./cash.service";

/**
 * La caja la maneja recepcion, que es quien cobra. Reabrir un cierre ya hecho
 * es otra cosa: eso queda para administracion.
 */
@ApiTags("caja")
@ApiBearerAuth("service-token")
@RequirePermission("caja")
@Controller("cash")
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Get("day")
  @ApiQuery({ name: "date", required: false, description: "yyyy-MM-dd. Por defecto hoy" })
  @ApiQuery({ name: "locationId", required: false })
  @ApiOperation({ summary: "Movimientos y totales de un dia" })
  day(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(cashDayQuerySchema)) query: { date?: string; locationId?: string },
  ) {
    return this.cash.day(user.clinicId, query);
  }

  @Post("closures")
  @ApiOperation({ summary: "Cerrar la caja del dia en una sede" })
  close(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(cashClosureSchema)) body: CashClosureValues,
  ) {
    return this.cash.close(user, body);
  }

  @MinRole("admin")
  @Delete("closures/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Reabrir una caja cerrada" })
  async reopen(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.cash.reopen(user, id);
  }
}
