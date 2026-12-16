import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { DeactivateUserDto } from './dto/deactivate-user.dto';
import type { ListUsersQueryDto } from './dto/list-users-query.dto';
import type { UpdateUserDto } from './dto/update-user.dto';
import type { RequestMeta } from './iam.service';

const BCRYPT_ROUNDS = 12;
const TEMP_PASSWORD_REPLAY_NOTE =
  'La contraseña temporal solo se entrega una vez en la respuesta original. Si se perdió, ejecuta un restablecimiento controlado de contraseña.';

/**
 * Selección explícita de campos públicos de usuarios: NUNCA incluye passwordHash ni tokens.
 */
const USER_PUBLIC_SELECT = {
  id: true,
  username: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  mustChangePassword: true,
  deactivatedAt: true,
  createdAt: true,
  updatedAt: true,
  userEstablishments: {
    where: { isActive: true },
    select: {
      establishmentId: true,
      isDefault: true,
      establishment: {
        select: { id: true, code: true, name: true, slug: true },
      },
    },
  },
  driverProfile: {
    select: {
      id: true,
      establishmentId: true,
      driverCode: true,
      vehiclePlate: true,
      motoCylinderCapacity: true,
      isActive: true,
    },
  },
} satisfies Prisma.UserSelect;

type SelectedUserRow = Prisma.UserGetPayload<{ select: typeof USER_PUBLIC_SELECT }>;

