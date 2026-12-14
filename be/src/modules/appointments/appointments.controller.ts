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
import {
  agendaQuerySchema,
  appointmentSchema,
  appointmentStatusSchema,
  type AgendaQuery,
  type AppointmentStatus,
  type AppointmentValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { AppointmentsService } from "./appointments.service";

@ApiTags("turnos")
@ApiBearerAuth("service-token")
@RequirePermission("agenda")
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @ApiOperation({ summary: "Turnos de un rango, con filtros de agenda" })
  list(@CurrentUser() user: RequestUser, @Query(zodBody(agendaQuerySchema)) query: AgendaQuery) {
    return this.appointments.list(user.clinicId, query);
  }

  @Post()
  @ApiOperation({ summary: "Agendar un turno (409 si se superpone y no se fuerza)" })
  create(@CurrentUser() user: RequestUser, @Body(zodBody(appointmentSchema)) body: AppointmentValues) {
    return this.appointments.save(user, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Editar un turno" })
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(appointmentSchema)) body: AppointmentValues,
  ) {
    return this.appointments.save(user, { ...body, id });
  }

  @Patch(":id/status")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Cambiar el estado del turno" })
  async changeStatus(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(appointmentStatusSchema)) body: { status: AppointmentStatus; reason?: string },
  ) {
    await this.appointments.changeStatus(user, id, body.status, body.reason);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Eliminar un turno" })
  async remove(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.appointments.remove(user, id);
  }
}
