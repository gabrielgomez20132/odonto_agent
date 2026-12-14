import { Module } from "@nestjs/common";
import { CalendarModule } from "../calendar/calendar.module";
import { RemindersModule } from "../reminders/reminders.module";
import { ScheduleModule } from "../schedule/schedule.module";
import { AppointmentsController } from "./appointments.controller";
import { AppointmentsService } from "./appointments.service";

@Module({
  imports: [CalendarModule, RemindersModule, ScheduleModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
