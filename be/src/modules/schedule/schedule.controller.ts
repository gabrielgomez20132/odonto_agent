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
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  scheduleBlockSchema,
  slotQuerySchema,
  workingHoursSchema,
  type ScheduleBlockValues,
  type SlotQuery,
  type WorkingHoursValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { ScheduleService } from "./schedule.service";

/**
 * Cuando atiende cada profesional y cuando la agenda esta cerrada. Configurar
 * es de administracion; leerlo lo necesita cualquiera que agende.
 */
@ApiTags("agenda")
@ApiBearerAuth("service-token")
@RequirePermission("configuracion")
@Controller()
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get("schedule")
  @ApiOperation({ summary: "Horarios de atencion y bloqueos" })
  page(@CurrentUser() user: RequestUser) {
    return this.schedule.page(user.clinicId);
  }

  @RequirePermission("agenda")
  @Get("slots")
  @ApiOperation({ summary: "Huecos libres reales, listos para agendar" })
  slots(@CurrentUser() user: RequestUser, @Query(zodBody(slotQuerySchema)) query: SlotQuery) {
    return this.schedule.findSlots(user.clinicId, query);
  }

  @RequirePermission("agenda")
  @Get("schedule-blocks")
  @ApiOperation({ summary: "Bloqueos de agenda" })
  blocks(@CurrentUser() user: RequestUser) {
    return this.schedule.listBlocks(user.clinicId);
  }

  @Put("professionals/:id/working-hours")
  @ApiOperation({ summary: "Reemplazar la semana de un profesional" })
  setWorkingHours(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(workingHoursSchema)) body: WorkingHoursValues,
  ) {
    return this.schedule.setWorkingHours(user, id, body);
  }

  @Post("schedule-blocks")
  @ApiOperation({ summary: "Bloquear la agenda" })
  createBlock(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(scheduleBlockSchema)) body: ScheduleBlockValues,
  ) {
    return this.schedule.createBlock(user, body);
  }

  @Put("schedule-blocks/:id")
  @ApiOperation({ summary: "Editar un bloqueo" })
  updateBlock(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(scheduleBlockSchema)) body: ScheduleBlockValues,
  ) {
    return this.schedule.updateBlock(user, id, body);
  }

  @Delete("schedule-blocks/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Sacar un bloqueo" })
  async removeBlock(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.schedule.removeBlock(user, id);
  }
}
