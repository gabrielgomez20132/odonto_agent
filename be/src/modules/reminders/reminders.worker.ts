import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { RemindersService } from "./reminders.service";

/**
 * Worker de envio. Cada tanto toma los recordatorios que ya vencieron y los
 * manda.
 *
 * Vive dentro del proceso de la API por la misma razon que el de calendario:
 * un consultorio manda decenas de mensajes por dia, no miles. La cola esta en
 * la base, asi que si algun dia hace falta escalarlo se puede mudar sin tocar
 * el resto.
 */
@Injectable()
export class RemindersWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemindersWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly reminders: RemindersService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>("REMINDERS_WORKER_ENABLED") === "false") {
      this.logger.log("Worker de recordatorios apagado (REMINDERS_WORKER_ENABLED=false).");
      return;
    }

    const seconds = Number(this.config.get<string>("REMINDERS_WORKER_INTERVAL_SEC") ?? 60);
    const interval = Number.isFinite(seconds) && seconds >= 10 ? seconds : 60;

    this.timer = setInterval(() => void this.tick(), interval * 1000);
    this.timer.unref?.();
    this.logger.log(`Worker de recordatorios activo cada ${interval}s.`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const result = await this.reminders.process({ limit: 50 });
      if (result.processed > 0) {
        this.logger.log(
          `Recordatorios: ${result.sent} enviados, ${result.failed} con error de ${result.processed} (driver ${result.driver}).`,
        );
      }
    } catch (error) {
      this.logger.error(`El worker de recordatorios fallo: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
