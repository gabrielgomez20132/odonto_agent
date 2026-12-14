import {
  CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { jwtVerify } from "jose";
import { z } from "zod";
import type { AppEnv } from "../../config/env";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import type { RequestUser } from "../types";

const claimsSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(["owner", "admin", "odontologo", "asistente", "recepcion"]),
  clinicId: z.string().uuid(),
  professionalId: z.string().uuid().nullable().optional(),
});

/**
 * Verifica el token de servicio que firma fe/ con SERVICE_JWT_SECRET.
 * El token es de vida corta y se firma por request, asi que no hace falta
 * revocarlo: si el usuario pierde la sesion en fe/, deja de firmarse.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly secret: Uint8Array;
  private readonly issuer: string;
  private readonly audience: string;

  constructor(
    private readonly reflector: Reflector,
    config: ConfigService<AppEnv, true>,
  ) {
    this.secret = new TextEncoder().encode(config.get("SERVICE_JWT_SECRET", { infer: true }));
    this.issuer = config.get("SERVICE_JWT_ISSUER", { infer: true });
    this.audience = config.get("SERVICE_JWT_AUDIENCE", { infer: true });
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    const header = request.headers.authorization;

    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedException("Falta el token de servicio.");
    }

    try {
      const { payload } = await jwtVerify(header.slice(7), this.secret, {
        issuer: this.issuer,
        audience: this.audience,
      });

      const claims = claimsSchema.parse(payload);
      request.user = {
        id: claims.sub,
        email: claims.email,
        role: claims.role,
        clinicId: claims.clinicId,
        professionalId: claims.professionalId ?? null,
      };
      return true;
    } catch {
      throw new UnauthorizedException("Token invalido o vencido.");
    }
  }
}
