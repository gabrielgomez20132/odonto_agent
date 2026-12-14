import { Body, Controller, Get, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { permissionsUpdateSchema, type PermissionsUpdate } from "../../contract";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { PermissionsService } from "./permissions.service";

@ApiTags("permisos")
@ApiBearerAuth("service-token")
@MinRole("admin")
@Controller("permissions")
export class PermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get()
  @ApiOperation({ summary: "Matriz de roles y permisos" })
  get(@CurrentUser() user: RequestUser) {
    return this.permissions.get(user);
  }

  @Put()
  @ApiOperation({ summary: "Guardar la matriz de roles y permisos" })
  update(@CurrentUser() user: RequestUser, @Body(zodBody(permissionsUpdateSchema)) body: PermissionsUpdate) {
    return this.permissions.update(user, body);
  }
}
