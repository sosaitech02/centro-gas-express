import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnvConfig } from './common/config/env.validation';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { IdempotencyModule } from './infrastructure/idempotency/idempotency.module';
import { IdempotencyKeyGuard } from './infrastructure/idempotency/idempotency.guard';
import { EstablishmentContextGuard } from './common/guards/establishment-context.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { MustChangePasswordGuard } from './common/guards/must-change-password.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { CashPaymentsModule } from './modules/cash-payments/cash-payments.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CustomersLocationsModule } from './modules/customers-locations/customers-locations.module';
import { DispatchCommissionsModule } from './modules/dispatch-commissions/dispatch-commissions.module';
import { HealthModule } from './modules/health/health.module';
import { IamModule } from './modules/iam/iam.module';
import { InventoryPurchasingModule } from './modules/inventory-purchasing/inventory-purchasing.module';
import { OrdersModule } from './modules/orders/orders.module';
import { OrganizationSettingsModule } from './modules/organization-settings/organization-settings.module';
import { ReportsModule } from './modules/reports/reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnvConfig,
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          name: 'default',
          ttl: 60_000,
          limit: 120,
        },
      ],
    }),
    PrismaModule,
    IdempotencyModule,
    AuditModule,
    HealthModule,
    IamModule,
    OrganizationSettingsModule,
    CustomersLocationsModule,
    CatalogModule,
    OrdersModule,
    InventoryPurchasingModule,
    DispatchCommissionsModule,
    CashPaymentsModule,
    ReportsModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: RequestIdInterceptor },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: EstablishmentContextGuard },
    { provide: APP_GUARD, useClass: IdempotencyKeyGuard },
  ],
})
export class AppModule {}