export interface UserResponseView {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  mustChangePassword: boolean;
  deactivatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  establishments: Array<{
    id: string;
    code: string;
    name: string;
    slug: string;
    isDefault: boolean;
  }>;
  driverProfile: {
    id: string;
    establishmentId: string;
    driverCode: string;
    vehiclePlate: string | null;
    motoCylinderCapacity: number | null;
    isActive: boolean;
  } | null;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async listUsers(
    actor: AuthenticatedUser,
    establishmentId: string,
    query: ListUsersQueryDto,
  ) {
    const andConditions: Prisma.UserWhereInput[] = [
      // Aislamiento estricto por establecimiento
      {
        userEstablishments: {
          some: { establishmentId, isActive: true },
        },
      },
    ];

    // RBAC-MATRIX.md: ACCOUNTING solo consulta usuarios DRIVER (y su propio perfil)
    if (actor.role === UserRole.ACCOUNTING) {
      andConditions.push({
        OR: [{ role: UserRole.DRIVER }, { id: actor.id }],
      });
    }

    if (query.role !== undefined) {
      andConditions.push({ role: query.role });
    }

    if (query.isActive !== undefined) {
      andConditions.push({ isActive: query.isActive });
    }

    if (query.search) {
      const term = query.search;
      andConditions.push({
        OR: [
          { username: { contains: term, mode: 'insensitive' } },
          { fullName: { contains: term, mode: 'insensitive' } },
          { email: { contains: term, mode: 'insensitive' } },
          {
            driverProfile: {
              is: { driverCode: { contains: term, mode: 'insensitive' } },
            },
          },
        ],
      });
    }

    const where: Prisma.UserWhereInput = { AND: andConditions };
    const skip = (query.page - 1) * query.limit;

    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [query.sortBy]: query.sortOrder,
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        orderBy,
        skip,
        take: query.limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapUser(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async createUser(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateUserDto,
    rawIdempotencyKey: string | undefined,
    meta: RequestMeta,
  ) {
    // Defensa en profundidad anti-escalamiento (RNF-SEG-03 / RBAC-MATRIX §5.3)
    if (actor.role === UserRole.ACCOUNTING && dto.role !== UserRole.DRIVER) {
      await this.audit.record({
        establishmentId,
        actorUserId: actor.id,
        actorRole: actor.role,
        module: 'iam',
        entityType: 'user',
        action: 'SECURITY_PRIVILEGE_ESCALATION_BLOCKED',
        metadata: {
          attemptedRole: dto.role,
          attemptedUsername: dto.username,
          result: 'BLOCKED',
          ip: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        requestId: meta.requestId,
      });

      throw new ForbiddenException({
        errorCode: 'PRIVILEGE_ESCALATION_BLOCKED',
        message: 'El rol Contabilidad solo está autorizado para crear cuentas de Motorizado (DRIVER).',
      });
    }

    const targetEstablishmentIds = this.resolveTargetEstablishments(
      actor,
      establishmentId,
      dto.establishmentIds,
    );

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);
    const payloadHash = this.idempotency.hashPayload({
      username: dto.username,
      email: dto.email ?? null,
      fullName: dto.fullName,
      role: dto.role,
      driverProfile: dto.driverProfile ?? null,
      establishmentIds: targetEstablishmentIds,
    });

    const execution = await this.idempotency.execute({
      scope: 'POST:/users',
      establishmentId,
      actorUserId: actor.id,
      key: idempotencyKey,
      payloadHash,
      fallbackLookup: idempotencyKey
        ? () =>
            this.findPersistedCreateReplay(
              establishmentId,
              actor.id,
              idempotencyKey,
            )
        : undefined,
      operation: async () => {
        const plainTemporaryPassword =
          dto.temporaryPassword ?? this.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(plainTemporaryPassword, BCRYPT_ROUNDS);

        const created = await this.prisma.$transaction(async (tx) => {
          // Verificar que todos los establecimientos objetivo existan y estén activos
          const activeEsts = await tx.establishment.findMany({
            where: { id: { in: targetEstablishmentIds }, isActive: true },
            select: { id: true },
          });
          if (activeEsts.length !== targetEstablishmentIds.length) {
            throw new BadRequestException({
              errorCode: 'INVALID_ESTABLISHMENT',
              message: 'Uno o más establecimientos especificados no existen o están inactivos.',
            });
          }

          const newUser = await tx.user.create({
            data: {
              username: dto.username,
              email: dto.email && dto.email.length > 0 ? dto.email : null,
              fullName: dto.fullName,
              passwordHash,
              role: dto.role,
              isActive: true,
              mustChangePassword: true,
              createdByUserId: actor.id,
            },
            select: { id: true },
          });

          await tx.userEstablishment.createMany({
            data: targetEstablishmentIds.map((estId, idx) => ({
              userId: newUser.id,
              establishmentId: estId,
              isDefault: estId === establishmentId || idx === 0,
              isActive: true,
            })),
          });

          if (dto.role === UserRole.DRIVER) {
            const driverCode =
              dto.driverProfile?.driverCode ??
              (await this.generateNextDriverCode(tx, establishmentId));

            await tx.driver.create({
              data: {
                establishmentId,
                userId: newUser.id,
                driverCode,
                vehiclePlate: dto.driverProfile?.vehiclePlate ?? null,
                motoCylinderCapacity: dto.driverProfile?.motoCylinderCapacity ?? null,
                isActive: true,
              },
            });
          }

          const fullUser = await tx.user.findUniqueOrThrow({
            where: { id: newUser.id },
            select: USER_PUBLIC_SELECT,
          });
          const mapped = this.mapUser(fullUser);

          await this.audit.record(
            {
              establishmentId,
              actorUserId: actor.id,
              actorRole: actor.role,
              module: 'iam',
              entityType: 'user',
              entityId: mapped.id,
              action: 'USER_CREATED',
              afterData: this.toAuditSnapshot(mapped),
              metadata: {
                result: 'SUCCESS',
                ip: meta.ipAddress,
                userAgent: meta.userAgent,
                ...(idempotencyKey
                  ? { idempotencyKey, payloadHash }
                  : {}),
              },
              requestId: meta.requestId,
            },
            tx,
          );

          return mapped;
        });

        return {
          user: created,
          temporaryPassword: plainTemporaryPassword,
          mustChangePassword: true,
          replayed: false,
          temporaryPasswordNote: null as string | null,
        };
      },
      sanitizeForReplay: (initial) => ({
        user: initial.user,
        temporaryPassword: null,
        mustChangePassword: initial.mustChangePassword,
        replayed: true,
        temporaryPasswordNote: TEMP_PASSWORD_REPLAY_NOTE,
      }),
    });

    return execution;
  }

  async updateUser(
    actor: AuthenticatedUser,
    establishmentId: string,
    targetUserId: string,
    dto: UpdateUserDto,
    meta: RequestMeta,
  ) {
    if (
      dto.fullName === undefined &&
      dto.email === undefined &&
      dto.role === undefined &&
      dto.isActive === undefined &&
      dto.driverProfile === undefined &&
      dto.establishmentIds === undefined
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_UPDATE_PAYLOAD',
        message: 'Debes enviar al menos un campo válido para actualizar.',
      });
    }

    if (targetUserId === actor.id && dto.isActive === false) {
      throw new ConflictException({
        errorCode: 'SELF_DEACTIVATION_FORBIDDEN',
        message: 'No puedes desactivar tu propia cuenta de Administrador General.',
      });
    }

    if (targetUserId === actor.id && dto.role !== undefined && dto.role !== UserRole.GENERAL_ADMIN) {
      throw new ConflictException({
        errorCode: 'SELF_ROLE_DEMOTION_FORBIDDEN',
        message: 'No puedes degradar tu propio rol de Administrador General.',
      });
    }

    const validatedEstablishmentIds =
      dto.establishmentIds !== undefined
        ? this.resolveTargetEstablishments(actor, establishmentId, dto.establishmentIds)
        : undefined;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findFirst({
        where: {
          id: targetUserId,
          userEstablishments: { some: { establishmentId } },
        },
        select: USER_PUBLIC_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'USER_NOT_FOUND',
          message: 'El usuario solicitado no existe en este establecimiento.',
        });
      }

