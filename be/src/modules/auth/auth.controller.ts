import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { credentialsSchema } from "../../contract";
import { Public } from "../../common/decorators/public.decorator";
import { ServiceKeyGuard } from "../../common/guards/service-key.guard";
import { zodBody } from "../../common/pipes/zod-validation.pipe";
import { AuthService } from "./auth.service";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * Lo llama el proveedor de credenciales de Auth.js en fe/. No usa token de
   * usuario (todavia no hay sesion), sino la clave de servicio.
   */
  @Public()
  @UseGuards(ServiceKeyGuard)
  @Post("verify-credentials")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Valida email y contrasena y devuelve el usuario" })
  verifyCredentials(@Body(zodBody(credentialsSchema)) body: { email: string; password: string }) {
    return this.auth.verifyCredentials(body.email, body.password);
  }
}
