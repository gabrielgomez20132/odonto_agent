import {
  type ArgumentsHost,
  Catch, 
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";

/**
 * Respuesta de error uniforme. Los errores inesperados no se filtran al
 * cliente: se loguean completos y afuera sale un mensaje generico, porque un
 * stack de Postgres puede revelar estructura de la base.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("Http");

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();

      response.status(status).json(
        typeof payload === "string"
          ? { statusCode: status, error: exception.name, message: payload }
          : payload,
      );
      return;
    }

    // Violacion de unicidad de Postgres: es culpa del cliente, no del servidor.
    if (isUniqueViolation(exception)) {
      response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        error: "Conflict",
        message: "Ya existe un registro con esos datos.",
      });
      return;
    }

    this.logger.error(`${request.method} ${request.url}`, exception as Error);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: "InternalServerError",
      message: "Ocurrio un error inesperado.",
    });
  }
}

/**
 * Drizzle envuelve el error de pg en un DrizzleQueryError, asi que el codigo
 * 23505 (violacion de unicidad) aparece varios niveles abajo, en la cadena de
 * causas. Sin recorrerla, un documento duplicado saldria como error 500.
 */
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;

  for (let depth = 0; depth < 5 && current; depth++) {
    if (typeof current === "object" && "code" in current && (current as { code?: string }).code === "23505") {
      return true;
    }
    current = typeof current === "object" && "cause" in current ? (current as { cause?: unknown }).cause : null;
  }

  return false;
}
