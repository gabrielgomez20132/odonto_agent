import { Module } from "@nestjs/common";
import { CalendarController } from "./calendar.controller";
import { CalendarService } from "./calendar.service";
import { CalendarWorker } from "./calendar.worker";

@Module({
  controllers: [CalendarController],
  providers: [CalendarService, CalendarWorker],
  exports: [CalendarService],
})
export class CalendarModule {}
