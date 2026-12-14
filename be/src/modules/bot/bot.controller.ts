import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  botHandoffSchema,
  botIncomingSchema,
  botReplySchema,
  type BotHandoffValues,
  type BotIncomingValues,
  type BotReplyValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { BotService } from "./bot.service";

/**
 * El asistente de WhatsApp visto desde adentro del consultorio: leer las
 * charlas, tomar una y probar el bot sin numero de WhatsApp.
 */
@ApiTags("asistente")
@ApiBearerAuth("service-token")
@RequirePermission("asistente")
@Controller("bot")
export class BotController {
  constructor(private readonly bot: BotService) {}

  @Get("status")
  @ApiOperation({ summary: "Conversaciones y como esta configurado el asistente" })
  status(@CurrentUser() user: RequestUser) {
    return this.bot.status(user.clinicId);
  }

  /**
   * Simulador: entra por la misma puerta que WhatsApp pero sin mandar nada
   * afuera, para poder probar el circuito completo.
   */
  @Post("simulate")
  @ApiOperation({ summary: "Mandarle un mensaje al bot como si fueras el paciente" })
  simulate(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(botIncomingSchema)) body: BotIncomingValues,
  ) {
    return this.bot.handleIncoming(user.clinicId, body.phone, body.text, { send: false });
  }

  @MinRole("admin")
  @Put("conversations/:id/handoff")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Tomar la conversacion o devolversela al bot" })
  async handoff(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(botHandoffSchema)) body: BotHandoffValues,
  ) {
    await this.bot.setHandoff(user.clinicId, id, body.handoff);
  }

  @Post("conversations/:id/reply")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Contestarle al paciente a mano" })
  async reply(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(botReplySchema)) body: BotReplyValues,
  ) {
    await this.bot.replyAsHuman(user.clinicId, id, body.text);
  }
}
