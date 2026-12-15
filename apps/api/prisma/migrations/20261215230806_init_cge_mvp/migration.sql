-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('GENERAL_ADMIN', 'ACCOUNTING', 'DRIVER');

-- CreateEnum
CREATE TYPE "PhoneType" AS ENUM ('MOBILE', 'LANDLINE');

-- CreateEnum
CREATE TYPE "LocationStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'MERGED');

-- CreateEnum
CREATE TYPE "SaleMode" AS ENUM ('EXCHANGE', 'FULL_SALE', 'STANDARD');

-- CreateEnum
CREATE TYPE "OrderSourceChannel" AS ENUM ('PHONE', 'COUNTER', 'OTHER');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'VOIDED');

-- CreateEnum
CREATE TYPE "StockCondition" AS ENUM ('FULL', 'EMPTY', 'DAMAGED_LEAK', 'STANDARD');

-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('PURCHASE_IN', 'SUPPLIER_EMPTY_OUT', 'DISPATCH_OUT', 'DRIVER_RETURN_IN', 'COUNTER_SALE_OUT', 'COUNTER_EMPTY_IN', 'DAMAGED_REPLACEMENT_OUT', 'DAMAGED_RECEIVE_IN', 'AUTHORIZED_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "DriverCustodyMovementType" AS ENUM ('LOADED_FROM_STORE', 'DELIVERED_TO_CUSTOMER', 'EMPTY_COLLECTED', 'DAMAGED_COLLECTED', 'RETURNED_TO_STORE');

-- CreateEnum
CREATE TYPE "DeliveryType" AS ENUM ('STANDARD_ORDER', 'DAMAGED_REPLACEMENT');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('ASSIGNED', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ParticipantRole" AS ENUM ('PRINCIPAL', 'SUPPORT', 'SUBSTITUTE');

-- CreateEnum
CREATE TYPE "CommissionEntryStatus" AS ENUM ('ACCRUED', 'PENDING', 'SETTLED', 'ADJUSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "CommissionSettlementStatus" AS ENUM ('DRAFT', 'SETTLED', 'VOIDED');

-- CreateEnum
CREATE TYPE "CashSessionStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH_NIO', 'CASH_USD', 'DEBIT_POS_NIO', 'DEBIT_POS_USD');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('NIO', 'USD');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('RECORDED', 'VOIDED');

-- CreateEnum
CREATE TYPE "CashMovementType" AS ENUM ('PAYMENT_IN', 'DRIVER_SETTLEMENT_IN', 'COMMISSION_PAYOUT_OUT', 'EXPENSE_OUT', 'AUTHORIZED_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "CashDirection" AS ENUM ('IN', 'OUT');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(160) NOT NULL,
    "legal_name" VARCHAR(200),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "establishments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "logo_asset_path" VARCHAR(255),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "establishments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "establishment_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "location_probable_threshold" DECIMAL(5,4) NOT NULL DEFAULT 0.8500,
    "location_suggested_threshold" DECIMAL(5,4) NOT NULL DEFAULT 0.6000,
    "default_currency" VARCHAR(3) NOT NULL DEFAULT 'NIO',
    "updated_by_user_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "establishment_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "rate" DECIMAL(10,4) NOT NULL DEFAULT 0.1000,
    "split_policy" VARCHAR(30) NOT NULL DEFAULT 'EQUAL_50_50',
    "default_two_driver_weights" JSONB NOT NULL DEFAULT '{"PRINCIPAL":0.5,"SUPPORT":0.5}',
    "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "from_currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "to_currency" VARCHAR(3) NOT NULL DEFAULT 'NIO',
    "rate" DECIMAL(10,4) NOT NULL,
    "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "username" VARCHAR(60) NOT NULL,
    "email" VARCHAR(160),
    "full_name" VARCHAR(160) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "UserRole" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_establishments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "establishment_id" UUID NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_establishments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revocation_reason" VARCHAR(50),
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID,
    "actor_user_id" UUID,
    "actor_role" VARCHAR(30) NOT NULL,
    "module" VARCHAR(40) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB,
    "metadata" JSONB,
    "request_id" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "customer_code" VARCHAR(40) NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_phones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "raw_phone" VARCHAR(30) NOT NULL,
    "normalized_phone" VARCHAR(8) NOT NULL,
    "phone_type" "PhoneType" NOT NULL DEFAULT 'MOBILE',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_phones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "neighborhoods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "normalized_name" VARCHAR(120) NOT NULL,
    "municipality" VARCHAR(80) NOT NULL DEFAULT 'León',
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "neighborhoods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "location_code" VARCHAR(40) NOT NULL,
    "neighborhood_id" UUID,
    "primary_address" TEXT NOT NULL,
    "additional_references" TEXT,
    "normalized_primary_address" TEXT NOT NULL,
    "normalized_references" TEXT,
    "search_text_canonical" TEXT NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "contact_name" VARCHAR(120),
    "contact_phone" VARCHAR(30),
    "contact_role" VARCHAR(60),
    "status" "LocationStatus" NOT NULL DEFAULT 'ACTIVE',
    "merged_into_location_id" UUID,
    "merged_by_user_id" UUID,
    "merged_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "role_in_location" VARCHAR(50) NOT NULL DEFAULT 'TITULAR',
    "operational_alias" VARCHAR(120),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customer_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "default_color_name" VARCHAR(40),
    "default_color_hex" VARCHAR(7),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_sizes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "capacity_value" DECIMAL(10,2) NOT NULL,
    "capacity_unit" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_sizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "sku" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category_id" UUID NOT NULL,
    "brand_id" UUID,
    "size_id" UUID,
    "color_override" VARCHAR(40),
    "is_commissionable" BOOLEAN NOT NULL DEFAULT false,
    "tracks_empty_return" BOOLEAN NOT NULL DEFAULT false,
    "consumes_moto_capacity" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_prices" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sale_mode" "SaleMode" NOT NULL,
    "unit_price_nio" DECIMAL(12,2) NOT NULL,
    "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "order_number" VARCHAR(40) NOT NULL,
    "customer_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "snapshot_customer_name" VARCHAR(160) NOT NULL,
    "snapshot_primary_address" TEXT NOT NULL,
    "snapshot_additional_references" TEXT,
    "snapshot_neighborhood_name" VARCHAR(120),
    "source_channel" "OrderSourceChannel" NOT NULL DEFAULT 'PHONE',
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "sale_confirmed_at" TIMESTAMPTZ(3),
    "total_nio" DECIMAL(12,2) NOT NULL,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "assigned_at" TIMESTAMPTZ(3),
    "in_transit_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "total_duration_seconds" INTEGER,
    "transit_duration_seconds" INTEGER,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "fulfillment_mode" "SaleMode" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price_nio_snapshot" DECIMAL(12,2) NOT NULL,
    "line_total_nio" DECIMAL(12,2) NOT NULL,
    "is_commissionable_snapshot" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "from_status" VARCHAR(30),
    "to_status" VARCHAR(30) NOT NULL,
    "changed_by_user_id" UUID NOT NULL,
    "reason" TEXT,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "brand_id" UUID,
    "phone" VARCHAR(30),
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "purchase_number" VARCHAR(40) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_date" DATE NOT NULL,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "total_cost_nio" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "confirmed_by_user_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_received" INTEGER NOT NULL,
    "empties_returned_to_supplier" INTEGER NOT NULL DEFAULT 0,
    "unit_cost_nio" DECIMAL(12,2) NOT NULL,
    "line_total_nio" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_balances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "movement_type" "InventoryMovementType" NOT NULL,
    "quantity_delta" INTEGER NOT NULL,
    "balance_before" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reference_type" VARCHAR(40) NOT NULL,
    "reference_id" UUID NOT NULL,
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_custody_balances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_custody_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_custody_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stock_condition" "StockCondition" NOT NULL,
    "movement_type" "DriverCustodyMovementType" NOT NULL,
    "quantity_delta" INTEGER NOT NULL,
    "balance_before" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "delivery_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_custody_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drivers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "driver_code" VARCHAR(40) NOT NULL,
    "vehicle_plate" VARCHAR(30),
    "moto_cylinder_capacity" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "deactivated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "delivery_type" "DeliveryType" NOT NULL DEFAULT 'STANDARD_ORDER',
    "status" "DeliveryStatus" NOT NULL DEFAULT 'ASSIGNED',
    "assigned_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "in_transit_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "failure_reason" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_participants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "participant_role" "ParticipantRole" NOT NULL,
    "weight" DECIMAL(10,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "commission_rule_id" UUID NOT NULL,
    "participant_role" VARCHAR(20) NOT NULL,
    "rate_snapshot" DECIMAL(10,4) NOT NULL,
    "commissionable_base_nio" DECIMAL(12,2) NOT NULL,
    "pool_amount_nio" DECIMAL(12,2) NOT NULL,
    "weight_snapshot" DECIMAL(10,4) NOT NULL,
    "amount_nio" DECIMAL(12,2) NOT NULL,
    "status" "CommissionEntryStatus" NOT NULL DEFAULT 'ACCRUED',
    "settlement_id" UUID,
    "accrued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_settlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "settlement_number" VARCHAR(40) NOT NULL,
    "driver_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "total_entries_nio" DECIMAL(12,2) NOT NULL,
    "total_adjustments_nio" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "net_payable_nio" DECIMAL(12,2) NOT NULL,
    "status" "CommissionSettlementStatus" NOT NULL DEFAULT 'DRAFT',
    "prepared_by_user_id" UUID NOT NULL,
    "prepared_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settled_by_user_id" UUID,
    "settled_at" TIMESTAMPTZ(3),

    CONSTRAINT "commission_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_adjustments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "commission_entry_id" UUID,
    "settlement_id" UUID,
    "amount_nio" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "approved_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_registers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_registers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "cash_register_id" UUID NOT NULL,
    "opened_by_user_id" UUID NOT NULL,
    "closed_by_user_id" UUID,
    "status" "CashSessionStatus" NOT NULL DEFAULT 'OPEN',
    "opening_cash_nio" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "opening_cash_usd" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "expected_cash_nio" DECIMAL(12,2),
    "expected_cash_usd" DECIMAL(12,2),
    "expected_debit_pos_nio" DECIMAL(12,2),
    "expected_debit_pos_usd" DECIMAL(12,2),
    "counted_cash_nio" DECIMAL(12,2),
    "counted_cash_usd" DECIMAL(12,2),
    "counted_debit_pos_nio" DECIMAL(12,2),
    "counted_debit_pos_usd" DECIMAL(12,2),
    "closing_exchange_rate_snapshot" DECIMAL(10,4),
    "consolidated_total_nio" DECIMAL(12,2),
    "difference_nio" DECIMAL(12,2),
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),
    "notes" TEXT,

    CONSTRAINT "cash_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "cash_session_id" UUID,
    "driver_cash_settlement_id" UUID,
    "payment_method" "PaymentMethod" NOT NULL,
    "currency" "Currency" NOT NULL,
    "amount_original" DECIMAL(12,2) NOT NULL,
    "exchange_rate_id" UUID,
    "exchange_rate_applied" DECIMAL(10,4),
    "amount_nio" DECIMAL(12,2) NOT NULL,
    "change_nio" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "pos_reference" VARCHAR(80),
    "status" "PaymentStatus" NOT NULL DEFAULT 'RECORDED',
    "recorded_by_user_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_movements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "cash_session_id" UUID NOT NULL,
    "movement_type" "CashMovementType" NOT NULL,
    "currency" "Currency" NOT NULL,
    "amount_original" DECIMAL(12,2) NOT NULL,
    "exchange_rate_applied" DECIMAL(10,4),
    "amount_nio" DECIMAL(12,2) NOT NULL,
    "direction" "CashDirection" NOT NULL,
    "reference_type" VARCHAR(40),
    "reference_id" UUID,
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_cash_settlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "driver_id" UUID NOT NULL,
    "cash_session_id" UUID NOT NULL,
    "received_cash_nio" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "received_cash_usd" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "received_pos_vouchers_nio" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "received_pos_vouchers_usd" DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    "settled_by_user_id" UUID NOT NULL,
    "settled_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,

    CONSTRAINT "driver_cash_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "establishments_code_key" ON "establishments"("code");

-- CreateIndex
CREATE UNIQUE INDEX "establishments_slug_key" ON "establishments"("slug");

-- CreateIndex
CREATE INDEX "establishments_organization_id_idx" ON "establishments"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "establishment_settings_establishment_id_key" ON "establishment_settings"("establishment_id");

-- CreateIndex
CREATE INDEX "commission_rules_establishment_id_effective_from_idx" ON "commission_rules"("establishment_id", "effective_from" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "commission_rules_establishment_id_id_key" ON "commission_rules"("establishment_id", "id");

-- CreateIndex
CREATE INDEX "exchange_rates_establishment_id_effective_from_idx" ON "exchange_rates"("establishment_id", "effective_from" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "exchange_rates_establishment_id_id_key" ON "exchange_rates"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "user_establishments_establishment_id_is_active_idx" ON "user_establishments"("establishment_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "user_establishments_user_id_establishment_id_key" ON "user_establishments"("user_id", "establishment_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_revoked_at_idx" ON "refresh_tokens"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "audit_logs_establishment_id_created_at_idx" ON "audit_logs"("establishment_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "customers_establishment_id_is_active_idx" ON "customers"("establishment_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "customers_establishment_id_id_key" ON "customers"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_establishment_id_customer_code_key" ON "customers"("establishment_id", "customer_code");

-- CreateIndex
CREATE INDEX "customer_phones_establishment_id_normalized_phone_idx" ON "customer_phones"("establishment_id", "normalized_phone");

-- CreateIndex
CREATE UNIQUE INDEX "customer_phones_establishment_id_customer_id_normalized_pho_key" ON "customer_phones"("establishment_id", "customer_id", "normalized_phone");

-- CreateIndex
CREATE UNIQUE INDEX "neighborhoods_establishment_id_id_key" ON "neighborhoods"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "neighborhoods_establishment_id_normalized_name_key" ON "neighborhoods"("establishment_id", "normalized_name");

-- CreateIndex
CREATE INDEX "locations_establishment_id_neighborhood_id_status_idx" ON "locations"("establishment_id", "neighborhood_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "locations_establishment_id_id_key" ON "locations"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "locations_establishment_id_location_code_key" ON "locations"("establishment_id", "location_code");

-- CreateIndex
CREATE INDEX "customer_locations_establishment_id_location_id_idx" ON "customer_locations"("establishment_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_locations_establishment_id_customer_id_location_id_key" ON "customer_locations"("establishment_id", "customer_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_establishment_id_id_key" ON "product_categories"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_establishment_id_code_key" ON "product_categories"("establishment_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "brands_establishment_id_id_key" ON "brands"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "brands_establishment_id_code_key" ON "brands"("establishment_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "product_sizes_establishment_id_id_key" ON "product_sizes"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "product_sizes_establishment_id_label_key" ON "product_sizes"("establishment_id", "label");

-- CreateIndex
CREATE INDEX "products_establishment_id_is_active_category_id_idx" ON "products"("establishment_id", "is_active", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_establishment_id_id_key" ON "products"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "products_establishment_id_sku_key" ON "products"("establishment_id", "sku");

-- CreateIndex
CREATE INDEX "product_prices_establishment_id_product_id_sale_mode_effect_idx" ON "product_prices"("establishment_id", "product_id", "sale_mode", "effective_from" DESC);

-- CreateIndex
CREATE INDEX "orders_establishment_id_status_created_at_idx" ON "orders"("establishment_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_establishment_id_customer_id_created_at_idx" ON "orders"("establishment_id", "customer_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "orders_establishment_id_id_key" ON "orders"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_establishment_id_order_number_key" ON "orders"("establishment_id", "order_number");

-- CreateIndex
CREATE INDEX "order_items_establishment_id_order_id_idx" ON "order_items"("establishment_id", "order_id");

-- CreateIndex
CREATE INDEX "order_status_history_establishment_id_order_id_changed_at_idx" ON "order_status_history"("establishment_id", "order_id", "changed_at" DESC);

-- CreateIndex
CREATE INDEX "suppliers_establishment_id_is_active_idx" ON "suppliers"("establishment_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_establishment_id_id_key" ON "suppliers"("establishment_id", "id");

-- CreateIndex
CREATE INDEX "purchases_establishment_id_purchase_date_idx" ON "purchases"("establishment_id", "purchase_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "purchases_establishment_id_id_key" ON "purchases"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchases_establishment_id_purchase_number_key" ON "purchases"("establishment_id", "purchase_number");

-- CreateIndex
CREATE INDEX "purchase_items_establishment_id_purchase_id_idx" ON "purchase_items"("establishment_id", "purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_balances_establishment_id_product_id_stock_condit_key" ON "inventory_balances"("establishment_id", "product_id", "stock_condition");

-- CreateIndex
CREATE INDEX "inventory_movements_establishment_id_product_id_stock_condi_idx" ON "inventory_movements"("establishment_id", "product_id", "stock_condition", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "driver_custody_balances_establishment_id_driver_id_product__key" ON "driver_custody_balances"("establishment_id", "driver_id", "product_id", "stock_condition");

-- CreateIndex
CREATE INDEX "driver_custody_movements_establishment_id_driver_id_created_idx" ON "driver_custody_movements"("establishment_id", "driver_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "drivers_user_id_key" ON "drivers"("user_id");

-- CreateIndex
CREATE INDEX "drivers_establishment_id_is_active_idx" ON "drivers"("establishment_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_establishment_id_id_key" ON "drivers"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_establishment_id_driver_code_key" ON "drivers"("establishment_id", "driver_code");

-- CreateIndex
CREATE INDEX "deliveries_establishment_id_status_assigned_at_idx" ON "deliveries"("establishment_id", "status", "assigned_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_establishment_id_id_key" ON "deliveries"("establishment_id", "id");

-- CreateIndex
CREATE INDEX "delivery_participants_establishment_id_driver_id_delivery_i_idx" ON "delivery_participants"("establishment_id", "driver_id", "delivery_id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_participants_establishment_id_delivery_id_driver_i_key" ON "delivery_participants"("establishment_id", "delivery_id", "driver_id");

-- CreateIndex
CREATE INDEX "commission_entries_establishment_id_driver_id_status_accrue_idx" ON "commission_entries"("establishment_id", "driver_id", "status", "accrued_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "commission_entries_establishment_id_id_key" ON "commission_entries"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_entries_delivery_id_driver_id_key" ON "commission_entries"("delivery_id", "driver_id");

-- CreateIndex
CREATE INDEX "commission_settlements_establishment_id_driver_id_status_idx" ON "commission_settlements"("establishment_id", "driver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "commission_settlements_establishment_id_id_key" ON "commission_settlements"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_settlements_establishment_id_settlement_number_key" ON "commission_settlements"("establishment_id", "settlement_number");

-- CreateIndex
CREATE INDEX "commission_adjustments_establishment_id_driver_id_created_a_idx" ON "commission_adjustments"("establishment_id", "driver_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "cash_registers_establishment_id_id_key" ON "cash_registers"("establishment_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_registers_establishment_id_code_key" ON "cash_registers"("establishment_id", "code");

-- CreateIndex
CREATE INDEX "cash_sessions_establishment_id_cash_register_id_status_idx" ON "cash_sessions"("establishment_id", "cash_register_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cash_sessions_establishment_id_id_key" ON "cash_sessions"("establishment_id", "id");

-- CreateIndex
CREATE INDEX "payments_establishment_id_recorded_at_payment_method_idx" ON "payments"("establishment_id", "recorded_at" DESC, "payment_method");

-- CreateIndex
CREATE INDEX "cash_movements_establishment_id_cash_session_id_created_at_idx" ON "cash_movements"("establishment_id", "cash_session_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "driver_cash_settlements_establishment_id_cash_session_id_dr_idx" ON "driver_cash_settlements"("establishment_id", "cash_session_id", "driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_cash_settlements_establishment_id_id_key" ON "driver_cash_settlements"("establishment_id", "id");

-- AddForeignKey
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishment_settings" ADD CONSTRAINT "establishment_settings_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishment_settings" ADD CONSTRAINT "establishment_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_establishments" ADD CONSTRAINT "user_establishments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_establishments" ADD CONSTRAINT "user_establishments_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_phones" ADD CONSTRAINT "customer_phones_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_phones" ADD CONSTRAINT "customer_phones_establishment_id_customer_id_fkey" FOREIGN KEY ("establishment_id", "customer_id") REFERENCES "customers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "neighborhoods" ADD CONSTRAINT "neighborhoods_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_establishment_id_neighborhood_id_fkey" FOREIGN KEY ("establishment_id", "neighborhood_id") REFERENCES "neighborhoods"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_establishment_id_merged_into_location_id_fkey" FOREIGN KEY ("establishment_id", "merged_into_location_id") REFERENCES "locations"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_merged_by_user_id_fkey" FOREIGN KEY ("merged_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_locations" ADD CONSTRAINT "customer_locations_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_locations" ADD CONSTRAINT "customer_locations_establishment_id_customer_id_fkey" FOREIGN KEY ("establishment_id", "customer_id") REFERENCES "customers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_locations" ADD CONSTRAINT "customer_locations_establishment_id_location_id_fkey" FOREIGN KEY ("establishment_id", "location_id") REFERENCES "locations"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_sizes" ADD CONSTRAINT "product_sizes_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_establishment_id_category_id_fkey" FOREIGN KEY ("establishment_id", "category_id") REFERENCES "product_categories"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_establishment_id_brand_id_fkey" FOREIGN KEY ("establishment_id", "brand_id") REFERENCES "brands"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_establishment_id_size_id_fkey" FOREIGN KEY ("establishment_id", "size_id") REFERENCES "product_sizes"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_prices" ADD CONSTRAINT "product_prices_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_establishment_id_customer_id_fkey" FOREIGN KEY ("establishment_id", "customer_id") REFERENCES "customers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_establishment_id_location_id_fkey" FOREIGN KEY ("establishment_id", "location_id") REFERENCES "locations"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_establishment_id_order_id_fkey" FOREIGN KEY ("establishment_id", "order_id") REFERENCES "orders"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_establishment_id_order_id_fkey" FOREIGN KEY ("establishment_id", "order_id") REFERENCES "orders"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_establishment_id_brand_id_fkey" FOREIGN KEY ("establishment_id", "brand_id") REFERENCES "brands"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_establishment_id_supplier_id_fkey" FOREIGN KEY ("establishment_id", "supplier_id") REFERENCES "suppliers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_establishment_id_purchase_id_fkey" FOREIGN KEY ("establishment_id", "purchase_id") REFERENCES "purchases"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_balances" ADD CONSTRAINT "driver_custody_balances_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_balances" ADD CONSTRAINT "driver_custody_balances_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_balances" ADD CONSTRAINT "driver_custody_balances_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_movements" ADD CONSTRAINT "driver_custody_movements_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_movements" ADD CONSTRAINT "driver_custody_movements_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_movements" ADD CONSTRAINT "driver_custody_movements_establishment_id_product_id_fkey" FOREIGN KEY ("establishment_id", "product_id") REFERENCES "products"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_movements" ADD CONSTRAINT "driver_custody_movements_establishment_id_delivery_id_fkey" FOREIGN KEY ("establishment_id", "delivery_id") REFERENCES "deliveries"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_custody_movements" ADD CONSTRAINT "driver_custody_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_establishment_id_order_id_fkey" FOREIGN KEY ("establishment_id", "order_id") REFERENCES "orders"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_participants" ADD CONSTRAINT "delivery_participants_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_participants" ADD CONSTRAINT "delivery_participants_establishment_id_delivery_id_fkey" FOREIGN KEY ("establishment_id", "delivery_id") REFERENCES "deliveries"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_participants" ADD CONSTRAINT "delivery_participants_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_delivery_id_fkey" FOREIGN KEY ("establishment_id", "delivery_id") REFERENCES "deliveries"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_order_id_fkey" FOREIGN KEY ("establishment_id", "order_id") REFERENCES "orders"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_commission_rule_id_fkey" FOREIGN KEY ("establishment_id", "commission_rule_id") REFERENCES "commission_rules"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_establishment_id_settlement_id_fkey" FOREIGN KEY ("establishment_id", "settlement_id") REFERENCES "commission_settlements"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_prepared_by_user_id_fkey" FOREIGN KEY ("prepared_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_settled_by_user_id_fkey" FOREIGN KEY ("settled_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_establishment_id_commission_entry_i_fkey" FOREIGN KEY ("establishment_id", "commission_entry_id") REFERENCES "commission_entries"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_establishment_id_settlement_id_fkey" FOREIGN KEY ("establishment_id", "settlement_id") REFERENCES "commission_settlements"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_adjustments" ADD CONSTRAINT "commission_adjustments_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_establishment_id_cash_register_id_fkey" FOREIGN KEY ("establishment_id", "cash_register_id") REFERENCES "cash_registers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_opened_by_user_id_fkey" FOREIGN KEY ("opened_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_establishment_id_order_id_fkey" FOREIGN KEY ("establishment_id", "order_id") REFERENCES "orders"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_establishment_id_cash_session_id_fkey" FOREIGN KEY ("establishment_id", "cash_session_id") REFERENCES "cash_sessions"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_establishment_id_driver_cash_settlement_id_fkey" FOREIGN KEY ("establishment_id", "driver_cash_settlement_id") REFERENCES "driver_cash_settlements"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_establishment_id_exchange_rate_id_fkey" FOREIGN KEY ("establishment_id", "exchange_rate_id") REFERENCES "exchange_rates"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_establishment_id_cash_session_id_fkey" FOREIGN KEY ("establishment_id", "cash_session_id") REFERENCES "cash_sessions"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_cash_settlements" ADD CONSTRAINT "driver_cash_settlements_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_cash_settlements" ADD CONSTRAINT "driver_cash_settlements_establishment_id_driver_id_fkey" FOREIGN KEY ("establishment_id", "driver_id") REFERENCES "drivers"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_cash_settlements" ADD CONSTRAINT "driver_cash_settlements_establishment_id_cash_session_id_fkey" FOREIGN KEY ("establishment_id", "cash_session_id") REFERENCES "cash_sessions"("establishment_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_cash_settlements" ADD CONSTRAINT "driver_cash_settlements_settled_by_user_id_fkey" FOREIGN KEY ("settled_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- EXTENSIONES PORTABLES POSTGRESQL (pg_trgm + unaccent — PROP-OQ-006)
-- =============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- =============================================================================
-- RESTRICCIONES CHECK (>= 0 / > 0 / FORMATOS — RNF-DAT-05)
-- Preserva signo en ajustes auditados (commission_adjustments.amount_nio,
-- inventory_movements.quantity_delta, driver_custody_movements.quantity_delta).
-- =============================================================================

ALTER TABLE "establishment_settings"
  ADD CONSTRAINT "chk_establishment_settings_probable_threshold"
    CHECK ("location_probable_threshold" > 0 AND "location_probable_threshold" <= 1),
  ADD CONSTRAINT "chk_establishment_settings_suggested_threshold"
    CHECK ("location_suggested_threshold" > 0 AND "location_suggested_threshold" < "location_probable_threshold");

ALTER TABLE "commission_rules"
  ADD CONSTRAINT "chk_commission_rules_rate"
    CHECK ("rate" >= 0 AND "rate" <= 1);

ALTER TABLE "exchange_rates"
  ADD CONSTRAINT "chk_exchange_rates_rate_positive"
    CHECK ("rate" > 0);

ALTER TABLE "customer_phones"
  ADD CONSTRAINT "chk_customer_phones_ni_8_digits"
    CHECK ("normalized_phone" ~ '^[0-9]{8}$');

ALTER TABLE "product_sizes"
  ADD CONSTRAINT "chk_product_sizes_capacity_positive"
    CHECK ("capacity_value" > 0);

ALTER TABLE "product_prices"
  ADD CONSTRAINT "chk_product_prices_unit_price_non_negative"
    CHECK ("unit_price_nio" >= 0);

ALTER TABLE "orders"
  ADD CONSTRAINT "chk_orders_total_non_negative"
    CHECK ("total_nio" >= 0),
  ADD CONSTRAINT "chk_orders_total_duration_non_negative"
    CHECK ("total_duration_seconds" IS NULL OR "total_duration_seconds" >= 0),
  ADD CONSTRAINT "chk_orders_transit_duration_non_negative"
    CHECK ("transit_duration_seconds" IS NULL OR "transit_duration_seconds" >= 0);

ALTER TABLE "order_items"
  ADD CONSTRAINT "chk_order_items_quantity_positive"
    CHECK ("quantity" > 0),
  ADD CONSTRAINT "chk_order_items_unit_price_non_negative"
    CHECK ("unit_price_nio_snapshot" >= 0),
  ADD CONSTRAINT "chk_order_items_line_total_non_negative"
    CHECK ("line_total_nio" >= 0);

ALTER TABLE "purchases"
  ADD CONSTRAINT "chk_purchases_total_cost_non_negative"
    CHECK ("total_cost_nio" >= 0);

ALTER TABLE "purchase_items"
  ADD CONSTRAINT "chk_purchase_items_qty_received_positive"
    CHECK ("quantity_received" > 0),
  ADD CONSTRAINT "chk_purchase_items_empties_non_negative"
    CHECK ("empties_returned_to_supplier" >= 0),
  ADD CONSTRAINT "chk_purchase_items_unit_cost_non_negative"
    CHECK ("unit_cost_nio" >= 0),
  ADD CONSTRAINT "chk_purchase_items_line_total_non_negative"
    CHECK ("line_total_nio" >= 0);

ALTER TABLE "inventory_balances"
  ADD CONSTRAINT "chk_inventory_balances_quantity_non_negative"
    CHECK ("quantity" >= 0);

ALTER TABLE "inventory_movements"
  ADD CONSTRAINT "chk_inventory_movements_delta_non_zero"
    CHECK ("quantity_delta" <> 0),
  ADD CONSTRAINT "chk_inventory_movements_balance_before_non_negative"
    CHECK ("balance_before" >= 0),
  ADD CONSTRAINT "chk_inventory_movements_balance_after_non_negative"
    CHECK ("balance_after" >= 0);

ALTER TABLE "driver_custody_balances"
  ADD CONSTRAINT "chk_driver_custody_balances_quantity_non_negative"
    CHECK ("quantity" >= 0);

ALTER TABLE "driver_custody_movements"
  ADD CONSTRAINT "chk_driver_custody_movements_delta_non_zero"
    CHECK ("quantity_delta" <> 0),
  ADD CONSTRAINT "chk_driver_custody_movements_balance_before_non_negative"
    CHECK ("balance_before" >= 0),
  ADD CONSTRAINT "chk_driver_custody_movements_balance_after_non_negative"
    CHECK ("balance_after" >= 0);

ALTER TABLE "drivers"
  ADD CONSTRAINT "chk_drivers_capacity_positive"
    CHECK ("moto_cylinder_capacity" IS NULL OR "moto_cylinder_capacity" > 0);

ALTER TABLE "delivery_participants"
  ADD CONSTRAINT "chk_delivery_participants_weight_range"
    CHECK ("weight" > 0 AND "weight" <= 1);

ALTER TABLE "commission_entries"
  ADD CONSTRAINT "chk_commission_entries_rate_non_negative"
    CHECK ("rate_snapshot" >= 0),
  ADD CONSTRAINT "chk_commission_entries_base_non_negative"
    CHECK ("commissionable_base_nio" >= 0),
  ADD CONSTRAINT "chk_commission_entries_pool_non_negative"
    CHECK ("pool_amount_nio" >= 0),
  ADD CONSTRAINT "chk_commission_entries_weight_range"
    CHECK ("weight_snapshot" > 0 AND "weight_snapshot" <= 1),
  ADD CONSTRAINT "chk_commission_entries_amount_non_negative"
    CHECK ("amount_nio" >= 0);

ALTER TABLE "commission_settlements"
  ADD CONSTRAINT "chk_commission_settlements_entries_non_negative"
    CHECK ("total_entries_nio" >= 0),
  ADD CONSTRAINT "chk_commission_settlements_net_non_negative"
    CHECK ("net_payable_nio" >= 0),
  ADD CONSTRAINT "chk_commission_settlements_period_valid"
    CHECK ("period_end" >= "period_start");

ALTER TABLE "commission_adjustments"
  ADD CONSTRAINT "chk_commission_adjustments_non_zero"
    CHECK ("amount_nio" <> 0);

ALTER TABLE "cash_sessions"
  ADD CONSTRAINT "chk_cash_sessions_opening_nio_non_negative"
    CHECK ("opening_cash_nio" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_opening_usd_non_negative"
    CHECK ("opening_cash_usd" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_counted_nio_non_negative"
    CHECK ("counted_cash_nio" IS NULL OR "counted_cash_nio" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_counted_usd_non_negative"
    CHECK ("counted_cash_usd" IS NULL OR "counted_cash_usd" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_counted_pos_nio_non_negative"
    CHECK ("counted_debit_pos_nio" IS NULL OR "counted_debit_pos_nio" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_counted_pos_usd_non_negative"
    CHECK ("counted_debit_pos_usd" IS NULL OR "counted_debit_pos_usd" >= 0),
  ADD CONSTRAINT "chk_cash_sessions_closing_rate_positive"
    CHECK ("closing_exchange_rate_snapshot" IS NULL OR "closing_exchange_rate_snapshot" > 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "chk_payments_amount_original_positive"
    CHECK ("amount_original" > 0),
  ADD CONSTRAINT "chk_payments_amount_nio_positive"
    CHECK ("amount_nio" > 0),
  ADD CONSTRAINT "chk_payments_change_nio_non_negative"
    CHECK ("change_nio" >= 0),
  ADD CONSTRAINT "chk_payments_exchange_rate_positive"
    CHECK ("exchange_rate_applied" IS NULL OR "exchange_rate_applied" > 0),
  ADD CONSTRAINT "chk_payments_usd_requires_rate"
    CHECK ("currency" <> 'USD' OR "exchange_rate_applied" IS NOT NULL);

ALTER TABLE "cash_movements"
  ADD CONSTRAINT "chk_cash_movements_amount_original_positive"
    CHECK ("amount_original" > 0),
  ADD CONSTRAINT "chk_cash_movements_amount_nio_positive"
    CHECK ("amount_nio" > 0),
  ADD CONSTRAINT "chk_cash_movements_exchange_rate_positive"
    CHECK ("exchange_rate_applied" IS NULL OR "exchange_rate_applied" > 0);

ALTER TABLE "driver_cash_settlements"
  ADD CONSTRAINT "chk_driver_cash_settlements_nio_non_negative"
    CHECK ("received_cash_nio" >= 0),
  ADD CONSTRAINT "chk_driver_cash_settlements_usd_non_negative"
    CHECK ("received_cash_usd" >= 0),
  ADD CONSTRAINT "chk_driver_cash_settlements_pos_nio_non_negative"
    CHECK ("received_pos_vouchers_nio" >= 0),
  ADD CONSTRAINT "chk_driver_cash_settlements_pos_usd_non_negative"
    CHECK ("received_pos_vouchers_usd" >= 0);

-- =============================================================================
-- ÍNDICE GIN TRIGRAMAS E ÍNDICES ÚNICOS PARCIALES NATIVOS
-- =============================================================================

CREATE INDEX "idx_locations_search_text_canonical_trgm"
  ON "locations" USING GIN ("search_text_canonical" gin_trgm_ops);

CREATE UNIQUE INDEX "uq_cash_sessions_one_open_per_register"
  ON "cash_sessions" ("establishment_id", "cash_register_id")
  WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX "uq_commission_rules_active_per_establishment"
  ON "commission_rules" ("establishment_id")
  WHERE "effective_to" IS NULL;

CREATE UNIQUE INDEX "uq_exchange_rates_active_per_establishment"
  ON "exchange_rates" ("establishment_id", "from_currency", "to_currency")
  WHERE "effective_to" IS NULL;

CREATE UNIQUE INDEX "uq_product_prices_active_per_mode"
  ON "product_prices" ("establishment_id", "product_id", "sale_mode")
  WHERE "effective_to" IS NULL;

CREATE UNIQUE INDEX "uq_customer_locations_primary_per_customer"
  ON "customer_locations" ("establishment_id", "customer_id")
  WHERE "is_primary" = true AND "is_active" = true;
