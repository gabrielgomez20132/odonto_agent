import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  chairSchema,
  chairUpdateSchema,
  clinicUpdateSchema,
  locationSchema,
  locationUpdateSchema,
  professionalSchema,
  professionalUpdateSchema,
  type ChairUpdateValues,
  type ChairValues,
  type ClinicUpdateValues,
  type LocationUpdateValues,
  type LocationValues,
  type ProfessionalUpdateValues,
  type ProfessionalValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { OrgService } from "./org.service";

/** Todo lo de acá es configuracion del consultorio: solo administracion. */
@ApiTags("organizacion")
@ApiBearerAuth("service-token")
@RequirePermission("configuracion")
@Controller()
export class OrgController {
  constructor(private readonly org: OrgService) {}

  @Get("org/settings")
  @ApiOperation({ summary: "Consultorio, sedes, sillones y profesionales" })
  settings(@CurrentUser() user: RequestUser) {
    return this.org.settings(user.clinicId);
  }

  @Put("org/clinic")
  @ApiOperation({ summary: "Datos del consultorio y preferencias de agenda" })
  updateClinic(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(clinicUpdateSchema)) body: ClinicUpdateValues,
  ) {
    return this.org.updateClinic(user, body);
  }

  /* --- Sedes --------------------------------------------------------- */

  @Get("locations")
  @ApiOperation({ summary: "Sedes con sus sillones" })
  locations(@CurrentUser() user: RequestUser) {
    return this.org.locations(user.clinicId);
  }

  @Post("locations")
  @ApiOperation({ summary: "Crear una sede" })
  createLocation(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(locationSchema)) body: LocationValues,
  ) {
    return this.org.createLocation(user, body);
  }

  @Patch("locations/:id")
  @ApiOperation({ summary: "Editar una sede" })
  updateLocation(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(locationUpdateSchema)) body: LocationUpdateValues,
  ) {
    return this.org.updateLocation(user, id, body);
  }

  @Delete("locations/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar una sede sin turnos" })
  async removeLocation(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.org.removeLocation(user, id);
  }

  /* --- Sillones ------------------------------------------------------- */

  @Post("locations/:locationId/chairs")
  @ApiOperation({ summary: "Agregar un sillon a la sede" })
  createChair(
    @CurrentUser() user: RequestUser,
    @Param("locationId", ParseUUIDPipe) locationId: string,
    @Body(zodBody(chairSchema)) body: ChairValues,
  ) {
    return this.org.createChair(user, locationId, body);
  }

  @Patch("chairs/:id")
  @ApiOperation({ summary: "Editar un sillon o moverlo de sede" })
  updateChair(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(chairUpdateSchema)) body: ChairUpdateValues,
  ) {
    return this.org.updateChair(user, id, body);
  }

  @Delete("chairs/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un sillon sin turnos" })
  async removeChair(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.org.removeChair(user, id);
  }

  /* --- Profesionales --------------------------------------------------- */

  @Get("professionals")
  @ApiOperation({ summary: "Profesionales del consultorio" })
  professionals(@CurrentUser() user: RequestUser) {
    return this.org.professionals(user.clinicId);
  }

  @Post("professionals")
  @ApiOperation({ summary: "Dar de alta un profesional" })
  createProfessional(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(professionalSchema)) body: ProfessionalValues,
  ) {
    return this.org.createProfessional(user, body);
  }

  @Patch("professionals/:id")
  @ApiOperation({ summary: "Editar un profesional o sus sedes" })
  updateProfessional(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(professionalUpdateSchema)) body: ProfessionalUpdateValues,
  ) {
    return this.org.updateProfessional(user, id, body);
  }

  @Delete("professionals/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un profesional sin turnos" })
  async removeProfessional(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.org.removeProfessional(user, id);
  }
}