      const beforeSnapshot = this.toAuditSnapshot(this.mapUser(existing));
      const nextRole = dto.role ?? existing.role;
      const nextIsActive = dto.isActive ?? existing.isActive;
      const roleChanged = nextRole !== existing.role;
      const deactivating = existing.isActive && !nextIsActive;
      const demotingActiveAdmin =
        existing.role === UserRole.GENERAL_ADMIN &&
        existing.isActive &&
        (nextRole !== UserRole.GENERAL_ADMIN || !nextIsActive);

      if (demotingActiveAdmin) {
        await this.assertNotLastActiveGeneralAdmin(tx, establishmentId, targetUserId);
      }

      if (validatedEstablishmentIds !== undefined) {
        const activeEsts = await tx.establishment.findMany({
          where: { id: { in: validatedEstablishmentIds }, isActive: true },
          select: { id: true },
        });
        if (activeEsts.length !== validatedEstablishmentIds.length) {
          throw new BadRequestException({
            errorCode: 'INVALID_ESTABLISHMENT',
            message: 'Uno o más establecimientos especificados no existen o están inactivos.',
          });
        }

        // Desactivar asociaciones removidas (sin borrado físico) y activar/crear las asignadas
        await tx.userEstablishment.updateMany({
          where: {
            userId: targetUserId,
            establishmentId: { notIn: validatedEstablishmentIds },
            isActive: true,
          },
          data: { isActive: false, isDefault: false },
        });

        for (let i = 0; i < validatedEstablishmentIds.length; i += 1) {
          const estId = validatedEstablishmentIds[i];
          await tx.userEstablishment.upsert({
            where: {
              userId_establishmentId: { userId: targetUserId, establishmentId: estId },
            },
            create: {
              userId: targetUserId,
              establishmentId: estId,
              isDefault: estId === establishmentId || i === 0,
              isActive: true,
            },
            update: {
              isActive: true,
              isDefault: estId === establishmentId || i === 0,
            },
          });
        }
      }

      const updateData: Prisma.UserUpdateInput = {};
      if (dto.fullName !== undefined) updateData.fullName = dto.fullName;
      if (dto.email !== undefined) {
        updateData.email = dto.email && dto.email.length > 0 ? dto.email : null;
      }
      if (dto.role !== undefined) updateData.role = dto.role;
      if (dto.isActive !== undefined) {
        updateData.isActive = dto.isActive;
        updateData.deactivatedAt = dto.isActive ? null : new Date();
      }

