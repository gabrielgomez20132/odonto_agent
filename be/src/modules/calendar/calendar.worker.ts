import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CalendarService } from "./calendar.service";

/**
 * Worker de sincronizacion. Cada tanto toma lo que quedo pendiente en la cola
 * y lo publica afuera.
 *
 * Es un intervalo dentro del proceso de la API y no un servicio aparte porque
 * un consultorio mueve decenas de turnos por dia, no miles: sumar una cola
 * externa seria complejidad sin beneficio. Si algun dia hace falta, la cola ya
 * vive en la base y el worker se puede mudar sin tocar el resto.
 *
 * En los tests y en los scripts se apaga con CALENDAR_WORKER_ENABLED=false, y
 * la sincronizacion se dispara a mano con POST /calendar/sync.
 */
@Injectable()
export class CalendarWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CalendarWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly calendar: CalendarService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>("CALENDAR_WORKER_ENABLED") === "false") {
      this.logger.log("Worker de calendario apagado (CALENDAR_WORKER_ENABLED=false).");
      return;
    }

    const seconds = Number(this.config.get<string>("CALENDAR_WORKER_INTERVAL_SEC") ?? 60);
    const interval = Number.isFinite(seconds) && seconds >= 10 ? seconds : 60;

    this.timer = setInterval(() => void this.tick(), interval * 1000);
    // No mantiene el proceso vivo por si solo.
    this.timer.unref?.();
    this.logger.log(`Worker de calendario activo cada ${interval}s.`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Una pasada. Si la anterior sigue corriendo, esta se saltea. */
  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      const result = await this.calendar.process({ limit: 50 });
      if (result.processed > 0) {
        this.logger.log(
          `Calendario: ${result.ok} ok, ${result.failed} con error de ${result.processed} (driver ${result.driver}).`,
        );
      }
    } catch (error) {
      this.logger.error(`El worker de calendario fallo: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
