import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CashDirection,
  CashMovementType,
  CashSessionStatus,
  Currency,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../common/types/auth.types';
import { parseExactDecimal } from '../../common/utils/decimal.util';
import { IdempotencyService } from '../../infrastructure/idempotency/idempotency.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { parseOptionalDateRange } from '../dispatch-commissions/utils/dispatch.util';
import type {
  CloseCashSessionDto,
  CreateCashMovementDto,
  CreateDriverCashSettlementDto,
  CurrentCashSessionQueryDto,
  ListCashMovementsQueryDto,
  ListCashSessionsQueryDto,
  ListDriverCashSettlementsQueryDto,
  ListPaymentsQueryDto,
  OpenCashSessionDto,
  RecordPaymentDto,
  VoidPaymentDto,
} from './dto/cash-payments.dto';
import {
  computeCashSessionClose,
  computePaymentAmounts,
  computeSessionExpectedBalances,
} from './utils/cash-payments.util';

export interface CashRequestMeta {
  requestId: string;
  ipAddress?: string;
  userAgent?: string;
}

const CASH_SESSION_SELECT = {
  id: true,
  cashRegisterId: true,
  status: true,
  openingCashNio: true,
  openingCashUsd: true,
  expectedCashNio: true,
  expectedCashUsd: true,
  expectedDebitPosNio: true,
  expectedDebitPosUsd: true,
  countedCashNio: true,
  countedCashUsd: true,
  countedDebitPosNio: true,
  countedDebitPosUsd: true,
  closingExchangeRateSnapshot: true,
  consolidatedTotalNio: true,
  differenceNio: true,
  openedAt: true,
  closedAt: true,
  notes: true,
  cashRegister: {
    select: {
      id: true,
      code: true,
      name: true,
      isActive: true,
    },
  },
  openedByUser: {
    select: { id: true, fullName: true, role: true },
  },
  closedByUser: {
    select: { id: true, fullName: true, role: true },
  },
} satisfies Prisma.CashSessionSelect;

type SelectedCashSession = Prisma.CashSessionGetPayload<{
  select: typeof CASH_SESSION_SELECT;
}>;

const PAYMENT_SELECT = {
  id: true,
  orderId: true,
  cashSessionId: true,
  driverCashSettlementId: true,
  paymentMethod: true,
  currency: true,
  amountOriginal: true,
  exchangeRateId: true,
  exchangeRateApplied: true,
  amountNio: true,
  changeNio: true,
  posReference: true,
  status: true,
  recordedAt: true,
  order: {
    select: {
      id: true,
      orderNumber: true,
      totalNio: true,
      snapshotCustomerName: true,
      status: true,
    },
  },
  recordedByUser: {
    select: { id: true, fullName: true, role: true },
  },
} satisfies Prisma.PaymentSelect;

type SelectedPayment = Prisma.PaymentGetPayload<{
  select: typeof PAYMENT_SELECT;
}>;

const CASH_MOVEMENT_SELECT = {
  id: true,
  cashSessionId: true,
  movementType: true,
  currency: true,
  amountOriginal: true,
  exchangeRateApplied: true,
  amountNio: true,
  direction: true,
  referenceType: true,
  referenceId: true,
  notes: true,
  createdAt: true,
  createdByUser: {
    select: { id: true, fullName: true, role: true },
  },
} satisfies Prisma.CashMovementSelect;

type SelectedCashMovement = Prisma.CashMovementGetPayload<{
  select: typeof CASH_MOVEMENT_SELECT;
}>;

const DRIVER_CASH_SETTLEMENT_SELECT = {
  id: true,
  driverId: true,
  cashSessionId: true,
  receivedCashNio: true,
  receivedCashUsd: true,
  receivedPosVouchersNio: true,
  receivedPosVouchersUsd: true,
  settledAt: true,
  notes: true,
  driver: {
    select: {
      id: true,
      driverCode: true,
      user: { select: { id: true, fullName: true } },
    },
  },
  settledByUser: {
    select: { id: true, fullName: true, role: true },
  },
  payments: {
    select: {
      id: true,
      orderId: true,
      paymentMethod: true,
      amountOriginal: true,
      amountNio: true,
      order: { select: { orderNumber: true } },
    },
  },
} satisfies Prisma.DriverCashSettlementSelect;

type SelectedDriverCashSettlement = Prisma.DriverCashSettlementGetPayload<{
  select: typeof DRIVER_CASH_SETTLEMENT_SELECT;
}>;

