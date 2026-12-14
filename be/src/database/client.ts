import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index";

export type Database = NodePgDatabase<typeof schema>;

/**
 * Crea el pool y la instancia de Drizzle. Nest la administra como provider
 * singleton (ver database.module.ts); los scripts de CLI usan `getScriptDb`.
 */
export function createDatabase(options: { url: string; max?: number; logger?: boolean }): {
  db: Database;
  pool: Pool;
} {
  const pool = new Pool({
    connectionString: options.url,
    max: options.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  const db = drizzle(pool, {
    schema,
    casing: "snake_case",
    logger: options.logger ?? false,
  }) as Database;

  return { db, pool };
}

/** Atajo para los scripts de linea de comandos (migrate, seed, reset). */
export function getScriptDb(): { db: Database; pool: Pool } {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Falta DATABASE_URL. Copia .env.example a .env en la raiz del repo y levanta la base con: npm run db:up",
    );
  }
  return createDatabase({ url });
}

export { schema };
