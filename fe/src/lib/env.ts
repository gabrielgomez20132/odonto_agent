import { z } from "zod";

/**
 * Variables de entorno del frontend, validadas la primera vez que se leen.
 * Si falta algo la app falla con un mensaje claro en vez de romper en runtime.
 */
const serverSchema = z.object({
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET debe tener al menos 16 caracteres"),
  AUTH_URL: z.string().url().optional(),

  /** Base de la API REST que expone be/. */
  API_URL: z.string().url("API_URL tiene que ser una URL absoluta").default("http://localhost:4000/api/v1"),

  /** Secreto compartido con be/ para firmar el token de servicio. */
  SERVICE_JWT_SECRET: z.string().min(32, "SERVICE_JWT_SECRET debe tener al menos 32 caracteres"),
  SERVICE_JWT_ISSUER: z.string().default("odonto-fe"),
  SERVICE_JWT_AUDIENCE: z.string().default("odonto-be"),

  /**
   * Credenciales de Google para conectar el calendario de cada profesional.
   * Si faltan, la pantalla ofrece conectar en modo simulado.
   */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;

  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuracion de entorno invalida:\n${detail}\n\nRevisa el archivo .env en la raiz del repo.`);
  }

  cached = parsed.data;
  return cached;
}
