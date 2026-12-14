import "./load-env";
import { sql } from "drizzle-orm";
import { getScriptDb } from "./client";

/** Borra el esquema public entero. Solo para desarrollo. */
async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("db:reset no se puede ejecutar en produccion.");
  }
  const { db, pool } = getScriptDb();
  console.log("Borrando el esquema public...");
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`create schema public`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  console.log("Listo. Ahora corre: npm run db:migrate && npm run db:seed");
  await pool.end();
}

main().catch((error) => {
  console.error("Error reseteando la base:", error);
  process.exit(1);
});
