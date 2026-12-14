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
  calendarAccountUpdateSchema,
  calendarConnectSchema,
  type CalendarAccountUpdateValues,
  type CalendarConnectValues,
} from "../../contract";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { CalendarService } from "./calendar.service";

const queueQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

@ApiTags("calendario")
@ApiBearerAuth("service-token")
@Controller("calendar")
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @Get("status")
  @ApiOperation({ summary: "Driver configurado y calendarios conectados" })
  status(@CurrentUser() user: RequestUser) {
    return this.calendar.status(user);
  }

  @Get("accounts")
  @ApiOperation({ summary: "Calendarios conectados (un odontologo ve solo el suyo)" })
  accounts(@CurrentUser() user: RequestUser) {
    return this.calendar.accounts(user);
  }

  @Post("accounts")
  @ApiOperation({ summary: "Conectar o reconectar el calendario de un profesional" })
  connect(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(calendarConnectSchema)) body: CalendarConnectValues,
  ) {
    return this.calendar.connect(user, body);
  }

  @Patch("accounts/:id")
  @ApiOperation({ summary: "Pausar, cambiar el calendario destino o la privacidad" })
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(calendarAccountUpdateSchema)) body: CalendarAccountUpdateValues,
  ) {
    return this.calendar.update(user, id, body);
  }

  @Delete("accounts/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Desconectar y borrar del calendario los turnos publicados" })
  async disconnect(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.calendar.disconnect(user, id);
  }

  @Post("accounts/:id/resync")
  @ApiOperation({ summary: "Volver a publicar la agenda futura del profesional" })
  resync(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.calendar.resync(user, id);
  }

  @Get("queue")
  @ApiOperation({ summary: "Cola de sincronizacion" })
  queue(@CurrentUser() user: RequestUser, @Query(zodBody(queueQuery)) query: { limit: number }) {
    return this.calendar.queue(user, query.limit);
  }

  @Post("sync")
  @ApiOperation({ summary: "Correr la cola ahora sin esperar al worker" })
  sync(@CurrentUser() user: RequestUser) {
    return this.calendar.sync(user);
  }

  @Post("retry")
  @ApiOperation({ summary: "Reencolar lo que quedo fallido" })
  retry(@CurrentUser() user: RequestUser) {
    return this.calendar.retryFailed(user);
  }
}
