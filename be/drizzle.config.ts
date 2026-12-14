import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import path from "node:path";

// drizzle-kit siempre corre desde be/, asi que el .env de la raiz esta un nivel arriba.
config({ path: path.resolve(process.cwd(), "..", ".env") });

export default defineConfig({
  schema: "./src/database/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://odonto:odonto@localhost:5432/odonto",
  },
  verbose: true,
  strict: true,
  casing: "snake_case",
});
