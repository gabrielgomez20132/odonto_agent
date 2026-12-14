import { BadRequestException, Injectable, type PipeTransform } from "@nestjs/common";
import type { ZodType } from "zod";

/**
 * Valida body, query o params con un schema Zod del contrato.
 * Devuelve 400 con los errores por campo, en el mismo formato que espera el
 * formulario de fe/, asi el frontend los pinta sin traducir nada.
 */
@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_";
      (fieldErrors[key] ??= []).push(issue.message);
    }

    throw new BadRequestException({
      statusCode: 400,
      error: "ValidationError",
      message: "Revisa los datos enviados.",
      fieldErrors,
    });
  }
}

/** Azucar: `@Body(zodBody(patientSchema)) body: PatientValues`. */
export function zodBody<T>(schema: ZodType<T>): ZodValidationPipe<T> {
  return new ZodValidationPipe(schema);
}
