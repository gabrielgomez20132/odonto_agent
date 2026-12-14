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
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  clinicalNoteSchema,
  medicalRecordSchema,
  patientFiltersSchema,
  patientSchema,
  patientSearchSchema,
  patientUpdateSchema,
  type ClinicalNoteValues,
  type MedicalRecordValues,
  type PatientFilters,
  type PatientUpdateValues,
  type PatientValues,
} from "../../contract";
import { RequirePermission } from "../../common/decorators/permission.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { PatientsService } from "./patients.service";

@ApiTags("pacientes")
@ApiBearerAuth("service-token")
@RequirePermission("pacientes")
@Controller("patients")
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  @ApiOperation({ summary: "Listado paginado con busqueda y orden" })
  list(@CurrentUser() user: RequestUser, @Query(zodBody(patientFiltersSchema)) filters: PatientFilters) {
    return this.patients.list(user.clinicId, filters);
  }

  @Get("search")
  @ApiOperation({ summary: "Busqueda rapida por nombre, documento o historia" })
  search(
    @CurrentUser() user: RequestUser,
    @Query(zodBody(patientSearchSchema)) query: { q: string; limit: number },
  ) {
    return this.patients.search(user.clinicId, query.q, query.limit);
  }

  @Get(":id")
  @ApiOperation({ summary: "Ficha completa del paciente" })
  findOne(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.patients.findOne(user.clinicId, id);
  }

  @Get(":id/timeline")
  @ApiOperation({ summary: "Evolucion cronologica unificada" })
  timeline(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.patients.timeline(user.clinicId, id);
  }

  @Get(":id/notes")
  @ApiOperation({ summary: "Ultimas notas clinicas" })
  notes(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.patients.notes(user.clinicId, id);
  }

  @Post()
  @ApiOperation({ summary: "Alta de paciente" })
  create(@CurrentUser() user: RequestUser, @Body(zodBody(patientSchema)) body: PatientValues) {
    return this.patients.create(user, body);
  }

  @Patch(":id")
  @ApiOperation({ summary: "Edicion parcial: solo los campos enviados" })
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(patientUpdateSchema)) body: PatientUpdateValues,
    // El body crudo dice que campos mando el cliente; el parseado los transforma.
    @Body() raw: Record<string, unknown>,
  ) {
    return this.patients.update(user, id, body, Object.keys(raw ?? {}));
  }

  @Post(":id/notes")
  @ApiOperation({ summary: "Agregar una nota clinica a la evolucion" })
  addNote(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(clinicalNoteSchema)) body: ClinicalNoteValues,
  ) {
    return this.patients.addNote(user, id, body);
  }

  @Put(":id/medical-record")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Guardar antecedentes del paciente" })
  async saveMedicalRecord(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(medicalRecordSchema)) body: MedicalRecordValues,
  ) {
    await this.patients.saveMedicalRecord(user, id, body);
  }

  @Delete(":id")
  @MinRole("admin")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Baja logica del paciente" })
  async archive(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.patients.archive(user, id);
  }
}
