import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Los scripts corren de dos formas: con tsx desde `src/` en desarrollo y con
 * node desde `dist/` dentro del contenedor. La profundidad de `__dirname`
 * cambia entre las dos, asi que en vez de contar carpetas buscamos el archivo
 * que estamos esperando.
 */
function firstExisting(candidates: string[], marker: string): string | null {
  return candidates.find((candidate) => existsSync(path.join(candidate, marker))) ?? null;
}

/** Carpeta con las migraciones SQL generadas por drizzle-kit. */
export function migrationsFolder(): string {
  const found = firstExisting(
    [
      path.resolve(__dirname, "..", "..", "drizzle"),
      path.resolve(__dirname, "..", "..", "..", "drizzle"),
      path.resolve(process.cwd(), "be", "drizzle"),
      path.resolve(process.cwd(), "drizzle"),
    ],
    path.join("meta", "_journal.json"),
  );

  if (!found) {
    throw new Error(
      "No encontramos la carpeta de migraciones. Genera una con: npm run db:generate",
    );
  }

  return found;
}

/** .env de la raiz del monorepo, si existe (en Docker las variables ya vienen del entorno). */
export function rootEnvFile(): string | null {
  const found = firstExisting(
    [
      path.resolve(__dirname, "..", "..", ".."),
      path.resolve(__dirname, "..", "..", "..", ".."),
      process.cwd(),
      path.resolve(process.cwd(), ".."),
    ],
    ".env",
  );

  return found ? path.join(found, ".env") : null;
}
