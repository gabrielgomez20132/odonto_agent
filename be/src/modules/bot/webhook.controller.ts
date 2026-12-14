import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import { ApiExcludeController, ApiOperation } from "@nestjs/swagger";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { Public } from "../../common/decorators/public.decorator";
import { RemindersService } from "../reminders/reminders.service";
import { BotService } from "./bot.service";

/**
 * La unica puerta por la que entra WhatsApp. Meta solo acepta una URL de
 * callback por aplicacion, asi que este controlador reparte: lo que es
 * respuesta a un recordatorio sigue el camino de siempre, y todo lo demas se
 * lo lleva el asistente.
 */
@ApiExcludeController()
@Controller("reminders")
export class WebhookController {
  constructor(
    private readonly reminders: RemindersService,
    private readonly bot: BotService,
  ) {}

  /**
   * Verificacion inicial de Meta: contesta el `challenge` si el token coincide.
   * Es publico porque lo llama Meta, no la app.
   */
  @Public()
  @Get("webhook")
  @ApiOperation({ summary: "Verificacion del webhook (la llama el proveedor)" })
  verifyWebhook(
    @Query("hub.mode") mode: string,
    @Query("hub.verify_token") token: string,
    @Query("hub.challenge") challenge: string,
  ) {
    const expected = this.reminders.webhookVerifyToken;
    if (!expected || mode !== "subscribe" || token !== expected) {
      throw new ForbiddenException("Token de verificacion invalido.");
    }
    return challenge;
  }

  /**
   * Estados de entrega, respuestas a los recordatorios y mensajes sueltos.
   *
   * Se valida la firma HMAC que manda Meta contra el secreto de la app: sin
   * eso, cualquiera que conozca la URL podria cancelar turnos ajenos. Si no hay
   * secreto configurado el webhook se rechaza, en vez de aceptar cualquier cosa.
   */
  @Public()
  @Post("webhook")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Estados, respuestas y mensajes al asistente" })
  async webhook(
    @Req() request: Request & { rawBody?: Buffer },
    @Body() body: unknown,
    @Headers("x-hub-signature-256") signature?: string,
  ) {
    const secret = this.reminders.webhookAppSecret;
    if (!secret) {
      throw new ForbiddenException(
        "El webhook esta sin configurar: falta WHATSAPP_APP_SECRET para validar la firma.",
      );
    }

    const raw = request.rawBody ?? Buffer.from(JSON.stringify(body ?? {}), "utf8");
    if (!validSignature(raw, signature, secret)) {
      throw new ForbiddenException("Firma invalida.");
    }

    const resultado = await this.reminders.handleWebhook(body);

    let atendidos = 0;
    for (const mensaje of resultado.unhandled) {
      if (await this.bot.handleFromWhatsApp(mensaje.from, mensaje.text)) atendidos++;
    }

    return { statuses: resultado.statuses, replies: resultado.replies, bot: atendidos };
  }
}

/** Comparacion en tiempo constante: una firma no se compara con ===. */
function validSignature(raw: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature?.startsWith("sha256=")) return false;

  const expected = createHmac("sha256", secret).update(raw).digest();
  let received: Buffer;
  try {
    received = Buffer.from(signature.slice(7), "hex");
  } catch {
    return false;
  }

  return received.length === expected.length && timingSafeEqual(received, expected);
}
