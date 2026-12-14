import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { RequestUser } from "../../common/types";
import { ClinicService } from "./clinic.service";
import { PermissionsService } from "../permissions/permissions.service";

@ApiTags("clinica")
@ApiBearerAuth("service-token")
@Controller("clinic")
export class ClinicController {
  constructor(
    private readonly clinic: ClinicService,
    private readonly permissions: PermissionsService,
  ) {}

  @Get("context")
  @ApiOperation({ summary: "Clinica, sedes, sillones, profesionales y practicas" })
  async getContext(@CurrentUser() user: RequestUser) {
    const [context, permissions] = await Promise.all([
      this.clinic.getContext(user.clinicId),
      this.permissions.forUser(user),
    ]);
    // Los permisos del rol viajan con el contexto: fe/ arma el menu con esto.
    return { ...context, permissions };
  }
}