@Injectable()
export class CashPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: AuditService,
  ) {}

  async listRegisters(establishmentId: string) {
    const [registers, activeRate] = await Promise.all([
      this.prisma.cashRegister.findMany({
        where: { establishmentId },
        orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
        select: {
          id: true,
          code: true,
          name: true,
          isActive: true,
          createdAt: true,
          sessions: {
            where: { establishmentId, status: CashSessionStatus.OPEN },
            take: 1,
            select: {
              id: true,
              status: true,
              openingCashNio: true,
              openingCashUsd: true,
              openedAt: true,
              openedByUser: {
                select: { id: true, fullName: true, role: true },
              },
            },
          },
        },
      }),
      this.getActiveUsdExchangeRate(this.prisma, establishmentId),
    ]);

    return {
      data: registers.map((reg) => {
        const openSession = reg.sessions[0] ?? null;
        return {
          id: reg.id,
          code: reg.code,
          name: reg.name,
          isActive: reg.isActive,
          createdAt: reg.createdAt,
          openSession: openSession
            ? {
                id: openSession.id,
                status: openSession.status,
                openingCashNio: openSession.openingCashNio.toFixed(2),
                openingCashUsd: openSession.openingCashUsd.toFixed(2),
                openedAt: openSession.openedAt,
                openedByUser: openSession.openedByUser,
              }
            : null,
        };
      }),
      activeExchangeRate: activeRate
        ? {
            id: activeRate.id,
            fromCurrency: activeRate.fromCurrency,
            toCurrency: activeRate.toCurrency,
            rate: activeRate.rate.toFixed(4),
            effectiveFrom: activeRate.effectiveFrom,
          }
        : null,
    };
  }

  async openSession(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: OpenCashSessionDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    const openingCashNio = parseExactDecimal(dto.openingCashNio, {
      field: 'openingCashNio',
      errorCode: 'INVALID_OPENING_CASH',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const openingCashUsd = parseExactDecimal(dto.openingCashUsd, {
      field: 'openingCashUsd',
      errorCode: 'INVALID_OPENING_CASH',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: 'POST:/cash/sessions/open',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        cashRegisterId: dto.cashRegisterId,
        openingCashNio: openingCashNio.toFixed(2),
        openingCashUsd: openingCashUsd.toFixed(2),
        notes: dto.notes ?? null,
      },
      responseStatus: 201,
      resourceType: 'cash_session',
      execute: async (tx) => {
        const lockedReg = await tx.$queryRaw<
          Array<{ id: string; code: string; name: string; is_active: boolean }>
        >`
          SELECT id, code, name, is_active
          FROM cash_registers
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.cashRegisterId} AS uuid)
          FOR UPDATE
        `;

        if (lockedReg.length === 0) {
          throw new NotFoundException({
            errorCode: 'CASH_REGISTER_NOT_FOUND',
            message: 'La caja seleccionada no existe en este establecimiento.',
          });
        }

        if (!lockedReg[0].is_active) {
          throw new ConflictException({
            errorCode: 'CASH_REGISTER_INACTIVE',
            message: `La caja ${lockedReg[0].code} se encuentra inactiva.`,
          });
        }

        const existingOpen = await tx.cashSession.findFirst({
          where: {
            establishmentId,
            cashRegisterId: dto.cashRegisterId,
            status: CashSessionStatus.OPEN,
          },
          select: { id: true },
        });
        if (existingOpen) {
          throw new ConflictException({
            errorCode: 'CASH_SESSION_ALREADY_OPEN',
            message: `Ya existe una sesión de caja abierta para ${lockedReg[0].name}. Debes cerrarla antes de abrir otra.`,
          });
        }

        const now = new Date();
        let createdId: string;
        try {
          const created = await tx.cashSession.create({
            data: {
              establishmentId,
              cashRegisterId: dto.cashRegisterId,
              openedByUserId: actor.id,
              status: CashSessionStatus.OPEN,
              openingCashNio,
              openingCashUsd,
              openedAt: now,
              notes: dto.notes ?? null,
            },
            select: { id: true },
          });
          createdId = created.id;
        } catch (err) {
          if (
            err instanceof Prisma.PrismaClientKnownRequestError &&
            err.code === 'P2002'
          ) {
            throw new ConflictException({
              errorCode: 'CASH_SESSION_ALREADY_OPEN',
              message: `Ya existe una sesión de caja abierta para ${lockedReg[0].name}.`,
            });
          }
          throw err;
        }

        const full = await tx.cashSession.findUniqueOrThrow({
          where: { id: createdId },
          select: CASH_SESSION_SELECT,
        });
        const activeRate = await this.getActiveUsdExchangeRate(
          tx,
          establishmentId,
        );

        const expected = computeSessionExpectedBalances({
          openingCashNio: full.openingCashNio,
          openingCashUsd: full.openingCashUsd,
          payments: [],
          movements: [],
          activeUsdToNioRate: activeRate?.rate ?? null,
        });

        const mapped = this.mapSession(full, expected, activeRate, {
          paymentsCount: 0,
          voidedPaymentsCount: 0,
          movementsCount: 0,
          driverSettlementsCount: 0,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'cash_session',
            entityId: mapped.id,
            action: 'CASH_SESSION_OPENED',
            afterData: {
              cashRegisterId: mapped.cashRegisterId,
              cashRegisterCode: mapped.cashRegister.code,
              status: mapped.status,
              openingCashNio: mapped.openingCashNio,
              openingCashUsd: mapped.openingCashUsd,
              openedAt: mapped.openedAt,
              notes: mapped.notes,
            },
            metadata: {
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async getCurrentSession(
    establishmentId: string,
    query: CurrentCashSessionQueryDto,
  ) {
    const session = await this.prisma.cashSession.findFirst({
      where: {
        establishmentId,
        status: CashSessionStatus.OPEN,
        ...(query.cashRegisterId
          ? { cashRegisterId: query.cashRegisterId }
          : {}),
      },
      select: CASH_SESSION_SELECT,
      orderBy: { openedAt: 'desc' },
    });

    if (!session) {
      throw new NotFoundException({
        errorCode: 'CASH_SESSION_NOT_OPEN',
        message: 'No existe ninguna sesión de caja abierta actualmente.',
      });
    }

    const [
      payments,
      movements,
      driverSettlementsCount,
      activeRate,
      pendingUnpaidDeliveredOrdersCount,
    ] = await Promise.all([
      this.prisma.payment.findMany({
        where: { establishmentId, cashSessionId: session.id },
        select: {
          paymentMethod: true,
          currency: true,
          status: true,
          amountOriginal: true,
          amountNio: true,
          changeNio: true,
        },
      }),
      this.prisma.cashMovement.findMany({
        where: { establishmentId, cashSessionId: session.id },
        select: {
          movementType: true,
          currency: true,
          direction: true,
          amountOriginal: true,
        },
      }),
      this.prisma.driverCashSettlement.count({
        where: { establishmentId, cashSessionId: session.id },
      }),
      this.getActiveUsdExchangeRate(this.prisma, establishmentId),
      this.prisma.order.count({
        where: {
          establishmentId,
          status: OrderStatus.DELIVERED,
          payments: {
            none: {
              establishmentId,
              status: PaymentStatus.RECORDED,
            },
          },
        },
      }),
    ]);

    const expected = computeSessionExpectedBalances({
      openingCashNio: session.openingCashNio,
      openingCashUsd: session.openingCashUsd,
      payments,
      movements,
      activeUsdToNioRate: activeRate?.rate ?? null,
    });

    const recordedPaymentsCount = payments.filter(
      (p) => p.status === PaymentStatus.RECORDED,
    ).length;
    const voidedPaymentsCount = payments.filter(
      (p) => p.status === PaymentStatus.VOIDED,
    ).length;
    const manualMovementsCount = movements.filter(
      (m) => m.movementType !== CashMovementType.PAYMENT_IN,
    ).length;

    return {
      data: {
        ...this.mapSession(session, expected, activeRate, {
          paymentsCount: recordedPaymentsCount,
          voidedPaymentsCount,
          movementsCount: manualMovementsCount,
          driverSettlementsCount,
        }),
        pendingUnpaidDeliveredOrdersCount,
      },
    };
  }

  async listSessions(establishmentId: string, query: ListCashSessionsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const where: Prisma.CashSessionWhereInput = {
      establishmentId,
      ...(query.cashRegisterId ? { cashRegisterId: query.cashRegisterId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(dateRange ? { openedAt: dateRange } : {}),
    };

    const [total, rows, activeRate] = await Promise.all([
      this.prisma.cashSession.count({ where }),
      this.prisma.cashSession.findMany({
        where,
        select: CASH_SESSION_SELECT,
        orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.getActiveUsdExchangeRate(this.prisma, establishmentId),
    ]);

    const mapped = await Promise.all(
      rows.map(async (session) => {
        if (session.status === CashSessionStatus.OPEN) {
          const [payments, movements, driverSettlementsCount] =
            await Promise.all([
              this.prisma.payment.findMany({
                where: { establishmentId, cashSessionId: session.id },
                select: {
                  paymentMethod: true,
                  currency: true,
                  status: true,
                  amountOriginal: true,
                  amountNio: true,
                  changeNio: true,
                },
              }),
              this.prisma.cashMovement.findMany({
                where: { establishmentId, cashSessionId: session.id },
                select: {
                  movementType: true,
                  currency: true,
                  direction: true,
                  amountOriginal: true,
                },
              }),
              this.prisma.driverCashSettlement.count({
                where: { establishmentId, cashSessionId: session.id },
              }),
            ]);

          const expected = computeSessionExpectedBalances({
            openingCashNio: session.openingCashNio,
            openingCashUsd: session.openingCashUsd,
            payments,
            movements,
            activeUsdToNioRate: activeRate?.rate ?? null,
          });

          return this.mapSession(session, expected, activeRate, {
            paymentsCount: payments.filter(
              (p) => p.status === PaymentStatus.RECORDED,
            ).length,
            voidedPaymentsCount: payments.filter(
              (p) => p.status === PaymentStatus.VOIDED,
            ).length,
            movementsCount: movements.filter(
              (m) => m.movementType !== CashMovementType.PAYMENT_IN,
            ).length,
            driverSettlementsCount,
          });
        }

        const [recordedPaymentsCount, voidedPaymentsCount, movementsCount, driverSettlementsCount] =
          await Promise.all([
            this.prisma.payment.count({
              where: {
                establishmentId,
                cashSessionId: session.id,
                status: PaymentStatus.RECORDED,
              },
            }),
            this.prisma.payment.count({
              where: {
                establishmentId,
                cashSessionId: session.id,
                status: PaymentStatus.VOIDED,
              },
            }),
            this.prisma.cashMovement.count({
              where: {
                establishmentId,
                cashSessionId: session.id,
                movementType: { not: CashMovementType.PAYMENT_IN },
              },
            }),
            this.prisma.driverCashSettlement.count({
              where: { establishmentId, cashSessionId: session.id },
            }),
          ]);

        return this.mapSession(session, null, activeRate, {
          paymentsCount: recordedPaymentsCount,
          voidedPaymentsCount,
          movementsCount,
          driverSettlementsCount,
        });
      }),
    );

    return {
      data: mapped,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async closeSession(
    actor: AuthenticatedUser,
    establishmentId: string,
    sessionId: string,
    dto: CloseCashSessionDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    const countedCashNio = parseExactDecimal(dto.countedCashNio, {
      field: 'countedCashNio',
      errorCode: 'INVALID_COUNTED_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const countedCashUsd = parseExactDecimal(dto.countedCashUsd, {
      field: 'countedCashUsd',
      errorCode: 'INVALID_COUNTED_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const countedDebitPosNio = parseExactDecimal(dto.countedDebitPosNio, {
      field: 'countedDebitPosNio',
      errorCode: 'INVALID_COUNTED_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const countedDebitPosUsd = parseExactDecimal(dto.countedDebitPosUsd, {
      field: 'countedDebitPosUsd',
      errorCode: 'INVALID_COUNTED_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: `POST:/cash/sessions/${sessionId}/close`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        sessionId,
        countedCashNio: countedCashNio.toFixed(2),
        countedCashUsd: countedCashUsd.toFixed(2),
        countedDebitPosNio: countedDebitPosNio.toFixed(2),
        countedDebitPosUsd: countedDebitPosUsd.toFixed(2),
        notes: dto.notes ?? null,
      },
      responseStatus: 200,
      resourceType: 'cash_session',
      resourceId: sessionId,
      execute: async (tx) => {
        const locked = await tx.$queryRaw<
          Array<{ id: string; status: CashSessionStatus }>
        >`
          SELECT id, status
          FROM cash_sessions
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${sessionId} AS uuid)
          FOR UPDATE
        `;

        if (locked.length === 0) {
          throw new NotFoundException({
            errorCode: 'CASH_SESSION_NOT_FOUND',
            message: 'La sesión de caja solicitada no existe en este establecimiento.',
          });
        }

        if (locked[0].status === CashSessionStatus.CLOSED) {
          throw new ConflictException({
            errorCode: 'CASH_SESSION_ALREADY_CLOSED',
            message: 'Esta sesión de caja ya se encuentra cerrada de forma definitiva.',
          });
        }

        const existing = await tx.cashSession.findUniqueOrThrow({
          where: { id: sessionId },
          select: CASH_SESSION_SELECT,
        });

        const activeRate = await this.getActiveUsdExchangeRate(
          tx,
          establishmentId,
        );
        if (!activeRate || activeRate.rate.lte(0)) {
          throw new ConflictException({
            errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
            message:
              'No existe un tipo de cambio USD→NIO vigente para consolidar el cierre físico de caja.',
          });
        }

        const [payments, movements, driverSettlementsCount] = await Promise.all(
          [
            tx.payment.findMany({
              where: { establishmentId, cashSessionId: sessionId },
              select: {
                paymentMethod: true,
                currency: true,
                status: true,
                amountOriginal: true,
                amountNio: true,
                changeNio: true,
              },
            }),
            tx.cashMovement.findMany({
              where: { establishmentId, cashSessionId: sessionId },
              select: {
                movementType: true,
                currency: true,
                direction: true,
                amountOriginal: true,
              },
            }),
            tx.driverCashSettlement.count({
              where: { establishmentId, cashSessionId: sessionId },
            }),
          ],
        );

        const expected = computeSessionExpectedBalances({
          openingCashNio: existing.openingCashNio,
          openingCashUsd: existing.openingCashUsd,
          payments,
          movements,
          activeUsdToNioRate: activeRate.rate,
        });

        const closeCalc = computeCashSessionClose({
          expected,
          countedCashNio,
          countedCashUsd,
          countedDebitPosNio,
          countedDebitPosUsd,
          closingExchangeRateSnapshot: activeRate.rate,
        });

        const now = new Date();
        await tx.cashSession.update({
          where: { id: sessionId },
          data: {
            status: CashSessionStatus.CLOSED,
            closedByUserId: actor.id,
            closedAt: now,
            expectedCashNio: closeCalc.expectedCashNio,
            expectedCashUsd: closeCalc.expectedCashUsd,
            expectedDebitPosNio: closeCalc.expectedDebitPosNio,
            expectedDebitPosUsd: closeCalc.expectedDebitPosUsd,
            countedCashNio: closeCalc.countedCashNio,
            countedCashUsd: closeCalc.countedCashUsd,
            countedDebitPosNio: closeCalc.countedDebitPosNio,
            countedDebitPosUsd: closeCalc.countedDebitPosUsd,
            closingExchangeRateSnapshot: closeCalc.closingExchangeRateSnapshot,
            consolidatedTotalNio: closeCalc.consolidatedTotalNio,
            differenceNio: closeCalc.differenceNio,
            ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          },
        });

        const updated = await tx.cashSession.findUniqueOrThrow({
          where: { id: sessionId },
          select: CASH_SESSION_SELECT,
        });

        const mapped = this.mapSession(updated, null, activeRate, {
          paymentsCount: payments.filter(
            (p) => p.status === PaymentStatus.RECORDED,
          ).length,
          voidedPaymentsCount: payments.filter(
            (p) => p.status === PaymentStatus.VOIDED,
          ).length,
          movementsCount: movements.filter(
            (m) => m.movementType !== CashMovementType.PAYMENT_IN,
          ).length,
          driverSettlementsCount,
        });

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'cash_session',
            entityId: mapped.id,
            action: 'CASH_SESSION_CLOSED',
            beforeData: {
              status: existing.status,
              openingCashNio: existing.openingCashNio.toFixed(2),
              openingCashUsd: existing.openingCashUsd.toFixed(2),
            },
            afterData: {
              status: mapped.status,
              expectedCashNio: mapped.expectedCashNio,
              expectedCashUsd: mapped.expectedCashUsd,
              expectedDebitPosNio: mapped.expectedDebitPosNio,
              expectedDebitPosUsd: mapped.expectedDebitPosUsd,
              countedCashNio: mapped.countedCashNio,
              countedCashUsd: mapped.countedCashUsd,
              countedDebitPosNio: mapped.countedDebitPosNio,
              countedDebitPosUsd: mapped.countedDebitPosUsd,
              closingExchangeRateSnapshot: mapped.closingExchangeRateSnapshot,
              expectedConsolidatedNio: mapped.expectedConsolidatedNio,
              consolidatedTotalNio: mapped.consolidatedTotalNio,
              differenceNio: mapped.differenceNio,
              closedAt: mapped.closedAt,
              notes: mapped.notes,
            },
            metadata: {
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async listPayments(establishmentId: string, query: ListPaymentsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const dateRange = parseOptionalDateRange(query.dateFrom, query.dateTo);

    const where: Prisma.PaymentWhereInput = {
      establishmentId,
      ...(query.cashSessionId ? { cashSessionId: query.cashSessionId } : {}),
      ...(query.orderId ? { orderId: query.orderId } : {}),
      ...(query.paymentMethod ? { paymentMethod: query.paymentMethod } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(dateRange ? { recordedAt: dateRange } : {}),
      ...(query.search
        ? {
            OR: [
              {
                order: {
                  orderNumber: { contains: query.search, mode: 'insensitive' },
                },
              },
              {
                order: {
                  snapshotCustomerName: {
                    contains: query.search,
                    mode: 'insensitive',
                  },
                },
              },
              {
                posReference: { contains: query.search, mode: 'insensitive' },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        select: PAYMENT_SELECT,
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapPayment(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async recordPayment(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: RecordPaymentDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: 'POST:/payments',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        orderId: dto.orderId,
        cashSessionId: dto.cashSessionId,
        paymentMethod: dto.paymentMethod,
        currency: dto.currency ?? null,
        amountOriginal: dto.amountOriginal ?? null,
        posReference: dto.posReference ?? null,
        driverCashSettlementId: dto.driverCashSettlementId ?? null,
      },
      responseStatus: 201,
      resourceType: 'payment',
      execute: async (tx) => {
        // Bloqueo determinista ordenado: 1) orders FOR UPDATE -> 2) cash_sessions FOR UPDATE
        const lockedOrder = await tx.$queryRaw<
          Array<{
            id: string;
            order_number: string;
            status: OrderStatus;
            total_nio: Prisma.Decimal;
          }>
        >`
          SELECT id, order_number, status, total_nio
          FROM orders
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.orderId} AS uuid)
          FOR UPDATE
        `;

        if (lockedOrder.length === 0) {
          throw new NotFoundException({
            errorCode: 'ORDER_NOT_FOUND',
            message: 'El pedido solicitado no existe en este establecimiento.',
          });
        }

        const orderRow = lockedOrder[0];
        if (orderRow.status !== OrderStatus.DELIVERED) {
          throw new ConflictException({
            errorCode: 'ORDER_NOT_ELIGIBLE_FOR_PAYMENT',
            message:
              'Solo se puede registrar cobro para pedidos ya entregados (DELIVERED).',
          });
        }

        const lockedSession = await tx.$queryRaw<
          Array<{ id: string; status: CashSessionStatus }>
        >`
          SELECT id, status
          FROM cash_sessions
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.cashSessionId} AS uuid)
          FOR UPDATE
        `;

        if (lockedSession.length === 0) {
          throw new NotFoundException({
            errorCode: 'CASH_SESSION_NOT_FOUND',
            message:
              'La sesión de caja indicada no existe en este establecimiento.',
          });
        }

        if (lockedSession[0].status !== CashSessionStatus.OPEN) {
          throw new ConflictException({
            errorCode: 'CASH_SESSION_NOT_OPEN',
            message:
              'La sesión de caja indicada ya está cerrada. Abre una sesión activa para registrar cobros.',
          });
        }

        const existingRecorded = await tx.payment.findFirst({
          where: {
            establishmentId,
            orderId: dto.orderId,
            status: PaymentStatus.RECORDED,
          },
          select: { id: true },
        });

        if (existingRecorded) {
          throw new ConflictException({
            errorCode: 'ORDER_ALREADY_PAID',
            message: `El pedido ${orderRow.order_number} ya cuenta con un cobro registrado.`,
          });
        }

        if (dto.driverCashSettlementId) {
          const settlement = await tx.driverCashSettlement.findFirst({
            where: {
              id: dto.driverCashSettlementId,
              establishmentId,
            },
            select: { id: true, cashSessionId: true },
          });
          if (!settlement) {
            throw new NotFoundException({
              errorCode: 'DRIVER_CASH_SETTLEMENT_NOT_FOUND',
              message:
                'La rendición de motorizado indicada no existe en este establecimiento.',
            });
          }
          if (settlement.cashSessionId !== dto.cashSessionId) {
            throw new BadRequestException({
              errorCode: 'DRIVER_CASH_SETTLEMENT_SESSION_MISMATCH',
              message:
                'La rendición de motorizado no pertenece a la sesión de caja indicada.',
            });
          }
        }

        const needsUsdRate =
          dto.paymentMethod === PaymentMethod.CASH_USD ||
          dto.paymentMethod === PaymentMethod.DEBIT_POS_USD;
        const activeRate = needsUsdRate
          ? await this.getActiveUsdExchangeRate(tx, establishmentId)
          : null;

        const computed = computePaymentAmounts({
          orderTotalNio: new Prisma.Decimal(orderRow.total_nio),
          paymentMethod: dto.paymentMethod,
          currency: dto.currency,
          amountOriginal: dto.amountOriginal,
          posReference: dto.posReference,
          activeUsdToNioRate: activeRate?.rate ?? null,
          activeExchangeRateId: activeRate?.id ?? null,
        });

        const now = new Date();
        const createdPayment = await tx.payment.create({
          data: {
            establishmentId,
            orderId: dto.orderId,
            cashSessionId: dto.cashSessionId,
            driverCashSettlementId: dto.driverCashSettlementId ?? null,
            paymentMethod: computed.paymentMethod,
            currency: computed.currency,
            amountOriginal: computed.amountOriginal,
            exchangeRateId: computed.exchangeRateId,
            exchangeRateApplied: computed.exchangeRateApplied,
            amountNio: computed.amountNio,
            changeNio: computed.changeNio,
            posReference: computed.posReference,
            status: PaymentStatus.RECORDED,
            recordedByUserId: actor.id,
            recordedAt: now,
          },
          select: PAYMENT_SELECT,
        });

        // Per DATABASE-DESIGN.md §4.8: registrar movimiento de efectivo únicamente para pagos en efectivo
        // (jamás mezclar vouchers de débito POS con efectivo físico en cash_movements).
        if (
          computed.paymentMethod === PaymentMethod.CASH_NIO ||
          computed.paymentMethod === PaymentMethod.CASH_USD
        ) {
          const movementAmountOriginal =
            computed.paymentMethod === PaymentMethod.CASH_NIO
              ? computed.amountOriginal
                  .minus(computed.changeNio)
                  .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
              : computed.amountOriginal;
          const movementAmountNio =
            computed.paymentMethod === PaymentMethod.CASH_NIO
              ? movementAmountOriginal
              : computed.amountNio;

          await tx.cashMovement.create({
            data: {
              establishmentId,
              cashSessionId: dto.cashSessionId,
              movementType: CashMovementType.PAYMENT_IN,
              currency: computed.currency,
              amountOriginal: movementAmountOriginal,
              exchangeRateApplied: computed.exchangeRateApplied,
              amountNio: movementAmountNio,
              direction: CashDirection.IN,
              referenceType: 'PAYMENT',
              referenceId: createdPayment.id,
              notes: `Cobro de pedido ${orderRow.order_number}`,
              createdByUserId: actor.id,
              createdAt: now,
            },
          });
        }

        const mapped = this.mapPayment(createdPayment);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'payment',
            entityId: mapped.id,
            action: 'PAYMENT_RECORDED',
            afterData: {
              paymentId: mapped.id,
              orderId: mapped.orderId,
              orderNumber: mapped.orderNumber,
              cashSessionId: mapped.cashSessionId,
              paymentMethod: mapped.paymentMethod,
              currency: mapped.currency,
              amountOriginal: mapped.amountOriginal,
              exchangeRateApplied: mapped.exchangeRateApplied,
              amountNio: mapped.amountNio,
              orderTotalNio: mapped.orderTotalNio,
              changeNio: mapped.changeNio,
              posReference: mapped.posReference,
            },
            metadata: {
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async voidPayment(
    actor: AuthenticatedUser,
    establishmentId: string,
    paymentId: string,
    dto: VoidPaymentDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: `POST:/payments/${paymentId}/void`,
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        paymentId,
        reason: dto.reason,
      },
      responseStatus: 200,
      resourceType: 'payment',
      resourceId: paymentId,
      execute: async (tx) => {
        const lockedPayment = await tx.$queryRaw<
          Array<{
            id: string;
            status: PaymentStatus;
            cash_session_id: string | null;
          }>
        >`
          SELECT id, status, cash_session_id
          FROM payments
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${paymentId} AS uuid)
          FOR UPDATE
        `;

        if (lockedPayment.length === 0) {
          throw new NotFoundException({
            errorCode: 'PAYMENT_NOT_FOUND',
            message: 'El cobro solicitado no existe en este establecimiento.',
          });
        }

        if (lockedPayment[0].status === PaymentStatus.VOIDED) {
          throw new ConflictException({
            errorCode: 'PAYMENT_ALREADY_VOIDED',
            message: 'Este cobro ya fue anulado previamente.',
          });
        }

        if (lockedPayment[0].cash_session_id) {
          const lockedSession = await tx.$queryRaw<
            Array<{ id: string; status: CashSessionStatus }>
          >`
            SELECT id, status
            FROM cash_sessions
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND id = CAST(${lockedPayment[0].cash_session_id} AS uuid)
            FOR UPDATE
          `;

          if (
            lockedSession.length > 0 &&
            lockedSession[0].status === CashSessionStatus.CLOSED
          ) {
            throw new ConflictException({
              errorCode: 'CASH_SESSION_ALREADY_CLOSED',
              message:
                'No se puede anular un cobro perteneciente a una sesión de caja ya cerrada.',
            });
          }
        }

        const updated = await tx.payment.update({
          where: { id: paymentId },
          data: { status: PaymentStatus.VOIDED },
          select: PAYMENT_SELECT,
        });

        const mapped = this.mapPayment(updated);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'payment',
            entityId: mapped.id,
            action: 'PAYMENT_VOIDED',
            beforeData: {
              paymentId: mapped.id,
              orderId: mapped.orderId,
              orderNumber: mapped.orderNumber,
              status: PaymentStatus.RECORDED,
              paymentMethod: mapped.paymentMethod,
              amountOriginal: mapped.amountOriginal,
              amountNio: mapped.amountNio,
            },
            afterData: {
              paymentId: mapped.id,
              status: PaymentStatus.VOIDED,
            },
            metadata: {
              reason: dto.reason,
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async listMovements(
    establishmentId: string,
    query: ListCashMovementsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CashMovementWhereInput = {
      establishmentId,
      ...(query.cashSessionId ? { cashSessionId: query.cashSessionId } : {}),
      ...(query.movementType ? { movementType: query.movementType } : {}),
      ...(query.currency ? { currency: query.currency } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.cashMovement.count({ where }),
      this.prisma.cashMovement.findMany({
        where,
        select: CASH_MOVEMENT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapMovement(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async createMovement(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateCashMovementDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    if (dto.movementType === CashMovementType.PAYMENT_IN) {
      throw new BadRequestException({
        errorCode: 'INVALID_CASH_MOVEMENT_TYPE',
        message:
          'Los ingresos por cobro de pedidos deben registrarse mediante el registro de cobros (POST /payments).',
      });
    }

    if (
      (dto.movementType === CashMovementType.EXPENSE_OUT ||
        dto.movementType === CashMovementType.COMMISSION_PAYOUT_OUT) &&
      dto.direction !== CashDirection.OUT
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_CASH_MOVEMENT_DIRECTION',
        message: `El tipo de movimiento ${dto.movementType} exige dirección OUT.`,
      });
    }

    if (
      dto.movementType === CashMovementType.DRIVER_SETTLEMENT_IN &&
      dto.direction !== CashDirection.IN
    ) {
      throw new BadRequestException({
        errorCode: 'INVALID_CASH_MOVEMENT_DIRECTION',
        message: 'El tipo de movimiento DRIVER_SETTLEMENT_IN exige dirección IN.',
      });
    }

    const amountOriginal = parseExactDecimal(dto.amountOriginal, {
      field: 'amountOriginal',
      errorCode: 'INVALID_CASH_MOVEMENT_AMOUNT',
      maxScale: 2,
      min: '0.01',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: 'POST:/cash/movements',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        cashSessionId: dto.cashSessionId,
        movementType: dto.movementType,
        currency: dto.currency,
        direction: dto.direction,
        amountOriginal: amountOriginal.toFixed(2),
        referenceType: dto.referenceType ?? null,
        referenceId: dto.referenceId ?? null,
        notes: dto.notes,
      },
      responseStatus: 201,
      resourceType: 'cash_movement',
      execute: async (tx) => {
        const lockedSession = await tx.$queryRaw<
          Array<{
            id: string;
            status: CashSessionStatus;
            opening_cash_nio: Prisma.Decimal;
            opening_cash_usd: Prisma.Decimal;
          }>
        >`
          SELECT id, status, opening_cash_nio, opening_cash_usd
          FROM cash_sessions
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.cashSessionId} AS uuid)
          FOR UPDATE
        `;

        if (lockedSession.length === 0) {
          throw new NotFoundException({
            errorCode: 'CASH_SESSION_NOT_FOUND',
            message:
              'La sesión de caja indicada no existe en este establecimiento.',
          });
        }

        if (lockedSession[0].status !== CashSessionStatus.OPEN) {
          throw new ConflictException({
            errorCode: 'CASH_SESSION_NOT_OPEN',
            message:
              'No se pueden registrar movimientos sobre una sesión de caja cerrada.',
          });
        }

        let exchangeRateApplied: Prisma.Decimal | null = null;
        let amountNio = amountOriginal;
        if (dto.currency === Currency.USD) {
          const activeRate = await this.getActiveUsdExchangeRate(
            tx,
            establishmentId,
          );
          if (!activeRate || activeRate.rate.lte(0)) {
            throw new ConflictException({
              errorCode: 'ACTIVE_EXCHANGE_RATE_REQUIRED',
              message:
                'No existe un tipo de cambio USD→NIO vigente configurado para registrar movimientos en dólares.',
            });
          }
          exchangeRateApplied = activeRate.rate.toDecimalPlaces(
            4,
            Prisma.Decimal.ROUND_HALF_UP,
          );
          amountNio = amountOriginal
            .mul(exchangeRateApplied)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        }

        // En salidas operativas de efectivo (OUT), validar que no exceda el saldo disponible en esa divisa
        if (dto.direction === CashDirection.OUT) {
          const [payments, movements] = await Promise.all([
            tx.payment.findMany({
              where: { establishmentId, cashSessionId: dto.cashSessionId },
              select: {
                paymentMethod: true,
                currency: true,
                status: true,
                amountOriginal: true,
                amountNio: true,
                changeNio: true,
              },
            }),
            tx.cashMovement.findMany({
              where: { establishmentId, cashSessionId: dto.cashSessionId },
              select: {
                movementType: true,
                currency: true,
                direction: true,
                amountOriginal: true,
              },
            }),
          ]);
          const expected = computeSessionExpectedBalances({
            openingCashNio: new Prisma.Decimal(
              lockedSession[0].opening_cash_nio,
            ),
            openingCashUsd: new Prisma.Decimal(
              lockedSession[0].opening_cash_usd,
            ),
            payments,
            movements,
          });

          const available =
            dto.currency === Currency.NIO
              ? expected.expectedCashNio
              : expected.expectedCashUsd;
          if (available.lt(amountOriginal)) {
            throw new ConflictException({
              errorCode: 'INSUFFICIENT_CASH_IN_SESSION',
              message: `Saldo insuficiente en caja (${dto.currency} disponible: ${available.toFixed(2)}, salida solicitada: ${amountOriginal.toFixed(2)}).`,
            });
          }
        }

        const created = await tx.cashMovement.create({
          data: {
            establishmentId,
            cashSessionId: dto.cashSessionId,
            movementType: dto.movementType,
            currency: dto.currency,
            amountOriginal,
            exchangeRateApplied,
            amountNio,
            direction: dto.direction,
            referenceType: dto.referenceType ?? null,
            referenceId: dto.referenceId ?? null,
            notes: dto.notes,
            createdByUserId: actor.id,
          },
          select: CASH_MOVEMENT_SELECT,
        });

        const mapped = this.mapMovement(created);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'cash_movement',
            entityId: mapped.id,
            action: 'CASH_MOVEMENT_RECORDED',
            afterData: {
              cashSessionId: mapped.cashSessionId,
              movementType: mapped.movementType,
              currency: mapped.currency,
              direction: mapped.direction,
              amountOriginal: mapped.amountOriginal,
              exchangeRateApplied: mapped.exchangeRateApplied,
              amountNio: mapped.amountNio,
              notes: mapped.notes,
            },
            metadata: {
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  async listDriverSettlements(
    establishmentId: string,
    query: ListDriverCashSettlementsQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.DriverCashSettlementWhereInput = {
      establishmentId,
      ...(query.cashSessionId ? { cashSessionId: query.cashSessionId } : {}),
      ...(query.driverId ? { driverId: query.driverId } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.driverCashSettlement.count({ where }),
      this.prisma.driverCashSettlement.findMany({
        where,
        select: DRIVER_CASH_SETTLEMENT_SELECT,
        orderBy: [{ settledAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
    ]);

    return {
      data: rows.map((row) => this.mapDriverSettlement(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async createDriverSettlement(
    actor: AuthenticatedUser,
    establishmentId: string,
    dto: CreateDriverCashSettlementDto,
    rawIdempotencyKey: string | undefined,
    meta: CashRequestMeta,
  ) {
    const receivedCashNio = parseExactDecimal(dto.receivedCashNio, {
      field: 'receivedCashNio',
      errorCode: 'INVALID_DRIVER_SETTLEMENT_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const receivedCashUsd = parseExactDecimal(dto.receivedCashUsd, {
      field: 'receivedCashUsd',
      errorCode: 'INVALID_DRIVER_SETTLEMENT_AMOUNT',
      maxScale: 2,
      min: '0',
    }).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const receivedPosVouchersNio = parseExactDecimal(
      dto.receivedPosVouchersNio,
      {
        field: 'receivedPosVouchersNio',
        errorCode: 'INVALID_DRIVER_SETTLEMENT_AMOUNT',
        maxScale: 2,
        min: '0',
      },
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const receivedPosVouchersUsd = parseExactDecimal(
      dto.receivedPosVouchersUsd,
      {
        field: 'receivedPosVouchersUsd',
        errorCode: 'INVALID_DRIVER_SETTLEMENT_AMOUNT',
        maxScale: 2,
        min: '0',
      },
    ).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (
      receivedCashNio.equals(0) &&
      receivedCashUsd.equals(0) &&
      receivedPosVouchersNio.equals(0) &&
      receivedPosVouchersUsd.equals(0)
    ) {
      throw new BadRequestException({
        errorCode: 'EMPTY_DRIVER_CASH_SETTLEMENT',
        message:
          'Debes registrar al menos un monto mayor a 0 en efectivo o vouchers POS recibidos del motorizado.',
      });
    }

    const uniquePaymentIds = dto.paymentIds
      ? Array.from(new Set(dto.paymentIds))
      : [];
    const idempotencyKey = this.idempotency.normalizeKey(rawIdempotencyKey);

    return this.idempotency.execute({
      operationKey: 'POST:/cash/driver-settlements',
      establishmentId,
      actorUserId: actor.id,
      idempotencyKey,
      requestPayload: {
        cashSessionId: dto.cashSessionId,
        driverId: dto.driverId,
        receivedCashNio: receivedCashNio.toFixed(2),
        receivedCashUsd: receivedCashUsd.toFixed(2),
        receivedPosVouchersNio: receivedPosVouchersNio.toFixed(2),
        receivedPosVouchersUsd: receivedPosVouchersUsd.toFixed(2),
        paymentIds: uniquePaymentIds,
        notes: dto.notes ?? null,
      },
      responseStatus: 201,
      resourceType: 'driver_cash_settlement',
      execute: async (tx) => {
        const lockedSession = await tx.$queryRaw<
          Array<{ id: string; status: CashSessionStatus }>
        >`
          SELECT id, status
          FROM cash_sessions
          WHERE establishment_id = CAST(${establishmentId} AS uuid)
            AND id = CAST(${dto.cashSessionId} AS uuid)
          FOR UPDATE
        `;

        if (lockedSession.length === 0) {
          throw new NotFoundException({
            errorCode: 'CASH_SESSION_NOT_FOUND',
            message:
              'La sesión de caja indicada no existe en este establecimiento.',
          });
        }

        if (lockedSession[0].status !== CashSessionStatus.OPEN) {
          throw new ConflictException({
            errorCode: 'CASH_SESSION_NOT_OPEN',
            message:
              'No se pueden registrar rendiciones de motorizado sobre una sesión de caja cerrada.',
          });
        }

        const driver = await tx.driver.findFirst({
          where: { id: dto.driverId, establishmentId },
          select: { id: true, driverCode: true },
        });
        if (!driver) {
          throw new NotFoundException({
            errorCode: 'DRIVER_NOT_FOUND',
            message: 'El motorizado seleccionado no existe en este establecimiento.',
          });
        }

        if (uniquePaymentIds.length > 0) {
          const lockedPayments = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT id
            FROM payments
            WHERE establishment_id = CAST(${establishmentId} AS uuid)
              AND cash_session_id = CAST(${dto.cashSessionId} AS uuid)
              AND id IN (${Prisma.join(
                uniquePaymentIds.map((id) => Prisma.sql`CAST(${id} AS uuid)`),
              )})
              AND status = 'RECORDED'
              AND driver_cash_settlement_id IS NULL
            FOR UPDATE
          `;

          if (lockedPayments.length !== uniquePaymentIds.length) {
            throw new ConflictException({
              errorCode: 'PAYMENTS_NOT_ELIGIBLE_FOR_DRIVER_SETTLEMENT',
              message:
                'Uno o más cobros seleccionados no están disponibles para vincularse a esta rendición.',
            });
          }
        }

        const created = await tx.driverCashSettlement.create({
          data: {
            establishmentId,
            driverId: dto.driverId,
            cashSessionId: dto.cashSessionId,
            receivedCashNio,
            receivedCashUsd,
            receivedPosVouchersNio,
            receivedPosVouchersUsd,
            settledByUserId: actor.id,
            notes: dto.notes ?? null,
          },
          select: { id: true },
        });

        if (uniquePaymentIds.length > 0) {
          await tx.payment.updateMany({
            where: {
              establishmentId,
              id: { in: uniquePaymentIds },
            },
            data: {
              driverCashSettlementId: created.id,
            },
          });
        }

        const full = await tx.driverCashSettlement.findUniqueOrThrow({
          where: { id: created.id },
          select: DRIVER_CASH_SETTLEMENT_SELECT,
        });
        const mapped = this.mapDriverSettlement(full);

        await this.audit.record(
          {
            establishmentId,
            actorUserId: actor.id,
            actorRole: actor.role,
            module: 'cash-payments',
            entityType: 'driver_cash_settlement',
            entityId: mapped.id,
            action: 'DRIVER_CASH_SETTLEMENT_RECORDED',
            afterData: {
              cashSessionId: mapped.cashSessionId,
              driverId: mapped.driverId,
              driverCode: driver.driverCode,
              receivedCashNio: mapped.receivedCashNio,
              receivedCashUsd: mapped.receivedCashUsd,
              receivedPosVouchersNio: mapped.receivedPosVouchersNio,
              receivedPosVouchersUsd: mapped.receivedPosVouchersUsd,
              linkedPaymentsCount: mapped.payments.length,
              notes: mapped.notes,
            },
            metadata: {
              result: 'SUCCESS',
              ip: meta.ipAddress,
              userAgent: meta.userAgent,
            },
            requestId: meta.requestId,
          },
          tx,
        );

        return mapped;
      },
      sanitizeForReplay: (result) => result,
    });
  }

  private async getActiveUsdExchangeRate(
    db: PrismaService | Prisma.TransactionClient,
    establishmentId: string,
  ) {
    return db.exchangeRate.findFirst({
      where: {
        establishmentId,
        fromCurrency: Currency.USD,
        toCurrency: Currency.NIO,
        effectiveTo: null,
      },
      orderBy: { effectiveFrom: 'desc' },
      select: {
        id: true,
        fromCurrency: true,
        toCurrency: true,
        rate: true,
        effectiveFrom: true,
      },
    });
  }

  private mapSession(
    row: SelectedCashSession,
    liveExpected: ReturnType<typeof computeSessionExpectedBalances> | null,
    activeRate: {
      id: string;
      fromCurrency: string;
      toCurrency: string;
      rate: Prisma.Decimal;
      effectiveFrom: Date;
    } | null,
    counts: {
      paymentsCount: number;
      voidedPaymentsCount: number;
      movementsCount: number;
      driverSettlementsCount: number;
    },
  ) {
    const isClosed = row.status === CashSessionStatus.CLOSED;

    const expCashNio = isClosed
      ? (row.expectedCashNio ?? new Prisma.Decimal('0.00'))
      : (liveExpected?.expectedCashNio ?? row.openingCashNio);
    const expCashUsd = isClosed
      ? (row.expectedCashUsd ?? new Prisma.Decimal('0.00'))
      : (liveExpected?.expectedCashUsd ?? row.openingCashUsd);
    const expPosNio = isClosed
      ? (row.expectedDebitPosNio ?? new Prisma.Decimal('0.00'))
      : (liveExpected?.expectedDebitPosNio ?? new Prisma.Decimal('0.00'));
    const expPosUsd = isClosed
      ? (row.expectedDebitPosUsd ?? new Prisma.Decimal('0.00'))
      : (liveExpected?.expectedDebitPosUsd ?? new Prisma.Decimal('0.00'));

    let expectedConsolidatedNio: string | null = null;
    if (isClosed && row.closingExchangeRateSnapshot) {
      const r = row.closingExchangeRateSnapshot;
      expectedConsolidatedNio = expCashNio
        .plus(expCashUsd.mul(r).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP))
        .plus(expPosNio)
        .plus(expPosUsd.mul(r).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP))
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        .toFixed(2);
    } else if (liveExpected?.expectedConsolidatedNio) {
      expectedConsolidatedNio = liveExpected.expectedConsolidatedNio.toFixed(2);
    }

    const differenceCashNio =
      isClosed && row.countedCashNio !== null
        ? row.countedCashNio
            .minus(expCashNio)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null;
    const differenceCashUsd =
      isClosed && row.countedCashUsd !== null
        ? row.countedCashUsd
            .minus(expCashUsd)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null;
    const differenceDebitPosNio =
      isClosed && row.countedDebitPosNio !== null
        ? row.countedDebitPosNio
            .minus(expPosNio)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null;
    const differenceDebitPosUsd =
      isClosed && row.countedDebitPosUsd !== null
        ? row.countedDebitPosUsd
            .minus(expPosUsd)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
            .toFixed(2)
        : null;

    return {
      id: row.id,
      cashRegisterId: row.cashRegisterId,
      cashRegister: row.cashRegister,
      status: row.status,
      openingCashNio: row.openingCashNio.toFixed(2),
      openingCashUsd: row.openingCashUsd.toFixed(2),
      expectedCashNio: expCashNio.toFixed(2),
      expectedCashUsd: expCashUsd.toFixed(2),
      expectedDebitPosNio: expPosNio.toFixed(2),
      expectedDebitPosUsd: expPosUsd.toFixed(2),
      expectedConsolidatedNio,
      countedCashNio: row.countedCashNio ? row.countedCashNio.toFixed(2) : null,
      countedCashUsd: row.countedCashUsd ? row.countedCashUsd.toFixed(2) : null,
      countedDebitPosNio: row.countedDebitPosNio
        ? row.countedDebitPosNio.toFixed(2)
        : null,
      countedDebitPosUsd: row.countedDebitPosUsd
        ? row.countedDebitPosUsd.toFixed(2)
        : null,
      closingExchangeRateSnapshot: row.closingExchangeRateSnapshot
        ? row.closingExchangeRateSnapshot.toFixed(4)
        : null,
      consolidatedTotalNio: row.consolidatedTotalNio
        ? row.consolidatedTotalNio.toFixed(2)
        : null,
      differenceNio: row.differenceNio ? row.differenceNio.toFixed(2) : null,
      differenceCashNio,
      differenceCashUsd,
      differenceDebitPosNio,
      differenceDebitPosUsd,
      activeExchangeRate: activeRate
        ? {
            id: activeRate.id,
            rate: activeRate.rate.toFixed(4),
            effectiveFrom: activeRate.effectiveFrom,
          }
        : null,
      openedByUser: row.openedByUser,
      closedByUser: row.closedByUser,
      openedAt: row.openedAt,
      closedAt: row.closedAt,
      notes: row.notes,
      counts,
    };
  }

  private mapPayment(row: SelectedPayment) {
    return {
      id: row.id,
      paymentId: row.id,
      orderId: row.orderId,
      orderNumber: row.order.orderNumber,
      orderStatus: row.order.status,
      customerName: row.order.snapshotCustomerName,
      orderTotalNio: row.order.totalNio.toFixed(2),
      cashSessionId: row.cashSessionId,
      driverCashSettlementId: row.driverCashSettlementId,
      paymentMethod: row.paymentMethod,
      currency: row.currency,
      amountOriginal: row.amountOriginal.toFixed(2),
      exchangeRateId: row.exchangeRateId,
      exchangeRateApplied: row.exchangeRateApplied
        ? row.exchangeRateApplied.toFixed(4)
        : null,
      amountNio: row.amountNio.toFixed(2),
      changeNio: row.changeNio.toFixed(2),
      posReference: row.posReference,
      status: row.status,
      recordedByUser: row.recordedByUser,
      recordedAt: row.recordedAt,
    };
  }

  private mapMovement(row: SelectedCashMovement) {
    return {
      id: row.id,
      cashSessionId: row.cashSessionId,
      movementType: row.movementType,
      currency: row.currency,
      amountOriginal: row.amountOriginal.toFixed(2),
      exchangeRateApplied: row.exchangeRateApplied
        ? row.exchangeRateApplied.toFixed(4)
        : null,
      amountNio: row.amountNio.toFixed(2),
      direction: row.direction,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      notes: row.notes,
      createdByUser: row.createdByUser,
      createdAt: row.createdAt,
    };
  }

  private mapDriverSettlement(row: SelectedDriverCashSettlement) {
    return {
      id: row.id,
      cashSessionId: row.cashSessionId,
      driverId: row.driverId,
      driver: {
        id: row.driver.id,
        driverCode: row.driver.driverCode,
        fullName: row.driver.user.fullName,
      },
      receivedCashNio: row.receivedCashNio.toFixed(2),
      receivedCashUsd: row.receivedCashUsd.toFixed(2),
      receivedPosVouchersNio: row.receivedPosVouchersNio.toFixed(2),
      receivedPosVouchersUsd: row.receivedPosVouchersUsd.toFixed(2),
      settledByUser: row.settledByUser,
      settledAt: row.settledAt,
      notes: row.notes,
      payments: row.payments.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        orderNumber: p.order.orderNumber,
        paymentMethod: p.paymentMethod,
        amountOriginal: p.amountOriginal.toFixed(2),
        amountNio: p.amountNio.toFixed(2),
      })),
    };
  }
}
