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
  passwordChangeSchema,
  passwordResetSchema,
  userCreateSchema,
  userUpdateSchema,
  type PasswordChangeValues,
  type PasswordResetValues,
  type UserCreateValues,
  type UserUpdateValues,
} from "../../contract";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { MinRole } from "../../common/decorators/roles.decorator";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import type { RequestUser } from "../../common/types";
import { UsersService } from "./users.service";

/**
 * Quien entra al sistema y con que permisos. Es administracion, salvo el
 * cambio de la propia contrasena, que lo puede hacer cualquiera.
 */
@ApiTags("usuarios")
@ApiBearerAuth("service-token")
@MinRole("admin")
@Controller()
export class UsersController {
  constructor(private readonly usuarios: UsersService) {}

  @Get("users")
  @ApiOperation({ summary: "Usuarios del consultorio" })
  list(@CurrentUser() user: RequestUser) {
    return this.usuarios.list(user);
  }

  @Post("users")
  @ApiOperation({ summary: "Dar de alta un usuario" })
  create(@CurrentUser() user: RequestUser, @Body(zodBody(userCreateSchema)) body: UserCreateValues) {
    return this.usuarios.create(user, body);
  }

  @Patch("users/:id")
  @ApiOperation({ summary: "Editar nombre, rol, estado o profesional vinculado" })
  update(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(userUpdateSchema)) body: UserUpdateValues,
  ) {
    return this.usuarios.update(user, id, body);
  }

  @Put("users/:id/password")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Ponerle una contrasena nueva a otra persona" })
  async resetPassword(
    @CurrentUser() user: RequestUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(zodBody(passwordResetSchema)) body: PasswordResetValues,
  ) {
    await this.usuarios.resetPassword(user, id, body.password);
  }

  @Delete("users/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Borrar un usuario que nunca entro" })
  async remove(@CurrentUser() user: RequestUser, @Param("id", ParseUUIDPipe) id: string) {
    await this.usuarios.remove(user, id);
  }

  /**
   * La propia contrasena la cambia cualquiera: el rol minimo del controlador
   * se pisa a nivel del metodo.
   */
  @MinRole("recepcion")
  @Put("me/password")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Cambiar mi contrasena" })
  async changeOwnPassword(
    @CurrentUser() user: RequestUser,
    @Body(zodBody(passwordChangeSchema)) body: PasswordChangeValues,
  ) {
    await this.usuarios.changeOwnPassword(user, body);
  }
}
