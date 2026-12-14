import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { RequestUser } from "../../common/types";
import { ClinicService } from "./clinic.service";

@ApiTags("clinica")
@ApiBearerAuth("service-token")
@Controller("clinic")
export class ClinicController {
  constructor(private readonly clinic: ClinicService) {}

  @Get("context")
  @ApiOperation({ summary: "Clinica, sedes, sillones, profesionales y practicas" })
  getContext(@CurrentUser() user: RequestUser) {
    return this.clinic.getContext(user.clinicId);
  }
}
