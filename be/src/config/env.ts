import { z } from "zod";

/**
 * Configuracion del servidor, validada al arrancar. Si falta algo el proceso
 * no levanta: es preferible a descubrirlo con una consulta fallando en
 * produccion.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  DATABASE_URL: z.string().min(1, "Falta DATABASE_URL"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /**
   * Secreto con el que fe/ firma el token de servicio y be/ lo verifica.
   * Tiene que ser el mismo valor en los dos procesos.
   */
  SERVICE_JWT_SECRET: z.string().min(32, "SERVICE_JWT_SECRET debe tener al menos 32 caracteres"),
  SERVICE_JWT_ISSUER: z.string().default("odonto-fe"),
  SERVICE_JWT_AUDIENCE: z.string().default("odonto-be"),

  /**
   * Direccion de la web tal como la abre el celular del paciente. Va en el
   * codigo QR del consentimiento: "localhost" no sirve, tiene que ser una
   * direccion que el celular alcance (la IP de la PC en la red del consultorio
   * o el dominio publico).
   */
  PUBLIC_APP_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),

  /** Origenes permitidos por CORS, separados por coma. */
  CORS_ORIGINS: z.string().default("http://localhost:3000"),

  /** Publicar la documentacion en /docs. Conviene apagarla en produccion. */
  SWAGGER_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== "false"),

  /**
   * Clave para cifrar los secretos de terceros que guarda el sistema (hoy los
   * tokens de Google Calendar). Sin ella no se pueden conectar calendarios.
   */
  ENCRYPTION_KEY: z.string().min(32, "ENCRYPTION_KEY debe tener al menos 32 caracteres").optional(),

  /** Sincronizacion de turnos con el calendario del profesional. */
  CALENDAR_DRIVER: z.enum(["google", "simulado"]).default("simulado"),
  CALENDAR_WORKER_ENABLED: z.string().optional(),
  CALENDAR_WORKER_INTERVAL_SEC: z.coerce.number().int().min(10).max(3600).default(60),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  /** Envio de recordatorios al celular del paciente. */
  REMINDERS_DRIVER: z.enum(["whatsapp", "simulado"]).default("simulado"),
  REMINDERS_WORKER_ENABLED: z.string().optional(),
  REMINDERS_WORKER_INTERVAL_SEC: z.coerce.number().int().min(10).max(3600).default(60),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  /** Secreto de la app de Meta: valida la firma del webhook. */
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),

  /** Donde se guardan los PDF firmados y, mas adelante, las imagenes. */
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage"),

  DRIZZLE_LOG: z
    .string()
    .optional()
    .transform((v) => v === "true"),
});

export type AppEnv = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configuracion invalida del servidor:\n${detail}\n\nRevisa el .env de la raiz del repo.`);
  }
  return parsed.data;
}

export const ENV = "ENV";
