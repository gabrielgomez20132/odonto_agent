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
  reminderTemplateSchema,
  reminderTemplateUpdateSchema,
  reminderTestSchema,
  type ReminderTemplateUpdateValues,
  type ReminderTemplateValues,
  type ReminderTestValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { RemindersService } from "./reminders.service";

const queueQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(60),
});

@ApiTags("recordatorios")
@ApiBearerAuth("service-token")
@RequirePermission("recordatorios")
@Controller("reminders")
export class RemindersController {
  constructor(private readonly reminders: RemindersService) {}

  /* --- Estado y plantillas ------------------------------------------ */

  @Get("status")
  @ApiOperation({ summary: "Driver configurado y resumen de la cola" })
  status(@CurrentUser() user: RequestUser) {
    return this.reminders.status(user.clinicId);
  }

  @Get("templates")
  @ApiOperation({ summary: "Plantillas de recordatorio de la clinica" })
  templates(@CurrentUser() user: RequestUser) {
    return this.reminders.templates(user.clinicId);
  }

  @Post("templates")
  @MinRole("admin")
  @ApiOperation({ summary: "Crear una plantilla" })
  createTemplate(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(reminderTemplateSchema)) body: ReminderTemplateValues,
  ) {
    return this.reminders.createTemplate(user, body);
  }

  @Patch("templates/:id")
  @MinRole("admin")
  @ApiOperation({ summary: "Editar una plantilla" })
  updateTemplate(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(reminderTemplateUpdateSchema)) body: ReminderTemplateUpdateValues,
  ) {
    return this.reminders.updateTemplate(user, id, body);
  }

  @Delete("templates/:id")
  @MinRole("admin")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una plantilla que nunca se uso" })
  async removeTemplate(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.reminders.removeTemplate(user, id);
  }

  /* --- Cola ---------------------------------------------------------- */

  @Get()
  @ApiOperation({ summary: "Cola de recordatorios encolados y enviados" })
  queue(@CurrentUser() user: RequestUser, @Query(zodBody(queueQuery)) query: { limit: number }) {
    return this.reminders.queue(user.clinicId, query.limit);
  }

  @Post("send")
  @ApiOperation({ summary: "Mandar ahora lo que ya vencio, sin esperar al worker" })
  send(@CurrentUser() user: RequestUser) {
    return this.reminders.sendNow(user);
  }

  @Post("test")
  @MinRole("admin")
  @ApiOperation({ summary: "Mensaje de prueba para verificar la configuracion" })
  test(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(reminderTestSchema)) body: ReminderTestValues,
  ) {
    return this.reminders.test(user, body);
  }

  @Post(":id/cancel")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Dar de baja un recordatorio pendiente" })
  async cancel(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.reminders.cancel(user, id);
  }

  @Post(":id/retry")
  @ApiOperation({ summary: "Volver a encolar un recordatorio" })
  retryOne(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.reminders.retry(user, id);
  }

  @Post("retry")
  @ApiOperation({ summary: "Volver a encolar todo lo fallido" })
  retryFailed(@CurrentUser() user: RequestUser) {
    return this.reminders.retry(user);
  }
}
