-- DEC-014: Pago previsto y cambio para despacho de motorizados (estrictamente aditivo)
-- Mantiene intactas las 41 tablas del esquema y todos los índices nativos previos.

-- AlterTable
ALTER TABLE "orders"
  ADD COLUMN "expected_payment_method" "PaymentMethod",
  ADD COLUMN "expected_tender_amount" DECIMAL(12,2),
  ADD COLUMN "expected_exchange_rate_snapshot" DECIMAL(10,4),
  ADD COLUMN "expected_change_nio" DECIMAL(12,2);

-- Check constraints no negativas / positivas (RNF-DAT-05, DEC-014)
ALTER TABLE "orders"
  ADD CONSTRAINT "chk_orders_expected_tender_amount_non_negative"
    CHECK ("expected_tender_amount" IS NULL OR "expected_tender_amount" >= 0),
  ADD CONSTRAINT "chk_orders_expected_exchange_rate_positive"
    CHECK ("expected_exchange_rate_snapshot" IS NULL OR "expected_exchange_rate_snapshot" > 0),
  ADD CONSTRAINT "chk_orders_expected_change_nio_non_negative"
    CHECK ("expected_change_nio" IS NULL OR "expected_change_nio" >= 0);
