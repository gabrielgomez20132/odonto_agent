import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Pool } from "pg";
import { createDatabase, type Database } from "./client";
import type { AppEnv } from "../config/env";

/** Token de inyeccion de la instancia de Drizzle. */
export const DRIZZLE = "DRIZZLE";

/**
 * Duena del pool de conexiones. Nest la instancia una sola vez y la cierra
 * al apagar el proceso, para no dejar conexiones colgadas en Postgres.
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  readonly db: Database;
  private readonly pool: Pool;

  constructor(config: ConfigService<AppEnv, true>) {
    const created = createDatabase({
      url: config.get("DATABASE_URL", { infer: true }),
      max: config.get("DATABASE_POOL_MAX", { infer: true }),
      logger: config.get("DRIZZLE_LOG", { infer: true }),
    });
    this.db = created.db;
    this.pool = created.pool;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end().catch(() => {});
  }
}

@Global()
@Module({
  providers: [
    DatabaseService,
    {
      provide: DRIZZLE,
      inject: [DatabaseService],
      useFactory: (service: DatabaseService) => service.db,
    },
  ],
  exports: [DRIZZLE, DatabaseService],
})
export class DatabaseModule {}

/** Azucar para inyectar la base en un service: `constructor(@InjectDb() db: Database)`. */
export const InjectDb = () => Inject(DRIZZLE);