      if (Object.keys(updateData).length > 0) {
        await tx.user.update({
          where: { id: targetUserId },
          data: updateData,
        });
      }

      // Mantener sincronizado el perfil de conductor cuando aplique
      if (nextRole === UserRole.DRIVER) {
        if (!existing.driverProfile) {
          const driverCode =
            dto.driverProfile?.driverCode ??
            (await this.generateNextDriverCode(tx, establishmentId));
          await tx.driver.create({
            data: {
              establishmentId,
              userId: targetUserId,
              driverCode,
              vehiclePlate: dto.driverProfile?.vehiclePlate ?? null,
              motoCylinderCapacity: dto.driverProfile?.motoCylinderCapacity ?? null,
              isActive: nextIsActive,
              deactivatedAt: nextIsActive ? null : new Date(),
            },
          });
        } else {
          const driverUpdate: Prisma.DriverUpdateInput = {};
          if (dto.driverProfile?.driverCode !== undefined) {
            driverUpdate.driverCode = dto.driverProfile.driverCode;
          }
          if (dto.driverProfile?.vehiclePlate !== undefined) {
            driverUpdate.vehiclePlate = dto.driverProfile.vehiclePlate;
          }
          if (dto.driverProfile?.motoCylinderCapacity !== undefined) {
            driverUpdate.motoCylinderCapacity = dto.driverProfile.motoCylinderCapacity;
          }
          if (dto.isActive !== undefined) {
            driverUpdate.isActive = dto.isActive;
            driverUpdate.deactivatedAt = dto.isActive ? null : new Date();
          }
          if (Object.keys(driverUpdate).length > 0) {
            await tx.driver.update({
              where: { id: existing.driverProfile.id },
              data: driverUpdate,
            });
          }
        }
      } else if (existing.driverProfile && deactivating) {
        await tx.driver.update({
          where: { id: existing.driverProfile.id },
          data: { isActive: false, deactivatedAt: new Date() },
        });
      }

