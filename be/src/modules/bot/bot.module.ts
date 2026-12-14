import { Module } from "@nestjs/common";
import { AppointmentsModule } from "../appointments/appointments.module";
import { PatientsModule } from "../patients/patients.module";
import { RemindersModule } from "../reminders/reminders.module";
import { ScheduleModule } from "../schedule/schedule.module";
import { BotController } from "./bot.controller";
import { WebhookController } from "./webhook.controller";
import { BotService } from "./bot.service";

@Module({
  imports: [AppointmentsModule, PatientsModule, RemindersModule, ScheduleModule],
  controllers: [BotController, WebhookController],
  providers: [BotService],
  exports: [BotService],
})
export class BotModule {}
