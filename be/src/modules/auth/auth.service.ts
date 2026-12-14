import { Injectable, UnauthorizedException } from "@nestjs/common";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import type { VerifiedUserDto } from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import { Inject } from "@nestjs/common";
import type { Database } from "../../database/client";
import { professionals, users } from "../../database/schema/index";

@Injectable()
export class AuthService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /**
   * Valida email y contrasena. La respuesta trae todo lo que fe/ necesita para
   * armar la sesion y firmar los tokens de servicio de ahi en mas.
   */
  async verifyCredentials(email: string, password: string): Promise<VerifiedUserDto> {
    const user = await this.db.query.users.findFirst({
      where: eq(users.email, email.toLowerCase().trim()),
    });

    // Mismo mensaje para usuario inexistente y contrasena incorrecta: no
    // queremos que la API sirva para descubrir que emails existen.
    const invalid = () => new UnauthorizedException("Email o contrasena incorrectos.");

    if (!user?.passwordHash || !user.isActive || !user.clinicId) throw invalid();

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) throw invalid();

    const professional = await this.db.query.professionals.findFirst({
      where: and(eq(professionals.userId, user.id), eq(professionals.isActive, true)),
      columns: { id: true },
    });

    await this.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      clinicId: user.clinicId,
      professionalId: professional?.id ?? null,
    };
  }
}
