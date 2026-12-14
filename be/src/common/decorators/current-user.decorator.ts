import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import type { RequestUser } from "../types";

/** Inyecta el usuario que viene en el token verificado. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): RequestUser => {
  const request = context.switchToHttp().getRequest<Request & { user?: RequestUser }>();
  if (!request.user) {
    throw new Error("CurrentUser se uso en un endpoint sin JwtAuthGuard.");
  }
  return request.user;
});
