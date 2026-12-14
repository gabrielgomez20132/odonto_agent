import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import bcrypt from "bcryptjs";
import { and, asc, eq, ne, or } from "drizzle-orm";
import type {
  PasswordChangeValues,
  UserCreateValues,
  UserDetailDto,
  UserRoleValue,
  UserUpdateValues,
  UsersPageDto,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { professionals, users } from "../../database/schema/index";
import { ROLE_RANK, type RequestUser } from "../../common/types";

/** Coste de bcrypt. 10 es lo que usa el seed. */
const SALT_ROUNDS = 10;

@Injectable()
export class UsersService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  /* ================================================================ */
  /* Reglas de quien puede tocar a quien                                */
  /* ================================================================ */

  /**
   * Nadie reparte un rol mas alto que el propio: si no, cualquier admin se
   * fabrica un dueño y se queda con el consultorio.
   */
  private assertCanAssign(actor: RequestUser, role: UserRoleValue) {
    if (ROLE_RANK[role] > ROLE_RANK[actor.role]) {
      throw new ForbiddenException(
        "No podes asignar un rol mas alto que el tuyo. Pediselo a quien sea dueño.",
      );
    }
  }

  /** Tampoco se edita para arriba: un admin no toca la cuenta del dueño. */
  private assertCanManage(actor: RequestUser, target: { id: string; role: UserRoleValue }) {
    if (target.id === actor.id) return;
    if (ROLE_RANK[target.role] > ROLE_RANK[actor.role]) {
      throw new ForbiddenException("No podes administrar a alguien con un rol mas alto que el tuyo.");
    }
  }

  /**
   * El consultorio nunca se queda sin nadie que pueda entrar a configuracion.
   * Se llama antes de desactivar, bajar de rol o borrar a un administrador.
   */
  private async assertNotLastAdmin(clinicId: string, targetId: string) {
    const otros = await this.db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.clinicId, clinicId),
          eq(users.isActive, true),
          ne(users.id, targetId),
          or(eq(users.role, "owner"), eq(users.role, "admin")),
        ),
      )
      .limit(1);

    if (otros.length === 0) {
      throw new ConflictException(
        "Es el unico administrador activo. Dale ese rol a otra persona antes de sacarle el acceso.",
      );
    }
  }

  private async findInClinic(clinicId: string, id: string) {
    const row = await this.db.query.users.findFirst({
      where: and(eq(users.id, id), eq(users.clinicId, clinicId)),
    });
    if (!row) throw new NotFoundException("El usuario no existe");
    if (row.isSystem) {
      throw new ConflictException(
        "Es la cuenta del asistente de WhatsApp: la maneja el sistema y no se edita desde acá.",
      );
    }
    return row;
  }

  /* ================================================================ */
  /* Vinculo con el profesional                                        */
  /* ================================================================ */

  /**
   * Un usuario puede estar vinculado a un profesional para que vea su propia
   * agenda. El profesional tiene que ser de la misma clinica y no puede tener
   * ya otra cuenta colgada.
   */
  private async linkProfessional(clinicId: string, userId: string, professionalId: string | null) {
    // Suelta el vinculo anterior, haya o no uno nuevo.
    await this.db.update(professionals).set({ userId: null }).where(eq(professionals.userId, userId));

    if (!professionalId) return;

    const professional = await this.db.query.professionals.findFirst({
      where: and(eq(professionals.id, professionalId), eq(professionals.clinicId, clinicId)),
      columns: { id: true, userId: true, firstName: true, lastName: true },
    });
    if (!professional) throw new NotFoundException("El profesional no existe");

    if (professional.userId && professional.userId !== userId) {
      throw new ConflictException(
        `${professional.lastName}, ${professional.firstName} ya tiene una cuenta. Sacasela antes de darsela a otra persona.`,
      );
    }

    await this.db.update(professionals).set({ userId }).where(eq(professionals.id, professionalId));
  }

  /* ================================================================ */
  /* Lectura                                                           */
  /* ================================================================ */

  async list(actor: RequestUser): Promise<UsersPageDto> {
    const [rows, clinicProfessionals] = await Promise.all([
      this.db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(and(eq(users.clinicId, actor.clinicId), eq(users.isSystem, false)))
        .orderBy(asc(users.name), asc(users.email)),
      this.db
        .select({
          id: professionals.id,
          firstName: professionals.firstName,
          lastName: professionals.lastName,
          userId: professionals.userId,
        })
        .from(professionals)
        .where(eq(professionals.clinicId, actor.clinicId))
        .orderBy(asc(professionals.lastName)),
    ]);

    const professionalByUser = new Map(
      clinicProfessionals
        .filter((professional) => professional.userId)
        .map((professional) => [
          professional.userId as string,
          { id: professional.id, name: `${professional.lastName}, ${professional.firstName}` },
        ]),
    );

    const activeAdmins = rows.filter(
      (row) => row.isActive && (row.role === "owner" || row.role === "admin"),
    ).length;

    return {
      users: rows.map((row) => {
        const professional = professionalByUser.get(row.id) ?? null;
        return {
          id: row.id,
          name: row.name,
          email: row.email,
          role: row.role,
          isActive: row.isActive,
          lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          professionalId: professional?.id ?? null,
          professionalName: professional?.name ?? null,
          isYou: row.id === actor.id,
          deleteBlockedReason: this.deleteBlockedReason(actor, row, professional, activeAdmins),
        } satisfies UserDetailDto;
      }),
      linkableProfessionals: clinicProfessionals
        .filter((professional) => !professional.userId)
        .map((professional) => ({
          id: professional.id,
          name: `${professional.lastName}, ${professional.firstName}`,
        })),
      maxAssignableRole: actor.role,
    };
  }

  /**
   * Igual que con las sedes: lo que ya se uso no se borra. Un usuario que
   * entro alguna vez tiene historia atras (notas, cobros, turnos), asi que se
   * desactiva y se le corta el acceso, pero la cuenta queda.
   */
  private deleteBlockedReason(
    actor: RequestUser,
    row: { id: string; role: UserRoleValue; isActive: boolean; lastLoginAt: Date | null },
    professional: { id: string } | null,
    activeAdmins: number,
  ): string | null {
    if (row.id === actor.id) return "Es tu propia cuenta.";
    if (ROLE_RANK[row.role] > ROLE_RANK[actor.role]) return "Tiene un rol mas alto que el tuyo.";
    if (row.lastLoginAt) return "Ya inicio sesion alguna vez. Desactivalo en vez de borrarlo.";
    if (professional) return "Esta vinculado a un profesional. Desvinculalo primero.";
    if (row.isActive && (row.role === "owner" || row.role === "admin") && activeAdmins <= 1) {
      return "Es el unico administrador activo.";
    }
    return null;
  }

  private async detail(actor: RequestUser, id: string): Promise<UserDetailDto> {
    const page = await this.list(actor);
    const found = page.users.find((user) => user.id === id);
    if (!found) throw new NotFoundException("El usuario no existe");
    return found;
  }

  /* ================================================================ */
  /* Escritura                                                         */
  /* ================================================================ */

  async create(actor: RequestUser, values: UserCreateValues): Promise<UserDetailDto> {
    this.assertCanAssign(actor, values.role);

    const email = values.email.toLowerCase().trim();
    const taken = await this.db.query.users.findFirst({
      where: eq(users.email, email),
      columns: { id: true },
    });
    if (taken) {
      throw new ConflictException("Ya hay una cuenta con ese email.");
    }

    const [created] = await this.db
      .insert(users)
      .values({
        clinicId: actor.clinicId,
        name: values.name.trim(),
        email,
        role: values.role,
        isActive: values.isActive,
        passwordHash: await bcrypt.hash(values.password, SALT_ROUNDS),
      })
      .returning({ id: users.id });

    await this.linkProfessional(actor.clinicId, created.id, values.professionalId ?? null);

    return this.detail(actor, created.id);
  }

  async update(actor: RequestUser, id: string, values: UserUpdateValues): Promise<UserDetailDto> {
    const target = await this.findInClinic(actor.clinicId, id);
    this.assertCanManage(actor, target);

    const seQuedaSinAcceso =
      (values.isActive === false && target.isActive) ||
      (values.role !== undefined &&
        ROLE_RANK[values.role] < ROLE_RANK.admin &&
        ROLE_RANK[target.role] >= ROLE_RANK.admin);

    if (target.id === actor.id && seQuedaSinAcceso) {
      throw new ConflictException(
        "No podes sacarte a vos mismo el acceso. Pediselo a otra persona con permisos.",
      );
    }

    if (seQuedaSinAcceso && (target.role === "owner" || target.role === "admin")) {
      await this.assertNotLastAdmin(actor.clinicId, target.id);
    }

    if (values.role !== undefined) this.assertCanAssign(actor, values.role);

    await this.db
      .update(users)
      .set({
        ...(values.name !== undefined ? { name: values.name.trim() } : {}),
        ...(values.role !== undefined ? { role: values.role } : {}),
        ...(values.isActive !== undefined ? { isActive: values.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id));

    // undefined = no lo toques; null = desvincular; un id = vincular.
    if (values.professionalId !== undefined) {
      await this.linkProfessional(actor.clinicId, target.id, values.professionalId ?? null);
    }

    return this.detail(actor, target.id);
  }

  /** Un administrador le pone una contrasena nueva a otra persona. */
  async resetPassword(actor: RequestUser, id: string, password: string): Promise<void> {
    const target = await this.findInClinic(actor.clinicId, id);
    this.assertCanManage(actor, target);

    await this.db
      .update(users)
      .set({ passwordHash: await bcrypt.hash(password, SALT_ROUNDS), updatedAt: new Date() })
      .where(eq(users.id, target.id));
  }

  /** Cada uno cambia la propia, y para eso tiene que saber la actual. */
  async changeOwnPassword(actor: RequestUser, values: PasswordChangeValues): Promise<void> {
    const me = await this.findInClinic(actor.clinicId, actor.id);
    if (!me.passwordHash) {
      throw new BadRequestException("Tu cuenta no entra con contrasena.");
    }

    const matches = await bcrypt.compare(values.currentPassword, me.passwordHash);
    if (!matches) throw new UnauthorizedException("La contrasena actual no es correcta.");

    await this.db
      .update(users)
      .set({
        passwordHash: await bcrypt.hash(values.newPassword, SALT_ROUNDS),
        updatedAt: new Date(),
      })
      .where(eq(users.id, me.id));
  }

  async remove(actor: RequestUser, id: string): Promise<void> {
    const target = await this.findInClinic(actor.clinicId, id);
    this.assertCanManage(actor, target);

    if (target.id === actor.id) {
      throw new ConflictException("No podes borrar tu propia cuenta.");
    }
    if (target.lastLoginAt) {
      throw new ConflictException(
        "Esta persona ya uso el sistema. Desactivala en vez de borrarla, asi no se pierde lo que hizo.",
      );
    }

    const linked = await this.db.query.professionals.findFirst({
      where: eq(professionals.userId, target.id),
      columns: { id: true },
    });
    if (linked) {
      throw new ConflictException("Esta vinculada a un profesional. Desvinculala primero.");
    }

    if (target.isActive && (target.role === "owner" || target.role === "admin")) {
      await this.assertNotLastAdmin(actor.clinicId, target.id);
    }

    await this.db.delete(users).where(eq(users.id, target.id));
  }
}
