import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { loadEnv } from "./config/env";
import { DatabaseModule } from "./database/database.module";
import { StorageModule } from "./storage/storage.module";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { AuthModule } from "./modules/auth/auth.module";
import { ClinicModule } from "./modules/clinic/clinic.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { OrgModule } from "./modules/org/org.module";
import { UsersModule } from "./modules/users/users.module";
import { ScheduleModule } from "./modules/schedule/schedule.module";
import { CashModule } from "./modules/cash/cash.module";
import { BotModule } from "./modules/bot/bot.module";
import { PatientsModule } from "./modules/patients/patients.module";
import { AppointmentsModule } from "./modules/appointments/appointments.module";
import { OdontogramModule } from "./modules/odontogram/odontogram.module";
import { TreatmentsModule } from "./modules/treatments/treatments.module";
import { ConsentsModule } from "./modules/consents/consents.module";
import { CalendarModule } from "./modules/calendar/calendar.module";
import { RemindersModule } from "./modules/reminders/reminders.module";
import { FilesModule } from "./modules/files/files.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";
import { VoiceModule } from "./modules/voice/voice.module";
import { PermissionsModule } from "./modules/permissions/permissions.module";
import { PermissionsGuard } from "./modules/permissions/permissions.guard";
import { HealthController } from "./modules/health/health.controller";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: loadEnv, cache: true }),
    DatabaseModule,
    StorageModule,
    AuthModule,
    ClinicModule,
    CatalogModule,
    OrgModule,
    UsersModule,
    ScheduleModule,
    CashModule,
    BotModule,
    PatientsModule,
    AppointmentsModule,
    OdontogramModule,
    TreatmentsModule,
    ConsentsModule,
    CalendarModule,
    RemindersModule,
    FilesModule,
    AnalyticsModule,
    VoiceModule,
    PermissionsModule,
  ],
  controllers: [HealthController],
  providers: [
    // Todo endpoint exige token salvo que se marque con @Public().
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
  ],
})
export class AppModule {}
