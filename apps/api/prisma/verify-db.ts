import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CheckResult {
  name: string;
  status: 'PASS' | 'FAIL';
  detail: string;
}

async function main() {
  const results: CheckResult[] = [];

  // 1. Exact count of 41 tables in public schema (excluding _prisma_migrations): 40 MVP + idempotency_keys (DEC-013)
  const tables = await prisma.$queryRaw<Array<{ table_name: string }>>`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name;
  `;
  const tableNames = tables.map((t) => t.table_name);
  const hasIdempotencyTable = tableNames.includes('idempotency_keys');
  const nonIdempotencyCount = tableNames.filter((n) => n !== 'idempotency_keys').length;
  results.push({
    name: 'Conteo exacto de 41 tablas (40 MVP + idempotency_keys DEC-013) en public',
    status:
      tableNames.length === 41 && hasIdempotencyTable && nonIdempotencyCount === 40
        ? 'PASS'
        : 'FAIL',
    detail: `Encontradas ${tableNames.length} tablas (esperadas: 41); idempotency_keys=${hasIdempotencyTable}; tablas MVP previas=${nonIdempotencyCount} (esperadas: 40)`,
  });

  // Verify zero Supabase auth tables and zero commercial credit / ACH tables
  const supabaseSchemas = await prisma.$queryRaw<Array<{ table_schema: string; table_name: string }>>`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE (table_schema = 'auth' AND table_name = 'users')
       OR (table_schema = 'public' AND table_name ~* '(credit|receivable|fiado|ach_|gateway_webhook)');
  `;
  results.push({
    name: 'Ausencia de tablas de Supabase (auth.users) y exclusiones MVP (crédito/ACH)',
    status: supabaseSchemas.length === 0 ? 'PASS' : 'FAIL',
    detail: supabaseSchemas.length === 0 ? '0 tablas ajenas o excluidas' : JSON.stringify(supabaseSchemas),
  });

  // 2. Extensions pg_trgm & unaccent installed and operational
  const exts = await prisma.$queryRaw<Array<{ extname: string }>>`
    SELECT extname FROM pg_extension WHERE extname IN ('pg_trgm', 'unaccent') ORDER BY extname;
  `;
  const sim = await prisma.$queryRaw<Array<{ sim: number; clean: string }>>`
    SELECT similarity('1 cuadra al oeste', '1 cuadra oeste')::float8 AS sim,
           unaccent('Sutiabá León') AS clean;
  `;
  const extsOk =
    exts.length === 2 &&
    sim.length === 1 &&
    sim[0].sim > 0.5 &&
    sim[0].clean === 'Sutiaba Leon';
  results.push({
    name: 'Extensiones pg_trgm y unaccent operativas',
    status: extsOk ? 'PASS' : 'FAIL',
    detail: `Extensiones: [${exts.map((e) => e.extname).join(', ')}], similarity=${sim[0]?.sim?.toFixed(4)}, unaccent='${sim[0]?.clean}'`,
  });

  // Verify GIN trigram index & partial unique indexes
  const specialIndexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public'
      AND indexname IN (
        'idx_locations_search_text_canonical_trgm',
        'uq_cash_sessions_one_open_per_register',
        'uq_commission_rules_active_per_establishment',
        'uq_exchange_rates_active_per_establishment',
        'uq_product_prices_active_per_mode',
        'uq_customer_locations_primary_per_customer'
      )
    ORDER BY indexname;
  `;
  results.push({
    name: 'Índices GIN trigramas e índices únicos parciales nativos',
    status: specialIndexes.length === 6 ? 'PASS' : 'FAIL',
    detail: `Presentes ${specialIndexes.length}/6: ${specialIndexes.map((i) => i.indexname).join(', ')}`,
  });

  // Verify DEC-013 idempotency_keys enum, columns, indexes, FKs and CHECK constraints
  const idempotencyEnum = await prisma.$queryRaw<
    Array<{ typname: string; labels: string[] }>
  >`
    SELECT t.typname, array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'idempotency_status' AND t.typtype = 'e'
    GROUP BY t.typname;
  `;
  const idempotencyColumns = await prisma.$queryRaw<
    Array<{
      column_name: string;
      type_name: string;
      max_len: string;
      is_nullable: string;
    }>
  >`
    SELECT column_name,
           CASE WHEN data_type = 'USER-DEFINED' THEN udt_name ELSE data_type END AS type_name,
           COALESCE(character_maximum_length::text, '-') AS max_len,
           is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'idempotency_keys'
    ORDER BY ordinal_position;
  `;
  const expectedColumns = [
    'id:uuid:-:NO',
    'establishment_id:uuid:-:NO',
    'actor_user_id:uuid:-:NO',
    'operation_key:character varying:120:NO',
    'idempotency_key:character varying:128:NO',
    'request_hash:character:64:NO',
    'status:idempotency_status:-:NO',
    'response_status:integer:-:YES',
    'response_body:jsonb:-:YES',
    'resource_type:character varying:64:YES',
    'resource_id:character varying:64:YES',
    'lock_token:uuid:-:NO',
    'locked_until:timestamp with time zone:-:NO',
    'completed_at:timestamp with time zone:-:YES',
    'expires_at:timestamp with time zone:-:NO',
    'created_at:timestamp with time zone:-:NO',
    'updated_at:timestamp with time zone:-:NO',
  ];
  const columnSignatures = idempotencyColumns.map(
    (c) => `${c.column_name}:${c.type_name}:${c.max_len}:${c.is_nullable}`,
  );
  const columnsOk =
    columnSignatures.length === expectedColumns.length &&
    expectedColumns.every((c) => columnSignatures.includes(c));
  const idempotencyIndexes = await prisma.$queryRaw<Array<{ indexname: string }>>`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'idempotency_keys'
      AND indexname IN (
        'uq_idempotency_keys_scope',
        'idx_idempotency_keys_expires_at',
        'idx_idempotency_keys_active_lock'
      )
    ORDER BY indexname;
  `;
  const idempotencyFks = await prisma.$queryRaw<Array<{ conname: string }>>`
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'idempotency_keys' AND c.contype = 'f'
    ORDER BY c.conname;
  `;
  const idempotencyChecks = await prisma.$queryRaw<Array<{ conname: string }>>`
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'idempotency_keys' AND c.contype = 'c'
    ORDER BY c.conname;
  `;
  const expectedFks = [
    'idempotency_keys_establishment_id_fkey',
    'idempotency_keys_actor_user_id_fkey',
    'idempotency_keys_actor_user_id_establishment_id_fkey',
  ];
  const expectedChecks = [
    'chk_idempotency_keys_request_hash',
    'chk_idempotency_keys_operation_key_not_empty',
    'chk_idempotency_keys_idempotency_key_range',
    'chk_idempotency_keys_response_status_range',
    'chk_idempotency_keys_status_consistency',
  ];
  const fkNames = idempotencyFks.map((f) => f.conname);
  const checkNames = idempotencyChecks.map((c) => c.conname);
  const enumOk =
    idempotencyEnum.length === 1 &&
    idempotencyEnum[0].labels.join(',') === 'IN_PROGRESS,COMPLETED';
  const fksOk =
    fkNames.length === expectedFks.length &&
    expectedFks.every((f) => fkNames.includes(f));
  const checksOk =
    checkNames.length === expectedChecks.length &&
    expectedChecks.every((c) => checkNames.includes(c));
  const idempotencyOk =
    enumOk &&
    columnsOk &&
    idempotencyIndexes.length === 3 &&
    fksOk &&
    checksOk;
  results.push({
    name: 'Estructura idempotency_keys (DEC-013): enum, columnas, índices, FK y CHECK',
    status: idempotencyOk ? 'PASS' : 'FAIL',
    detail: `enum=${enumOk ? 'idempotency_status(IN_PROGRESS,COMPLETED)' : 'INVÁLIDO'}, columnas=${columnSignatures.length}/${expectedColumns.length} (${columnsOk ? 'OK' : 'DIFERENCIA'}), índices=${idempotencyIndexes.length}/3, FK=${fkNames.length}/${expectedFks.length} [${fkNames.join(', ')}], CHECK=${checkNames.length}/${expectedChecks.length} [${checkNames.join(', ')}]`,
  });

  // Verify DEC-014 additive columns & CHECK constraints on orders (41 tables unchanged)
  const orderDec014Cols = await prisma.$queryRaw<
    Array<{
      column_name: string;
      type_name: string;
      is_nullable: string;
    }>
  >`
    SELECT column_name,
           CASE WHEN data_type = 'USER-DEFINED' THEN udt_name ELSE data_type END AS type_name,
           is_nullable
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'orders'
      AND column_name IN (
        'expected_payment_method',
        'expected_tender_amount',
        'expected_exchange_rate_snapshot',
        'expected_change_nio'
      )
    ORDER BY column_name;
  `;
  const expectedOrderDec014Cols = [
    'expected_change_nio:numeric:YES',
    'expected_exchange_rate_snapshot:numeric:YES',
    'expected_payment_method:PaymentMethod:YES',
    'expected_tender_amount:numeric:YES',
  ];
  const orderDec014ColSigs = orderDec014Cols.map(
    (c) => `${c.column_name}:${c.type_name}:${c.is_nullable}`,
  );
  const orderDec014Checks = await prisma.$queryRaw<Array<{ conname: string }>>`
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'orders'
      AND c.contype = 'c'
      AND c.conname IN (
        'chk_orders_expected_tender_amount_non_negative',
        'chk_orders_expected_exchange_rate_positive',
        'chk_orders_expected_change_nio_non_negative'
      )
    ORDER BY c.conname;
  `;
  const orderDec014ColsOk =
    orderDec014ColSigs.length === expectedOrderDec014Cols.length &&
    expectedOrderDec014Cols.every((c) => orderDec014ColSigs.includes(c));
  const orderDec014ChecksOk = orderDec014Checks.length === 3;
  results.push({
    name: 'Columnas aditivas y CHECK en orders (DEC-014 — 41 tablas intactas)',
    status: orderDec014ColsOk && orderDec014ChecksOk ? 'PASS' : 'FAIL',
    detail: `columnas=${orderDec014ColSigs.length}/4 [${orderDec014ColSigs.join(', ')}], CHECK=${orderDec014Checks.length}/3 [${orderDec014Checks.map((c) => c.conname).join(', ')}]`,
  });

  // 3. Negative Test: Cross-establishment isolation via composite FK (DEC-006)
  const sutiaba = await prisma.establishment.findUniqueOrThrow({ where: { code: 'CGE-SUTIABA' } });
  const admin = await prisma.user.findUniqueOrThrow({ where: { username: 'admin.sutiaba' } });
  const productA = await prisma.product.findFirstOrThrow({ where: { establishmentId: sutiaba.id } });

  let isolationRejected = false;
  let isolationMsg = '';
  try {
    await prisma.$transaction(async (tx) => {
      const estB = await tx.establishment.create({
        data: {
          organizationId: sutiaba.organizationId,
          code: 'CGE-TEST-ISOLATION-B',
          name: 'Sucursal Temporal B',
          slug: 'test-isolation-b',
        },
      });
      // Attempt to insert an inventory_balance in Establishment B referencing productA from Establishment A (Sutiaba)
      try {
        await tx.$executeRaw`
          INSERT INTO inventory_balances (establishment_id, product_id, stock_condition, quantity, updated_at)
          VALUES (${estB.id}::uuid, ${productA.id}::uuid, 'FULL'::"StockCondition", 5, NOW());
        `;
        isolationMsg = 'ERROR: PostgreSQL permitió referencia cruzada entre sedes';
      } catch (fkErr: unknown) {
        const msg = fkErr instanceof Error ? fkErr.message : String(fkErr);
        if (msg.includes('23503') || msg.toLowerCase().includes('foreign key')) {
          isolationRejected = true;
          isolationMsg = 'Rechazado físicamente por llave foránea compuesta (PG 23503)';
        } else {
          isolationMsg = `Error inesperado: ${msg}`;
        }
      }
      // Force rollback so zero temporary data remains
      throw new Error('__INTENTIONAL_ROLLBACK__');
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes('__INTENTIONAL_ROLLBACK__')) {
      isolationMsg = `Error de transacción: ${msg}`;
    }
  }
  results.push({
    name: 'Prueba negativa aislamiento multi-establecimiento (FK compuesta DEC-006)',
    status: isolationRejected ? 'PASS' : 'FAIL',
    detail: isolationMsg,
  });

  // 4. Negative Test: CHECK (>= 0) constraints (RNF-DAT-05)
  let checkPriceRejected = false;
  let checkQtyRejected = false;
  try {
    await prisma.$transaction(async (tx) => {
      try {
        await tx.$executeRaw`
          INSERT INTO product_prices (establishment_id, product_id, sale_mode, unit_price_nio, created_by_user_id)
          VALUES (${sutiaba.id}::uuid, ${productA.id}::uuid, 'STANDARD'::"SaleMode", -10.00, ${admin.id}::uuid);
        `;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('23514') || msg.toLowerCase().includes('check constraint')) {
          checkPriceRejected = true;
        }
      }
      throw new Error('__INTENTIONAL_ROLLBACK__');
    });
  } catch {
    // Expected rollback
  }

  try {
    await prisma.$transaction(async (tx) => {
      try {
        await tx.$executeRaw`
          INSERT INTO inventory_balances (establishment_id, product_id, stock_condition, quantity, updated_at)
          VALUES (${sutiaba.id}::uuid, ${productA.id}::uuid, 'FULL'::"StockCondition", -1, NOW());
        `;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('23514') || msg.toLowerCase().includes('check constraint')) {
          checkQtyRejected = true;
        }
      }
      throw new Error('__INTENTIONAL_ROLLBACK__');
    });
  } catch {
    // Expected rollback
  }
  results.push({
    name: 'Prueba negativa CHECK (>= 0) en precios y existencias (RNF-DAT-05)',
    status: checkPriceRejected && checkQtyRejected ? 'PASS' : 'FAIL',
    detail: `Precio negativo rechazado=${checkPriceRejected} (PG 23514), Cantidad negativa rechazada=${checkQtyRejected} (PG 23514)`,
  });

  // 5. Verify Sutiaba seed integrity & counts
  const [userCount, driverCount, brandCount, productCount, neighborhoodCount, registerCount, activeRule, activeRate] =
    await Promise.all([
      prisma.user.count(),
      prisma.driver.count({ where: { establishmentId: sutiaba.id } }),
      prisma.brand.count({ where: { establishmentId: sutiaba.id } }),
      prisma.product.count({ where: { establishmentId: sutiaba.id } }),
      prisma.neighborhood.count({ where: { establishmentId: sutiaba.id } }),
      prisma.cashRegister.count({ where: { establishmentId: sutiaba.id } }),
      prisma.commissionRule.findFirst({ where: { establishmentId: sutiaba.id, effectiveTo: null } }),
      prisma.exchangeRate.findFirst({ where: { establishmentId: sutiaba.id, effectiveTo: null } }),
    ]);

  const seedOk =
    userCount === 3 &&
    driverCount === 1 &&
    brandCount === 5 &&
    productCount === 7 &&
    neighborhoodCount === 5 &&
    registerCount === 1 &&
    activeRule?.rate.toFixed(4) === '0.1000' &&
    activeRate?.rate.toFixed(4) === '36.6200';

  results.push({
    name: 'Integridad del seed idempotente de Centro Gas Express Sutiaba',
    status: seedOk ? 'PASS' : 'FAIL',
    detail: `users=${userCount}, drivers=${driverCount}, brands=${brandCount}, products=${productCount}, neighborhoods=${neighborhoodCount}, cashRegisters=${registerCount}, commissionRate=${activeRule?.rate.toFixed(4)}, exchangeRate=${activeRate?.rate.toFixed(4)}`,
  });

  // Print clean report
  console.log('\n=== VERIFICACIÓN DE BASE DE DATOS CGE (GATE-04C.1) ===');
  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name} -> ${r.detail}`);
    if (r.status === 'FAIL') failed++;
  }
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error('Error fatal en verify-db:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
