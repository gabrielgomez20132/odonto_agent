import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  MessageEvent,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Sse,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { Observable } from "rxjs";
import {
  consentSignSchema,
  voiceRequestSchema,
  voiceStatusSchema,
  type ConsentSignValues,
  type VoiceRequestValues,
  type VoiceStatusValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { ConsentLinkService } from "./consent-link.service";
import { screenKey, VoiceBus } from "./voice.bus";
import { VoiceService } from "./voice.service";

/**
 * Asistente por voz. El reconocimiento de la voz pasa en el navegador; aca
 * llega el texto ya transcripto, se interpreta y se ejecuta con los mismos
 * servicios que usa el resto de la aplicacion.
 */
@ApiTags("voz")
@ApiBearerAuth("service-token")
@RequirePermission("voz")
@Controller("voice")
export class VoiceController {
  constructor(
    private readonly voice: VoiceService,
    private readonly bus: VoiceBus,
  ) {}

  @Post("command")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Interpretar y ejecutar lo que dijo el odontólogo" })
  command(@CurrentUser() user: RequestUser, @Body(zodBody(voiceRequestSchema)) body: VoiceRequestValues) {
    return this.voice.command(user, body);
  }

  @Post("status")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Avisar a la pantalla que se está escuchando o procesando" })
  status(@CurrentUser() user: RequestUser, @Body(zodBody(voiceStatusSchema)) body: VoiceStatusValues) {
    this.voice.publishStatus(user.clinicId, body);
  }

  @Get("screen")
  @ApiOperation({ summary: "Qué está mostrando la pantalla del consultorio ahora" })
  screen(@CurrentUser() user: RequestUser, @Query("locationId", new ParseUUIDPipe({ optional: true })) locationId?: string) {
    return this.voice.currentScene(user.clinicId, locationId ?? null);
  }

  /** Eventos para la TV: la escena actual al conectarse y cada cambio despues. */
  @Sse("screen/stream")
  @ApiOperation({ summary: "Pantalla del consultorio en tiempo real (SSE)" })
  stream(
    @CurrentUser() user: RequestUser,
    @Query("locationId", new ParseUUIDPipe({ optional: true })) locationId?: string,
  ): Observable<MessageEvent> {
    const key = screenKey(user.clinicId, locationId);
    return new Observable<MessageEvent>((subscriber) => {
      subscriber.next({ data: this.bus.get(key) });
      const off = this.bus.subscribe(key, (scene) => subscriber.next({ data: scene }));
      // Algunos proxies cortan las conexiones mudas; un latido cada 20 s las mantiene.
      const heartbeat = setInterval(() => subscriber.next({ type: "ping", data: "" }), 20_000);
      return () => {
        off();
        clearInterval(heartbeat);
      };
    });
  }
}

/**
 * La firma desde el celular del paciente. Es publica a proposito: el paciente
 * no tiene usuario. La puerta es el token del QR, que es al azar, vence y
 * sirve una sola vez.
 */
@ApiTags("voz")
@Controller("public/consents")
export class PublicConsentsController {
  constructor(private readonly links: ConsentLinkService) {}

  @Public()
  @Get(":token")
  @ApiOperation({ summary: "El consentimiento que abre el paciente desde el QR" })
  view(@Param("token") token: string) {
    return this.links.view(token);
  }

  @Public()
  @Post(":token/sign")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Firmar desde el celular del paciente" })
  sign(
    @Param("token") token: string,
    @Body(zodBody(consentSignSchema)) body: ConsentSignValues,
    @Req() request: Request,
    @Headers("x-client-ip") clientIp?: string,
    @Headers("x-client-user-agent") clientAgent?: string,
  ) {
    return this.links.sign(token, body, {
      ip: clientIp?.slice(0, 64) ?? request.ip ?? null,
      userAgent: clientAgent?.slice(0, 400) ?? request.get("user-agent") ?? null,
    });
  }
}
