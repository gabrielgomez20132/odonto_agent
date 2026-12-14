import "./load-env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getScriptDb } from "./client";
import { migrationsFolder } from "./paths";

async function main() {
  const { db, pool } = getScriptDb();
  const folder = migrationsFolder();

  console.log(`Aplicando migraciones desde ${folder}...`);
  await migrate(db, { migrationsFolder: folder });
  console.log("Migraciones aplicadas.");

  await pool.end();
}

main().catch((error) => {
  console.error("Error aplicando migraciones:", error);
  process.exit(1);
});
