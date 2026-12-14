import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  findingSchema,
  findingUpdateSchema,
  perioExamSchema,
  toothStateSchema,
  type FindingUpdateValues,
  type FindingValues,
  type PerioExamValues,
  type ToothStateValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { OdontogramService } from "./odontogram.service";

@ApiTags("odontograma")
@ApiBearerAuth("service-token")
@RequirePermission("odontograma")
@Controller()
export class OdontogramController {
  constructor(private readonly odontogram: OdontogramService) {}

  @Get("patients/:patientId/odontogram")
  @ApiOperation({ summary: "Estado de las piezas y hallazgos del paciente" })
  get(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.odontogram.get(user.clinicId, patientId);
  }

  @Get("patients/:patientId/odontogram/findings")
  @ApiOperation({ summary: "Registro cronologico de practicas por pieza" })
  findings(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.odontogram.findings(user.clinicId, patientId);
  }

  @Put("patients/:patientId/odontogram/teeth/:toothNumber")
  @ApiOperation({ summary: "Estado general de una pieza" })
  setToothState(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Param("toothNumber", ParseIntPipe) toothNumber: number,
    @Body(zodBody(toothStateSchema)) body: ToothStateValues,
  ) {
    return this.odontogram.setToothState(user, patientId, toothNumber, body);
  }

  @Post("patients/:patientId/odontogram/findings")
  @ApiOperation({ summary: "Cargar un hallazgo o una practica sobre una pieza" })
  addFinding(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Body(zodBody(findingSchema)) body: FindingValues,
  ) {
    return this.odontogram.addFinding(user, patientId, body);
  }

  @Patch("odontogram/findings/:id")
  @ApiOperation({ summary: "Editar un hallazgo (por ejemplo, pasarlo a realizado)" })
  updateFinding(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(findingUpdateSchema)) body: FindingUpdateValues,
  ) {
    return this.odontogram.updateFinding(user, id, body);
  }

  @Delete("odontogram/findings/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un hallazgo" })
  async removeFinding(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.odontogram.removeFinding(user, id);
  }

  /* --- Periodontograma --------------------------------------------- */

  @Get("patients/:patientId/periodontal")
  @ApiOperation({ summary: "Periodontogramas del paciente, del mas nuevo al mas viejo" })
  listPerio(@CurrentUser() user: RequestUser, @Param("patientId", ParseUUIDPipe) patientId: string) {
    return this.odontogram.listPerioExams(user.clinicId, patientId);
  }

  @Get("periodontal/:examId")
  @ApiOperation({ summary: "Un periodontograma con todas sus mediciones" })
  getPerio(@CurrentUser() user: RequestUser, @Param("examId", ParseUUIDPipe) examId: string) {
    return this.odontogram.getPerioExam(user.clinicId, examId);
  }

  @Post("patients/:patientId/periodontal")
  @ApiOperation({ summary: "Guardar un relevamiento periodontal completo" })
  createPerio(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Body(zodBody(perioExamSchema)) body: PerioExamValues,
  ) {
    return this.odontogram.savePerioExam(user, patientId, body);
  }

  @Put("patients/:patientId/periodontal/:examId")
  @ApiOperation({ summary: "Reemplazar un relevamiento periodontal" })
  updatePerio(
    @CurrentUser() user: RequestUser,
    @Param("patientId", ParseUUIDPipe) patientId: string,
    @Param("examId", ParseUUIDPipe) examId: string,
    @Body(zodBody(perioExamSchema)) body: PerioExamValues,
  ) {
    return this.odontogram.savePerioExam(user, patientId, body, examId);
  }

  @Delete("periodontal/:examId")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un periodontograma" })
  async removePerio(@CurrentUser() user: RequestUser, @Param("examId", ParseUUIDPipe) examId: string) {
    await this.odontogram.removePerioExam(user, examId);
  }
}
