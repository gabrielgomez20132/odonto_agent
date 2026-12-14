import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { AnalyticsService } from "./analytics.service";

const locationQuery = z.object({ locationId: z.string().uuid().optional() });

@ApiTags("analiticas")
@ApiBearerAuth("service-token")
@Controller("analytics")
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get("today")
  @ApiOperation({ summary: "Resumen de turnos de hoy" })
  today(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(locationQuery)) query: { locationId?: string },
  ) {
    return this.analytics.today(user.clinicId, query.locationId);
  }

  @Get("today-agenda")
  @ApiOperation({ summary: "Turnos de hoy en orden" })
  todayAgenda(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(locationQuery)) query: { locationId?: string },
  ) {
    return this.analytics.todayAgenda(user.clinicId, query.locationId);
  }

  // De aca para abajo son numeros de gestion: solo administracion.
  @Get("month")
  @RequirePermission("reportes")
  @ApiOperation({ summary: "Produccion, pacientes nuevos y ausentismo del mes" })
  month(@CurrentUser() user: RequestUser) {
    return this.analytics.month(user.clinicId);
  }

  @Get("production-by-professional")
  @RequirePermission("reportes")
  @ApiOperation({ summary: "Produccion por odontologo en el mes" })
  productionByProfessional(@CurrentUser() user: RequestUser) {
    return this.analytics.productionByProfessional(user.clinicId);
  }

  @Get("top-practices")
  @RequirePermission("reportes")
  @ApiOperation({ summary: "Practicas mas realizadas en los ultimos 6 meses" })
  topPractices(@CurrentUser() user: RequestUser) {
    return this.analytics.topPractices(user.clinicId, 6);
  }

  @Get("monthly-activity")
  @RequirePermission("reportes")
  @ApiOperation({ summary: "Turnos atendidos y perdidos por mes" })
  monthlyActivity(@CurrentUser() user: RequestUser) {
    return this.analytics.monthlyActivity(user.clinicId);
  }

  @Get("recurrence")
  @RequirePermission("reportes")
  @ApiOperation({ summary: "Recurrencia de pacientes" })
  recurrence(@CurrentUser() user: RequestUser) {
    return this.analytics.recurrence(user.clinicId);
  }
}