      // Revocación inmediata de sesiones si cambió el rol o se desactivó la cuenta
      if (roleChanged || deactivating) {
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revocationReason: deactivating ? 'USER_DEACTIVATED' : 'ROLE_CHANGED',
          },
        });
      }

      const updatedRow = await tx.user.findUniqueOrThrow({
        where: { id: targetUserId },
        select: USER_PUBLIC_SELECT,
      });
      const mapped = this.mapUser(updatedRow);

      const action = deactivating
        ? 'USER_DEACTIVATED'
        : !existing.isActive && nextIsActive
          ? 'USER_REACTIVATED'
          : 'USER_UPDATED';

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'iam',
          entityType: 'user',
          entityId: mapped.id,
          action,
          beforeData: beforeSnapshot,
          afterData: this.toAuditSnapshot(mapped),
          metadata: {
            result: 'SUCCESS',
            roleChanged,
            sessionsRevoked: roleChanged || deactivating,
            ip: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          requestId: meta.requestId,
        },
        tx,
      );

      return mapped;
    });
  }

  async deactivateUser(
    actor: AuthenticatedUser,
    establishmentId: string,
    targetUserId: string,
    dto: DeactivateUserDto,
    meta: RequestMeta,
  ) {
    if (targetUserId === actor.id) {
      throw new ConflictException({
        errorCode: 'SELF_DEACTIVATION_FORBIDDEN',
        message: 'No puedes desactivar tu propia cuenta de Administrador General.',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findFirst({
        where: {
          id: targetUserId,
          userEstablishments: { some: { establishmentId } },
        },
        select: USER_PUBLIC_SELECT,
      });

      if (!existing) {
        throw new NotFoundException({
          errorCode: 'USER_NOT_FOUND',
          message: 'El usuario solicitado no existe en este establecimiento.',
        });
      }

      if (!existing.isActive) {
        throw new ConflictException({
          errorCode: 'USER_ALREADY_INACTIVE',
          message: 'La cuenta de usuario ya se encuentra desactivada.',
        });
      }

      if (existing.role === UserRole.GENERAL_ADMIN) {
        await this.assertNotLastActiveGeneralAdmin(tx, establishmentId, targetUserId);
      }

      const beforeSnapshot = this.toAuditSnapshot(this.mapUser(existing));
      const now = new Date();

      await tx.user.update({
        where: { id: targetUserId },
        data: {
          isActive: false,
          deactivatedAt: now,
        },
      });

      if (existing.driverProfile) {
        await tx.driver.update({
          where: { id: existing.driverProfile.id },
          data: {
            isActive: false,
            deactivatedAt: now,
          },
        });
      }

      const revoked = await tx.refreshToken.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: {
          revokedAt: now,
          revocationReason: 'USER_DEACTIVATED',
        },
      });

      const updatedRow = await tx.user.findUniqueOrThrow({
        where: { id: targetUserId },
        select: USER_PUBLIC_SELECT,
      });
      const mapped = this.mapUser(updatedRow);

      await this.audit.record(
        {
          establishmentId,
          actorUserId: actor.id,
          actorRole: actor.role,
          module: 'iam',
          entityType: 'user',
          entityId: mapped.id,
          action: 'USER_DEACTIVATED',
          beforeData: beforeSnapshot,
          afterData: this.toAuditSnapshot(mapped),
          metadata: {
            reason: dto.reason ?? null,
            revokedSessionsCount: revoked.count,
            result: 'SUCCESS',
            ip: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          requestId: meta.requestId,
        },
        tx,
      );

      return mapped;
    });
  }

  async resetPassword(
    actor: AuthenticatedUser,
    establishmentId: string,
    targetUserId: string,
    rawIdempotencyKey: string | undefined,
    meta: RequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);
    const payloadHash = this.idempotency.hashPayload({ targetUserId });

    return this.idempotency.execute({
      scope: 'POST:/users/reset-password',
      establishmentId,
      actorUserId: actor.id,
      key: idempotencyKey,
      payloadHash,
      fallbackLookup: idempotencyKey
        ? () =>
            this.findPersistedResetReplay(
              establishmentId,
              actor.id,
              idempotencyKey,
            )
        : undefined,
      operation: async () => {
        const plainTemporaryPassword = this.generateTemporaryPassword();
        const passwordHash = await bcrypt.hash(plainTemporaryPassword, BCRYPT_ROUNDS);

        const result = await this.prisma.$transaction(async (tx) => {
          const existing = await tx.user.findFirst({
            where: {
              id: targetUserId,
              userEstablishments: { some: { establishmentId } },
            },
            select: { id: true, username: true, role: true, isActive: true },
          });

          if (!existing) {
            throw new NotFoundException({
              errorCode: 'USER_NOT_FOUND',
              message: 'El usuario solicitado no existe en este establecimiento.',
            });
          }

          await tx.user.update({
            where: { id: targetUserId },
            data: {
              passwordHash,
              mustChangePassword: true,
            },
          });

          const revoked = await tx.refreshToken.updateMany({
            where: { userId: targetUserId, revokedAt: null },
            data: {
              revokedAt: new Date(),
              revocationReason: 'ADMIN_PASSWORD_RESET',
            },
          });

          await this.audit.record(
            {
              establishmentId,
              actorUserId: actor.id,
              actorRole: actor.role,
              module: 'iam',
              entityType: 'user',
              entityId: existing.id,
              action: 'USER_PASSWORD_RESET',
              afterData: {
                userId: existing.id,
                username: existing.username,
                mustChangePassword: true,
              },
              metadata: {
                revokedSessionsCount: revoked.count,
                result: 'SUCCESS',
                ip: meta.ipAddress,
                userAgent: meta.userAgent,
                ...(idempotencyKey
                  ? { idempotencyKey, payloadHash, targetUserId: existing.id }
                  : {}),
              },
              requestId: meta.requestId,
            },
            tx,
          );

          return {
            userId: existing.id,
            username: existing.username,
            mustChangePassword: true,
            sessionsRevoked: revoked.count,
          };
        });

        return {
          ...result,
          temporaryPassword: plainTemporaryPassword,
          replayed: false,
          temporaryPasswordNote: null as string | null,
        };
      },
      sanitizeForReplay: (initial) => ({
        userId: initial.userId,
        username: initial.username,
        mustChangePassword: initial.mustChangePassword,
        sessionsRevoked: initial.sessionsRevoked,
        temporaryPassword: null,
        replayed: true,
        temporaryPasswordNote: TEMP_PASSWORD_REPLAY_NOTE,
      }),
    });
  }

  /**
   * Protección transaccional y concurrente del último GENERAL_ADMIN activo.
   * Usa pg_advisory_xact_lock en PostgreSQL para serializar cualquier intento simultáneo
   * de desactivar o degradar administradores y eliminar condiciones de carrera (write skew).
   */
  private async assertNotLastActiveGeneralAdmin(
    tx: Prisma.TransactionClient,
    establishmentId: string,
    targetUserId: string,
  ): Promise<void> {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_last_general_admin_guard'),
        hashtext(${establishmentId})
      )
    `;
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('cge_last_general_admin_guard_global'),
        0
      )
    `;

    // Revalidar el estado actual del usuario objetivo ya bajo el lock serializado
    const freshTarget = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { isActive: true, role: true },
    });
    if (!freshTarget || !freshTarget.isActive) {
      throw new ConflictException({
        errorCode: 'USER_ALREADY_INACTIVE',
        message: 'La cuenta de usuario ya fue desactivada por otra operación.',
      });
    }
    if (freshTarget.role !== UserRole.GENERAL_ADMIN) {
      return;
    }

    const [activeInEstablishment, activeGlobal] = await Promise.all([
      tx.user.count({
        where: {
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
          userEstablishments: {
            some: { establishmentId, isActive: true },
          },
        },
      }),
      tx.user.count({
        where: {
          role: UserRole.GENERAL_ADMIN,
          isActive: true,
        },
      }),
    ]);

    if (activeInEstablishment <= 1 || activeGlobal <= 1) {
      throw new ConflictException({
        errorCode: 'LAST_GENERAL_ADMIN_PROTECTED',
        message:
          'No se permite desactivar ni degradar al último Administrador General activo del establecimiento o del sistema.',
      });
    }
  }

  private resolveTargetEstablishments(
    actor: AuthenticatedUser,
    activeEstablishmentId: string,
    requested?: string[],
  ): string[] {
    if (!requested || requested.length === 0) {
      return [activeEstablishmentId];
    }

    const unique = Array.from(new Set(requested));

    if (actor.role === UserRole.ACCOUNTING) {
      const hasForeign = unique.some((id) => id !== activeEstablishmentId);
      if (hasForeign) {
        throw new ForbiddenException({
          errorCode: 'ESTABLISHMENT_ACCESS_DENIED',
          message:
            'Contabilidad solo puede asociar cuentas Motorizado a su establecimiento activo autorizado.',
        });
      }
      return [activeEstablishmentId];
    }

    const unauthorized = unique.find((id) => !actor.establishmentIds.includes(id));
    if (unauthorized) {
      throw new ForbiddenException({
        errorCode: 'ESTABLISHMENT_ACCESS_DENIED',
        message: 'No tienes membresía autorizada para asociar usuarios al establecimiento indicado.',
      });
    }

    return unique;
  }

  private async generateNextDriverCode(
    tx: Prisma.TransactionClient,
    establishmentId: string,
  ): Promise<string> {
    const existingDrivers = await tx.driver.findMany({
      where: { establishmentId },
      select: { driverCode: true },
    });
    let maxNum = 0;
    for (const d of existingDrivers) {
      const m = /^MOT-(\d+)$/i.exec(d.driverCode);
      if (m) {
        const n = Number(m[1]);
        if (n > maxNum) maxNum = n;
      }
    }
    return `MOT-${String(maxNum + 1).padStart(3, '0')}`;
  }

  private generateTemporaryPassword(): string {
    // Contraseña temporal robusta (>= 14 chars, mayúscula, minúscula, dígitos y símbolo)
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%*';
    const all = upper + lower + digits + symbols;
    const bytes = randomBytes(16);
    const chars = [
      upper[bytes[0] % upper.length],
      lower[bytes[1] % lower.length],
      digits[bytes[2] % digits.length],
      symbols[bytes[3] % symbols.length],
    ];
    for (let i = 4; i < 14; i += 1) {
      chars.push(all[bytes[i] % all.length]);
    }
    return `Cge${chars.join('')}`;
  }

  private async findPersistedCreateReplay(
    establishmentId: string,
    actorUserId: string,
    idempotencyKey: string,
  ) {
    const existingLog = await this.prisma.auditLog.findFirst({
      where: {
        establishmentId,
        actorUserId,
        module: 'iam',
        action: 'USER_CREATED',
        metadata: {
          path: ['idempotencyKey'],
          equals: idempotencyKey,
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { entityId: true, metadata: true },
    });

    if (!existingLog || !existingLog.entityId) return null;
    const meta = (existingLog.metadata ?? {}) as Record<string, unknown>;
    const storedHash = typeof meta.payloadHash === 'string' ? meta.payloadHash : '';
    const userRow = await this.prisma.user.findUnique({
      where: { id: existingLog.entityId },
      select: USER_PUBLIC_SELECT,
    });
    if (!userRow) return null;

    return {
      payloadHash: storedHash,
      replayedPayload: {
        user: this.mapUser(userRow),
        temporaryPassword: null,
        mustChangePassword: userRow.mustChangePassword,
        replayed: true,
        temporaryPasswordNote: TEMP_PASSWORD_REPLAY_NOTE,
      },
    };
  }

  private async findPersistedResetReplay(
    establishmentId: string,
    actorUserId: string,
    idempotencyKey: string,
  ) {
    const existingLog = await this.prisma.auditLog.findFirst({
      where: {
        establishmentId,
        actorUserId,
        module: 'iam',
        action: 'USER_PASSWORD_RESET',
        metadata: {
          path: ['idempotencyKey'],
          equals: idempotencyKey,
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { entityId: true, metadata: true, afterData: true },
    });

    if (!existingLog || !existingLog.entityId) return null;
    const meta = (existingLog.metadata ?? {}) as Record<string, unknown>;
    const after = (existingLog.afterData ?? {}) as Record<string, unknown>;
    const storedHash = typeof meta.payloadHash === 'string' ? meta.payloadHash : '';

    return {
      payloadHash: storedHash,
      replayedPayload: {
        userId: existingLog.entityId,
        username: typeof after.username === 'string' ? after.username : '',
        mustChangePassword: true,
        sessionsRevoked:
          typeof meta.revokedSessionsCount === 'number' ? meta.revokedSessionsCount : 0,
        temporaryPassword: null,
        replayed: true,
        temporaryPasswordNote: TEMP_PASSWORD_REPLAY_NOTE,
      },
    };
  }

  private mapUser(row: SelectedUserRow): UserResponseView {
    return {
      id: row.id,
      username: row.username,
      email: row.email,
      fullName: row.fullName,
      role: row.role,
      isActive: row.isActive,
      mustChangePassword: row.mustChangePassword,
      deactivatedAt: row.deactivatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      establishments: row.userEstablishments.map((ue) => ({
        id: ue.establishment.id,
        code: ue.establishment.code,
        name: ue.establishment.name,
        slug: ue.establishment.slug,
        isDefault: ue.isDefault,
      })),
      driverProfile: row.driverProfile,
    };
  }

  private toAuditSnapshot(user: UserResponseView): Prisma.InputJsonValue {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      establishmentIds: user.establishments.map((e) => e.id),
      driverCode: user.driverProfile?.driverCode ?? null,
    };
  }
}
