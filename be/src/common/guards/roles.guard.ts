import { CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { hasRole, type RequestUser, type UserRole } from "../types";

/** Corta el request si el usuario no llega al rol minimo del endpoint. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const minimum = this.reflector.getAllAndOverride<UserRole | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!minimum) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
    if (!request.user) return false;

    if (!hasRole(request.user, minimum)) {
      throw new ForbiddenException("No tenes permisos para esta operacion.");
    }
    return true;
  }
}
