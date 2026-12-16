-- CreateEnum
CREATE TYPE "idempotency_status" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "establishment_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "operation_key" VARCHAR(120) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "status" "idempotency_status" NOT NULL DEFAULT 'IN_PROGRESS',
    "response_status" INTEGER,
    "response_body" JSONB,
    "resource_type" VARCHAR(64),
    "resource_id" VARCHAR(64),
    "lock_token" UUID NOT NULL,
    "locked_until" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_idempotency_keys_expires_at" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE INDEX "idx_idempotency_keys_active_lock" ON "idempotency_keys"("establishment_id", "status", "locked_until");

-- CreateIndex
CREATE UNIQUE INDEX "uq_idempotency_keys_scope" ON "idempotency_keys"("establishment_id", "actor_user_id", "operation_key", "idempotency_key");

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_actor_user_id_establishment_id_fkey" FOREIGN KEY ("actor_user_id", "establishment_id") REFERENCES "user_establishments"("user_id", "establishment_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integridad técnica DEC-013 (restricciones CHECK adicionales)
ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "chk_idempotency_keys_request_hash"
  CHECK ("request_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "chk_idempotency_keys_operation_key_not_empty"
  CHECK (btrim("operation_key") <> '');

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "chk_idempotency_keys_idempotency_key_range"
  CHECK (char_length("idempotency_key") BETWEEN 8 AND 128);

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "chk_idempotency_keys_response_status_range"
  CHECK ("response_status" IS NULL OR ("response_status" BETWEEN 100 AND 599));

ALTER TABLE "idempotency_keys"
  ADD CONSTRAINT "chk_idempotency_keys_status_consistency"
  CHECK (
    (
      "status" = 'COMPLETED'
      AND "response_status" IS NOT NULL
      AND "completed_at" IS NOT NULL
    )
    OR (
      "status" = 'IN_PROGRESS'
      AND "response_status" IS NULL
      AND "response_body" IS NULL
      AND "completed_at" IS NULL
    )
  );
