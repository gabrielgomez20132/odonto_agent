import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { PermissionModule } from "../../contract";
import { PERMISSION_KEY } from "../../common/decorators/permission.decorator";
import type { RequestUser } from "../../common/types";
import { PermissionsService } from "./permissions.service";

/** Aplica la matriz de Roles y permisos a cada endpoint marcado con una seccion. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const module = this.reflector.getAllAndOverride<PermissionModule | undefined>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!module) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    if (!request.user) return false;

    const reading = request.method === "GET" || request.method === "HEAD";
    await this.permissions.assert(request.user, module, reading ? "ver" : "editar");
    return true;
  }
}
