import { Module } from "@nestjs/common";
import { RemindersController } from "./reminders.controller";
import { RemindersService } from "./reminders.service";
import { RemindersWorker } from "./reminders.worker";

@Module({
  controllers: [RemindersController],
  providers: [RemindersService, RemindersWorker],
  exports: [RemindersService],
})
export class RemindersModule {}
