import { Module } from "@nestjs/common";
import { ConsentsModule } from "../consents/consents.module";
import { FilesModule } from "../files/files.module";
import { OdontogramModule } from "../odontogram/odontogram.module";
import { RemindersModule } from "../reminders/reminders.module";
import { TreatmentsModule } from "../treatments/treatments.module";
import { ConsentLinkService } from "./consent-link.service";
import { PublicConsentsController, VoiceController } from "./voice.controller";
import { VoiceBus } from "./voice.bus";
import { VoiceService } from "./voice.service";

@Module({
  imports: [OdontogramModule, TreatmentsModule, ConsentsModule, FilesModule, RemindersModule],
  controllers: [VoiceController, PublicConsentsController],
  providers: [VoiceService, VoiceBus, ConsentLinkService],
})
export class VoiceModule {}
