import { CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import type { AppEnv } from "../../config/env";

/**
 * Puerta para los endpoints que fe/ llama antes de tener un usuario (el login).
 * Comparte el mismo secreto que los tokens y se compara en tiempo constante
 * para no filtrar informacion por el tiempo de respuesta.
 */
@Injectable()
export class ServiceKeyGuard implements CanActivate {
  private readonly key: Buffer;

  constructor(config: ConfigService<AppEnv, true>) {
    this.key = Buffer.from(config.get("SERVICE_JWT_SECRET", { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const header = request.headers["x-service-key"];
    const provided = Buffer.from(typeof header === "string" ? header : "");

    if (provided.length !== this.key.length || !timingSafeEqual(provided, this.key)) {
      throw new UnauthorizedException("Clave de servicio invalida.");
    }
    return true;
  }
}
