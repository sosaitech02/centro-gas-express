# CGE — Diseño Lógico de Base de Datos (Database Design)

- **Estado del documento:** `APROBADO (Línea base GATE-03)`
- **Versión:** `1.1.0`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/architecture/DATABASE-DESIGN.md`
- **Línea base normativa:** `docs/` `v0.5.0` (`GATE-01`, `GATE-02` y `GATE-03` `APPROVED`; `PROP-001`, `PROP-OQ-004`, `PROP-OQ-006`, `DEC-012` y `DEC-013` aprobadas).

---

## 1. Propósito y exclusiones explícitas del esquema MVP

Este documento especifica el diseño lógico relacional (**41 tablas normalizadas**: 40 tablas MVP + `idempotency_keys` técnica `DEC-013`) sobre **PostgreSQL estándar**, destinado a traducirse a `prisma/schema.prisma` **únicamente después de aprobar `GATE-03`**.

### Exclusiones estrictas del esquema MVP (`OUT OF SCOPE` — `CONFIRMED`)
- **Sin tablas de crédito comercial ni cuentas por cobrar** (`DEC-010`, `OQ-005`).
- **Sin tablas de transferencias bancarias manuales / ACH ni pasarela de pagos en línea** (`DEC-004`, `DEC-010`, `GATE-07`).
- **Sin almacenamiento de PAN completo, CVV/CVC ni credenciales bancarias** (`RNF-PCI-01`).
- **Sin tablas independientes por marca de cilindro** (se modela mediante catálogo normalizado `brands` + `products`).
- **Sin acoplamiento a `auth.users` ni esquemas propietarios de Supabase** ([`SYSTEM-ARCHITECTURE.md`](./SYSTEM-ARCHITECTURE.md) §6).

---

## 2. Principios de diseño, precisión numérica e integridad

| Principio | Regla normativa | Estado |
| :--- | :--- | :--- |
| **Identificadores primarios** | `UUID` (`UUIDv7` recomendado en aplicación o `gen_random_uuid()` estándar en PostgreSQL) para todas las tablas. | `PROPOSED` |
| **Precisión monetaria y tasas** | **`DECIMAL(12,2)`** para montos monetarios (`C$`, `USD`), costos y saldos; **`DECIMAL(10,4)`** para tasas de comisión (`0.1000`), pesos de reparto (`0.5000`) y tipos de cambio (`USD` → `NIO`). **Prohibido `FLOAT` / `DOUBLE PRECISION`.** | `CONFIRMED` (`RNF-DAT-05`) |
| **Prevención de valores negativos inválidos** | Restricciones SQL **`CHECK (>= 0)`** en cantidades, existencias, precios, costos, montos de cobro, vueltos, tasas y tipos de cambio. Los únicos campos numéricos con signo permitido son `commission_adjustments.amount_nio` y `inventory_movements.quantity_delta` (en ajustes autorizados y auditados). | `CONFIRMED` (`RNF-DAT-05`) |
| **Desactivación lógica sin borrado físico** | Campos `is_active BOOLEAN NOT NULL DEFAULT true` y `deactivated_at TIMESTAMPTZ` en entidades maestras/usuarios; estados terminales (`CANCELLED`, `VOIDED`) en entidades transaccionales. **Prohibido `ON DELETE CASCADE` destructivo sobre históricos** (usar `ON DELETE RESTRICT`). | `CONFIRMED` (`RNF-DAT-03`) |
| **Fechas y zonas horarias** | Todas las columnas temporales en **`TIMESTAMPTZ`** (almacenadas en UTC); conversión a zona horaria **`America/Managua`** (`UTC-6`) en capa de presentación y reportes (`DD/MM/AAAA`). | `PROPOSED` / `CONFIRMED` (`PROP-002`) |
| **Inmutabilidad histórica (*snapshots*)** | Copias inmutables persistidas al crear/confirmar operación para: dirección/referencias del pedido, precio unitario y bandera comisionable, regla/tasa/peso de comisión y tipo de cambio `USD`/`NIO`. | `CONFIRMED` (`RNF-DAT-04`) |
| **Auditoría básica de fila** | Columnas estándar `created_at`, `updated_at` (en tablas mutables) y `created_by_user_id` donde aplique, complementadas por la bitácora append-only `audit_logs`. | `PROPOSED` (`RNF-AUD-01`) |

---

## 3. Aislamiento referencial multi-establecimiento (`CONFIRMED` — `DEC-006`)

Cada establecimiento mantiene clientes, ubicaciones, catálogos, precios, inventario, pedidos, entregas, comisiones y caja totalmente independientes.

### 3.1. Clasificación de tablas por alcance
1. **Tablas de nivel raíz / identidad global (5):** `organizations`, `establishments`, `users`, `user_establishments`, `refresh_tokens`.
2. **Tablas estrictamente aisladas por establecimiento (35):** llevan columna obligatoria `establishment_id UUID NOT NULL` (`establishment_settings`, `commission_rules`, `exchange_rates`, `customers`, `customer_phones`, `neighborhoods`, `locations`, `customer_locations`, `product_categories`, `brands`, `product_sizes`, `products`, `product_prices`, `orders`, `order_items`, `order_status_history`, `suppliers`, `purchases`, `purchase_items`, `inventory_balances`, `inventory_movements`, `driver_custody_balances`, `driver_custody_movements`, `drivers`, `deliveries`, `delivery_participants`, `commission_entries`, `commission_settlements`, `commission_adjustments`, `cash_registers`, `cash_sessions`, `payments`, `cash_movements`, `driver_cash_settlements`, `idempotency_keys`).
3. **Tabla transversal (1):** `audit_logs` lleva `establishment_id UUID NULL` (obligatorio en eventos de sede; `NULL` solo en eventos globales de autenticación/cuenta sin sede única).
4. **Tabla técnica transversal con alcance de sede (incluida en el grupo 2):** `idempotency_keys` (`DEC-013`) es efímera y de infraestructura; además refuerza la pertenencia del actor mediante FK compuesta `(actor_user_id, establishment_id) → user_establishments(user_id, establishment_id)`.

### 3.2. Mecanismo anti-referencias cruzadas en PostgreSQL (`PROPOSED` técnico para cumplir `DEC-006`)
No basta con agregar `establishment_id` como columna suelta. El aislamiento se refuerza en **dos capas**:
1. **Nivel motor PostgreSQL (Llaves Foráneas Compuestas):**
   - Cada tabla padre con alcance de establecimiento define `PRIMARY KEY (id)` **y** `UNIQUE (establishment_id, id)`.
   - Cada tabla hija o asociativa que apunta a otra entidad de establecimiento utiliza una **llave foránea compuesta**: `FOREIGN KEY (establishment_id, <parent>_id) REFERENCES <parent>(establishment_id, id) ON DELETE RESTRICT`.
   - *Efecto garantizado:* PostgreSQL rechaza físicamente insertar un pedido del establecimiento A apuntando a un cliente, ubicación, producto o motorizado del establecimiento B.
2. **Nivel aplicación e índices:**
   - Todos los índices operativos comienzan por `establishment_id` (ej. `(establishment_id, status, created_at DESC)`), garantizando eficiencia y evitando escaneos entre sedes.
   - `EstablishmentContextGuard` en NestJS inyecta y valida el `establishment_id` autorizado en cada consulta (`RNF-SEG-02`).

---

## 4. Diseño lógico por dominio (41 tablas)

### 4.1. Organización y Configuraciones Versionadas (`organization-settings` — 5 tablas)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`organizations`** | `CONFIRMED` | `id (PK)`, `name`, `legal_name (NULL)`, `is_active`, `created_at`, `updated_at` | Entidad organizacional raíz (*Centro Gas Express*). |
| **`establishments`** | `CONFIRMED` | `id (PK)`, `organization_id (FK)`, `code UNIQUE`, `name`, `slug UNIQUE`, `logo_asset_path (NULL)`, `is_active`, `deactivated_at`, `created_at`, `updated_at` | Sedes operativas; inicial: *Centro Gas Express Sutiaba*. |
| **`establishment_settings`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK UNIQUE)`, `location_probable_threshold DECIMAL(5,4) DEFAULT 0.8500 CHECK (>0 AND <=1)`, `location_suggested_threshold DECIMAL(5,4) DEFAULT 0.6000 CHECK (>0 AND < location_probable_threshold)`, `default_currency VARCHAR(3) DEFAULT 'NIO'`, `updated_by_user_id (FK)`, `updated_at` | Parámetros generales editables exclusivamente por `Administrador General` (`RF-CFG-01`, `PROP-OQ-006`). |
| **`commission_rules`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `rate DECIMAL(10,4) DEFAULT 0.1000 CHECK (>=0 AND <=1)`, `split_policy VARCHAR(30) DEFAULT 'EQUAL_50_50'`, `default_two_driver_weights JSONB DEFAULT '{"PRINCIPAL":0.5,"SUPPORT":0.5}'`, `effective_from TIMESTAMPTZ`, `effective_to TIMESTAMPTZ NULL`, `created_by_user_id (FK)`, `created_at` | Tasa versionada (`10 %` inicial) y reparto multi-motorizado (`50/50` inicial editable, `PROP-OQ-004`). Índice parcial único `WHERE effective_to IS NULL` por establecimiento. |
| **`exchange_rates`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `from_currency VARCHAR(3) DEFAULT 'USD'`, `to_currency VARCHAR(3) DEFAULT 'NIO'`, `rate DECIMAL(10,4) CHECK (>0)`, `effective_from TIMESTAMPTZ`, `effective_to TIMESTAMPTZ NULL`, `created_by_user_id (FK)`, `created_at` | Tipo de cambio manual `USD → NIO` administrado por `Administrador General` (`DEC-010`, `RF-CFG-02`). Índice parcial único `WHERE effective_to IS NULL`. |

### 4.2. Usuarios, Roles, Sesiones y Auditoría (`iam` + `audit` — 4 tablas)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`users`** | `CONFIRMED` | `id (PK)`, `username UNIQUE`, `email UNIQUE NULL`, `full_name`, `password_hash`, `role ENUM('GENERAL_ADMIN','ACCOUNTING','DRIVER')`, `is_active DEFAULT true`, `must_change_password DEFAULT true`, `deactivated_at TIMESTAMPTZ NULL`, `created_by_user_id (FK NULL)`, `created_at`, `updated_at` | Cuentas de los 3 roles oficiales (`DEC-008`). Sin borrado físico. |
| **`user_establishments`** | `CONFIRMED` | `id (PK)`, `user_id (FK)`, `establishment_id (FK)`, `is_default BOOLEAN`, `is_active BOOLEAN`, `created_at`, `UNIQUE (user_id, establishment_id)` | Vincula usuarios a establecimientos autorizados (soporta multi-sede futura). |
| **`refresh_tokens`** | `PROPOSED` | `id (PK)`, `user_id (FK)`, `token_hash UNIQUE`, `expires_at TIMESTAMPTZ`, `revoked_at TIMESTAMPTZ NULL`, `revocation_reason VARCHAR(50) NULL`, `ip_address`, `user_agent`, `created_at` | Control de sesiones y revocación inmediata al desactivar usuario o resetear contraseña (`RBAC-MATRIX.md` §5). |
| **`audit_logs`** | `CONFIRMED` / `PROPOSED` | `id (PK)`, `establishment_id (FK NULL)`, `actor_user_id (FK NULL)`, `actor_role VARCHAR(30)`, `module VARCHAR(40)`, `entity_type VARCHAR(50)`, `entity_id UUID NULL`, `action VARCHAR(60)`, `before_data JSONB NULL`, `after_data JSONB NULL`, `metadata JSONB NULL`, `request_id VARCHAR(64)`, `created_at TIMESTAMPTZ` | Bitácora append-only (incluye cambios de usuarios/Configuraciones, fusiones, `LOCATION_MATCH_DECISION`, ajustes y exportaciones CSV/PDF). |

### 4.2.1. Idempotencia persistente transversal (`DEC-013` — 1 tabla técnica)

`idempotency_keys` es una tabla **técnica y efímera** de infraestructura (comparable a `refresh_tokens`), no una entidad de negocio. Su expiración y purga controlada por lotes no contravienen `RNF-DAT-03`.

**Enum `IdempotencyStatus`** (`idempotency_status`): `IN_PROGRESS` | `COMPLETED`.

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`idempotency_keys`** | `CONFIRMED` (`DEC-013`) | `id (PK UUID)`, `establishment_id (FK establishments)`, `actor_user_id (FK users)`, `operation_key VARCHAR(120)`, `idempotency_key VARCHAR(128)`, `request_hash CHAR(64)`, `status IdempotencyStatus DEFAULT 'IN_PROGRESS'`, `response_status INTEGER NULL`, `response_body JSONB NULL`, `resource_type VARCHAR(64) NULL`, `resource_id VARCHAR(64) NULL`, `lock_token UUID`, `locked_until TIMESTAMPTZ(3)`, `completed_at TIMESTAMPTZ(3) NULL`, `expires_at TIMESTAMPTZ(3)`, `created_at`, `updated_at`; `UNIQUE (establishment_id, actor_user_id, operation_key, idempotency_key)` (`uq_idempotency_keys_scope`); FK compuesta `(actor_user_id, establishment_id) → user_establishments(user_id, establishment_id)`. | Reserva y replay seguro de operaciones críticas por ámbito sede + actor + operación + clave; coordina concurrencia y recuperación en PostgreSQL sin Redis. |

- **Índices:** `uq_idempotency_keys_scope` (único compuesto), `idx_idempotency_keys_expires_at (expires_at)` y `idx_idempotency_keys_active_lock (establishment_id, status, locked_until)`.
- **Máquina de estados:** `IN_PROGRESS` (reserva vigente con `lock_token` y `locked_until`; sin `response_status`, `response_body` ni `completed_at`) → `COMPLETED` (exige `response_status` y `completed_at`). Una reserva `IN_PROGRESS` con bloqueo vencido puede recuperarse generando un nuevo `lock_token`; el propietario anterior no puede confirmar. Si `expires_at <= now` (retención vencida), la fila puede reutilizarse como nueva reserva actualizando `request_hash`, `lock_token` y TTL; dentro de la retención un payload distinto devuelve conflicto.
- **Hash de solicitud:** `request_hash CHAR(64)` es el SHA-256 de un sobre canónico versionado (`IDEMPOTENCY_HASH_VERSION = 1`) con `operationKey`, método HTTP, payload canónico etiquetado por tipo, parámetros de ruta y parámetros de consulta relevantes; el ámbito `(establishment_id, actor_user_id, operation_key, idempotency_key)` vive en `uq_idempotency_keys_scope`.
- **Integridad (`CHECK`):** `request_hash ~ '^[0-9a-f]{64}$'`; `operation_key` no vacío; `idempotency_key` de 8 a 128 caracteres; `response_status` entre 100 y 599 cuando existe; consistencia estricta entre `status` y campos de respuesta/cierre.
- **Retención y purga:** TTL de retención predeterminado `24 h` (`IDEMPOTENCY_TTL_HOURS`), independiente del bloqueo de ejecución de `60 s` (`IDEMPOTENCY_LOCK_TTL_MS`). `purgeExpired(batchLimit)` elimina por lotes con `FOR UPDATE SKIP LOCKED` únicamente `COMPLETED` expirados o `IN_PROGRESS` con bloqueo vencido; no toca reservas activas ni filas en transacción.
- **Seguridad:** `response_body` se construye con sanitización por lista blanca y **nunca** contiene contraseñas temporales, hashes, JWT/tokens, cookies, cabeceras de autorización ni secretos. En IAM `temporaryPassword` se persiste como `null` y el replay no la revela.

### 4.3. Clientes y Ubicaciones (`customers-locations` — 5 tablas — `PROP-OQ-006` `APPROVED`)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`customers`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `customer_code`, `full_name`, `notes NULL`, `is_active DEFAULT true`, `deactivated_at NULL`, `created_by_user_id (FK)`, `created_at`, `updated_at`, `UNIQUE (establishment_id, customer_code)` | Persona/cuenta que solicita pedidos, independiente por establecimiento (`DEC-006`). |
| **`customer_phones`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `customer_id (FK compuesta)`, `raw_phone VARCHAR(30)`, `normalized_phone VARCHAR(8) CHECK (normalized_phone ~ '^[0-9]{8}$')`, `phone_type ENUM('MOBILE','LANDLINE')`, `is_primary BOOLEAN`, `is_active BOOLEAN`, `created_at`, `UNIQUE (establishment_id, customer_id, normalized_phone)` | Teléfono normalizado a 8 dígitos NI. **No es único global en la sede** porque `PROP-OQ-006` permite teléfono compartido entre varios clientes con advertencia. Índice `(establishment_id, normalized_phone)`. |
| **`neighborhoods`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `name`, `normalized_name`, `municipality DEFAULT 'León'`, `aliases TEXT[] DEFAULT '{}'`, `is_active BOOLEAN`, `created_at`, `updated_at`, `UNIQUE (establishment_id, normalized_name)` | Catálogo normalizado de barrios/sectores por establecimiento con sinónimos/alias. |
| **`locations`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `location_code`, `neighborhood_id (FK compuesta NULL)`, `primary_address TEXT NOT NULL`, `additional_references TEXT NULL`, `normalized_primary_address TEXT NOT NULL`, `normalized_references TEXT NULL`, `search_text_canonical TEXT NOT NULL`, `latitude DECIMAL(9,6) NULL`, `longitude DECIMAL(9,6) NULL`, `contact_name VARCHAR(120) NULL`, `contact_phone VARCHAR(30) NULL`, `contact_role VARCHAR(60) NULL`, `status ENUM('ACTIVE','INACTIVE','MERGED') DEFAULT 'ACTIVE'`, `merged_into_location_id (FK compuesta NULL)`, `merged_by_user_id (FK NULL)`, `merged_at TIMESTAMPTZ NULL`, `created_at`, `updated_at` | Punto físico de entrega. Conserva siempre texto original separado (`primary_address` / `additional_references`, `RNF-DAT-01`), texto normalizado + `search_text_canonical` (donde se aplica diccionario cardinal *abajo↔oeste*, *arriba↔este* solo para puntaje) y trazabilidad de fusión sin borrado físico (`merged_into_location_id`). Campos `contact_*` opcionales listos para Fase 2 (`OQ-010`). |
| **`customer_locations`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `customer_id (FK compuesta)`, `location_id (FK compuesta)`, `role_in_location VARCHAR(50)`, `operational_alias VARCHAR(120) NULL`, `is_primary BOOLEAN DEFAULT false`, `is_active BOOLEAN DEFAULT true`, `created_at`, `updated_at`, `UNIQUE (establishment_id, customer_id, location_id)` | Relación **N:M** aprobada en `PROP-OQ-006` para múltiples clientes por domicilio y múltiples domicilios por cliente. Índice parcial único `WHERE is_primary = true AND is_active = true` por `(establishment_id, customer_id)`. |

### 4.4. Catálogo Normalizado y Precios (`catalog` — 5 tablas)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`product_categories`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `name`, `code`, `is_active`, `created_at`, `updated_at`, `UNIQUE (establishment_id, code)` | Categorías (ej. `CILINDRO_GAS`, `AGUA`, `ACCESORIO`). |
| **`brands`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `name`, `code`, `default_color_name VARCHAR(40) NULL`, `default_color_hex VARCHAR(7) NULL`, `is_active`, `created_at`, `updated_at`, `UNIQUE (establishment_id, code)` | Marcas normalizadas (ej. TropiGas, Z, PetroGas, ESO) con color asociado. Sin tablas por marca. |
| **`product_sizes`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `label` (ej. `25 lb`, `10 lb`, `100 lb`, `Garrafón 20L`), `capacity_value DECIMAL(10,2) CHECK (>0)`, `capacity_unit VARCHAR(20)`, `is_active`, `created_at`, `UNIQUE (establishment_id, label)` | Tamaños y presentaciones reutilizables. |
| **`products`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `sku`, `name`, `category_id (FK compuesta)`, `brand_id (FK compuesta NULL)`, `size_id (FK compuesta NULL)`, `color_override VARCHAR(40) NULL`, `is_commissionable BOOLEAN DEFAULT false`, `tracks_empty_return BOOLEAN DEFAULT false`, `consumes_moto_capacity BOOLEAN DEFAULT false`, `is_active DEFAULT true`, `deactivated_at NULL`, `created_at`, `updated_at`, `UNIQUE (establishment_id, sku)` | Productos vendibles. Para cilindros de gas: `is_commissionable = true` (`P-01`), `tracks_empty_return = true` (`DEC-007`), `consumes_moto_capacity = true`. |
| **`product_prices`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `product_id (FK compuesta)`, `sale_mode ENUM('EXCHANGE','FULL_SALE','STANDARD')`, `unit_price_nio DECIMAL(12,2) CHECK (>=0)`, `effective_from TIMESTAMPTZ`, `effective_to TIMESTAMPTZ NULL`, `created_by_user_id (FK)`, `created_at` | Historial de precios por producto y modalidad (`EXCHANGE` recarga/intercambio vs. `FULL_SALE` cilindro completo sin vacío vs. `STANDARD` agua/accesorios). Índice parcial único `WHERE effective_to IS NULL` por `(establishment_id, product_id, sale_mode)`. |

### 4.5. Pedidos, Ventas y Estados (`orders` — 3 tablas)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`orders`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `order_number`, `customer_id (FK compuesta)`, `location_id (FK compuesta)`, `snapshot_customer_name`, `snapshot_primary_address TEXT`, `snapshot_additional_references TEXT NULL`, `snapshot_neighborhood_name VARCHAR(120) NULL`, `source_channel ENUM('PHONE','COUNTER','OTHER') DEFAULT 'PHONE'`, `status ENUM('PENDING_APPROVAL','APPROVED','ASSIGNED','IN_TRANSIT','DELIVERED','FAILED','CANCELLED')`, `sale_confirmed_at TIMESTAMPTZ NULL`, `total_nio DECIMAL(12,2) CHECK (>=0)`, `expected_payment_method PaymentMethod NULL`, `expected_tender_amount DECIMAL(12,2) NULL CHECK (IS NULL OR >=0)`, `expected_exchange_rate_snapshot DECIMAL(10,4) NULL CHECK (IS NULL OR >0)`, `expected_change_nio DECIMAL(12,2) NULL CHECK (IS NULL OR >=0)`, `approved_by_user_id (FK NULL)`, `approved_at TIMESTAMPTZ NULL`, `assigned_at TIMESTAMPTZ NULL`, `in_transit_at TIMESTAMPTZ NULL`, `delivered_at TIMESTAMPTZ NULL`, `total_duration_seconds INT NULL CHECK (>=0)`, `transit_duration_seconds INT NULL CHECK (>=0)`, `created_by_user_id (FK)`, `created_at`, `updated_at`, `UNIQUE (establishment_id, order_number)` | Pedido y conversión a venta efectiva (`sale_confirmed_at` solo al entregar/confirmar). Conserva `customer_id`, `location_id`, *snapshot* inmutable de dirección/referencias, **pago previsto y cambio calculado para despacho (`DEC-014`, 4 columnas aditivas opcionales sin incrementar el conteo de 41 tablas; no sustituye `payments` de Ola 3B)** y *timestamps* para **duración dual (`DEC-008`)**: `total_duration_seconds` (`delivered_at - assigned_at`) y `transit_duration_seconds` (`delivered_at - in_transit_at`). |
| **`order_items`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `order_id (FK compuesta)`, `product_id (FK compuesta)`, `fulfillment_mode ENUM('EXCHANGE','FULL_SALE','STANDARD')`, `quantity INT CHECK (>0)`, `unit_price_nio_snapshot DECIMAL(12,2) CHECK (>=0)`, `line_total_nio DECIMAL(12,2) CHECK (>=0)`, `is_commissionable_snapshot BOOLEAN`, `created_at` | Detalle de pedido con *snapshot* inmutable de precio y bandera comisionable (`RNF-DAT-04`, `PROP-OQ-004`). |
| **`order_status_history`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `order_id (FK compuesta)`, `from_status VARCHAR(30) NULL`, `to_status VARCHAR(30)`, `changed_by_user_id (FK)`, `reason TEXT NULL`, `changed_at TIMESTAMPTZ` | Trazabilidad inmutable de todas las transiciones de estado del pedido. |

### 4.6. Inventario, Kardex Dual, Custodia y Compras (`inventory-purchasing` — 7 tablas — `DEC-007`)

> **Nota sobre propiedad de envases vacíos:** Conforme a `DEC-007` y `GATE-02`, el modelo controla físicamente existencias de cilindros `FULL`, `EMPTY` y `DAMAGED_LEAK` desglosados por establecimiento, marca y tamaño (vía `product_id`) para soportar intercambio, venta completa, reemplazo y abastecimiento, sin asumir contabilidad legal de activos fijos sobre envases frente al proveedor.

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`suppliers`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `name`, `brand_id (FK compuesta NULL)`, `phone NULL`, `notes NULL`, `is_active`, `deactivated_at NULL`, `created_at`, `updated_at` | Proveedores de abastecimiento (ej. TropiGas, Z, PetroGas, ESO). |
| **`purchases`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `purchase_number`, `supplier_id (FK compuesta)`, `purchase_date DATE`, `status ENUM('DRAFT','CONFIRMED','VOIDED')`, `total_cost_nio DECIMAL(12,2) CHECK (>=0)`, `notes NULL`, `confirmed_by_user_id (FK NULL)`, `confirmed_at TIMESTAMPTZ NULL`, `created_by_user_id (FK)`, `created_at`, `updated_at`, `UNIQUE (establishment_id, purchase_number)` | Cabecera de abastecimiento de cilindros llenos / productos. |
| **`purchase_items`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `purchase_id (FK compuesta)`, `product_id (FK compuesta)`, `quantity_received INT CHECK (>0)`, `empties_returned_to_supplier INT DEFAULT 0 CHECK (>=0)`, `unit_cost_nio DECIMAL(12,2) CHECK (>=0)`, `line_total_nio DECIMAL(12,2) CHECK (>=0)` | Detalle de compra; al confirmar la compra genera movimientos atómicos en `inventory_movements` (`+FULL` y opcionalmente `-EMPTY` si se entregan vacíos al proveedor). |
| **`inventory_balances`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `product_id (FK compuesta)`, `stock_condition ENUM('FULL','EMPTY','DAMAGED_LEAK','STANDARD')`, `quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0)`, `updated_at`, `UNIQUE (establishment_id, product_id, stock_condition)` | Saldo físico vigente en almacén del establecimiento. **Nunca se modifica manualmente:** solo el servicio de Kardex lo actualiza dentro de `prisma.$transaction()` con `SELECT ... FOR UPDATE` junto al registro en `inventory_movements`. |
| **`inventory_movements`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `product_id (FK compuesta)`, `stock_condition ENUM('FULL','EMPTY','DAMAGED_LEAK','STANDARD')`, `movement_type ENUM('PURCHASE_IN','SUPPLIER_EMPTY_OUT','DISPATCH_OUT','DRIVER_RETURN_IN','COUNTER_SALE_OUT','COUNTER_EMPTY_IN','DAMAGED_REPLACEMENT_OUT','DAMAGED_RECEIVE_IN','AUTHORIZED_ADJUSTMENT')`, `quantity_delta INT NOT NULL CHECK (quantity_delta <> 0)`, `balance_before INT NOT NULL CHECK (>=0)`, `balance_after INT NOT NULL CHECK (>=0)`, `reference_type VARCHAR(40)`, `reference_id UUID`, `notes TEXT NULL`, `created_by_user_id (FK)`, `created_at TIMESTAMPTZ` | **Kardex inmutable (append-only)** por establecimiento, producto (marca/tamaño) y condición (`DEC-007`). Soporta `DAMAGED_REPLACEMENT_OUT` + `DAMAGED_RECEIVE_IN` sin duplicar venta ni comisión. |
| **`driver_custody_balances`** | `PROPOSED` | `id (PK)`, `establishment_id (FK)`, `driver_id (FK compuesta)`, `product_id (FK compuesta)`, `stock_condition ENUM('FULL','EMPTY','DAMAGED_LEAK','STANDARD')`, `quantity INT NOT NULL DEFAULT 0 CHECK (quantity >= 0)`, `updated_at`, `UNIQUE (establishment_id, driver_id, product_id, stock_condition)` | Saldo físico en custodia del motorizado en ruta. Garantiza que **despacho ≠ venta** y cuadra qué salió lleno, qué se entregó, qué vacío recogió y qué cilindro dañado retornó. |
| **`driver_custody_movements`** | `PROPOSED` | `id (PK)`, `establishment_id (FK)`, `driver_id (FK compuesta)`, `product_id (FK compuesta)`, `stock_condition ENUM('FULL','EMPTY','DAMAGED_LEAK','STANDARD')`, `movement_type ENUM('LOADED_FROM_STORE','DELIVERED_TO_CUSTOMER','EMPTY_COLLECTED','DAMAGED_COLLECTED','RETURNED_TO_STORE')`, `quantity_delta INT NOT NULL`, `balance_before INT CHECK (>=0)`, `balance_after INT CHECK (>=0)`, `delivery_id (FK compuesta NULL)`, `created_by_user_id (FK)`, `created_at TIMESTAMPTZ` | Historial inmutable de custodia en ruta; se sincroniza atómicamente con `inventory_movements` al cargar (`DISPATCH_OUT` ↔ `LOADED_FROM_STORE`) y al retornar al establecimiento (`DRIVER_RETURN_IN` ↔ `RETURNED_TO_STORE`). |

### 4.7. Motorizados, Entregas, Comisiones y Liquidaciones (`dispatch-commissions` — 6 tablas — `PROP-OQ-004` `APPROVED`)

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`drivers`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `user_id (FK UNIQUE)`, `driver_code`, `vehicle_plate NULL`, `moto_cylinder_capacity INT NULL CHECK (>0)`, `is_active DEFAULT true`, `deactivated_at NULL`, `created_at`, `updated_at`, `UNIQUE (establishment_id, driver_code)` | Perfil operativo del `Motorizado` vinculado a su cuenta `users`. |
| **`deliveries`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `order_id (FK compuesta)`, `delivery_type ENUM('STANDARD_ORDER','DAMAGED_REPLACEMENT') DEFAULT 'STANDARD_ORDER'`, `status ENUM('ASSIGNED','IN_TRANSIT','DELIVERED','FAILED','CANCELLED')`, `assigned_at TIMESTAMPTZ`, `in_transit_at TIMESTAMPTZ NULL`, `delivered_at TIMESTAMPTZ NULL`, `failure_reason TEXT NULL`, `created_by_user_id (FK)`, `updated_at` | Separa despacho/entrega del pedido. Permite múltiples intentos ante entrega fallida o un despacho tipo `DAMAGED_REPLACEMENT` (que mueve Kardex/custodia pero **no genera venta ni comisión**, `P-05`). |
| **`delivery_participants`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `delivery_id (FK compuesta)`, `driver_id (FK compuesta)`, `participant_role ENUM('PRINCIPAL','SUPPORT','SUBSTITUTE')`, `weight DECIMAL(10,4) CHECK (>0 AND <=1)`, `created_at`, `UNIQUE (establishment_id, delivery_id, driver_id)` | Modelo agnóstico de 1 o 2 motorizados (`PROP-OQ-004`). Al confirmar entrega, la suma de `weight` de participantes activos de una entrega es `1.0000` (1 motorizado = `1.0000`; 2 motorizados = `0.5000 / 0.5000` inicial editable). Si se reasigna antes de entrega, se actualizan participantes efectivos (`P-07`). |
| **`commission_entries`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `delivery_id (FK compuesta)`, `order_id (FK compuesta)`, `driver_id (FK compuesta)`, `commission_rule_id (FK compuesta)`, `participant_role VARCHAR(20)`, `rate_snapshot DECIMAL(10,4) CHECK (>=0)`, `commissionable_base_nio DECIMAL(12,2) CHECK (>=0)`, `pool_amount_nio DECIMAL(12,2) CHECK (>=0)`, `weight_snapshot DECIMAL(10,4) CHECK (>0 AND <=1)`, `amount_nio DECIMAL(12,2) CHECK (>=0)`, `status ENUM('ACCRUED','PENDING','SETTLED','ADJUSTED','VOIDED') DEFAULT 'ACCRUED'`, `settlement_id (FK compuesta NULL)`, `accrued_at TIMESTAMPTZ`, `UNIQUE (delivery_id, driver_id)` | Devengo inmutable por participante (`UNIQUE (delivery_id, driver_id)` asegura idempotencia). Solo se crea si `delivery.status = 'DELIVERED'` y `delivery_type = 'STANDARD_ORDER'` (`0` en fallidas/canceladas/devueltas `P-04`, y `0` en reemplazo por daño `P-05`). Redondeo `NIO` a 2 decimales (*mitad hacia arriba*) ajustando la última línea para que `SUM(amount_nio) = pool_amount_nio` (`P-06`). |
| **`commission_settlements`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `settlement_number`, `driver_id (FK compuesta)`, `period_start DATE`, `period_end DATE`, `total_entries_nio DECIMAL(12,2) CHECK (>=0)`, `total_adjustments_nio DECIMAL(12,2)`, `net_payable_nio DECIMAL(12,2) CHECK (>=0)`, `status ENUM('DRAFT','SETTLED','VOIDED') DEFAULT 'DRAFT'`, `prepared_by_user_id (FK)`, `prepared_at TIMESTAMPTZ`, `settled_by_user_id (FK NULL)`, `settled_at TIMESTAMPTZ NULL`, `UNIQUE (establishment_id, settlement_number)` | Corte de liquidación de comisiones por motorizado: soporta borrador de pre-liquidación (`DRAFT`, preparable por `Contabilidad` o `Admin`) y aprobación/cierre inmutable exclusivo de `Administrador General` (`SETTLED`, `DEC-012`). |
| **`commission_adjustments`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `driver_id (FK compuesta)`, `commission_entry_id (FK compuesta NULL)`, `settlement_id (FK compuesta NULL)`, `amount_nio DECIMAL(12,2) CHECK (amount_nio <> 0)`, `reason TEXT NOT NULL`, `approved_by_user_id (FK)`, `created_at TIMESTAMPTZ` | Notas de ajuste auditadas (único lugar donde se permite signo negativo explícito para corregir una liquidación inmutable previa, `RNF-DAT-05`, `PROP-OQ-004`). |

### 4.8. Caja y Pagos Multimoneda MVP (`cash-payments` — 5 tablas — `DEC-010`)

> **Confirmación de exclusiones (`DEC-010`):** No existen columnas ni tablas de crédito comercial, cuentas por cobrar, transferencias ACH ni pasarela de pagos en línea.

| Tabla | Estado diseño | Columnas clave y restricciones | Propósito |
| :--- | :---: | :--- | :--- |
| **`cash_registers`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `code`, `name`, `is_active DEFAULT true`, `created_at`, `UNIQUE (establishment_id, code)` | Puntos de caja del establecimiento (inicialmente caja principal de Sutiaba). |
| **`cash_sessions`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `cash_register_id (FK compuesta)`, `opened_by_user_id (FK)`, `closed_by_user_id (FK NULL)`, `status ENUM('OPEN','CLOSED')`, `opening_cash_nio DECIMAL(12,2) CHECK (>=0)`, `opening_cash_usd DECIMAL(12,2) CHECK (>=0)`, `expected_cash_nio DECIMAL(12,2) NULL`, `expected_cash_usd DECIMAL(12,2) NULL`, `expected_debit_pos_nio DECIMAL(12,2) NULL`, `expected_debit_pos_usd DECIMAL(12,2) NULL`, `counted_cash_nio DECIMAL(12,2) NULL CHECK (>=0)`, `counted_cash_usd DECIMAL(12,2) NULL CHECK (>=0)`, `counted_debit_pos_nio DECIMAL(12,2) NULL CHECK (>=0)`, `counted_debit_pos_usd DECIMAL(12,2) NULL CHECK (>=0)`, `closing_exchange_rate_snapshot DECIMAL(10,4) NULL CHECK (>0)`, `consolidated_total_nio DECIMAL(12,2) NULL`, `difference_nio DECIMAL(12,2) NULL`, `opened_at TIMESTAMPTZ`, `closed_at TIMESTAMPTZ NULL`, `notes TEXT NULL` | Sesiones de caja con **índice único parcial `WHERE status = 'OPEN'`** por `(establishment_id, cash_register_id)`. Registra el **desglose físico separado** (`Efectivo C$`, `Efectivo USD`, `Vouchers Débito POS`) + **equivalente consolidado en `C$`** (`RF-CAJ-03`). |
| **`payments`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `order_id (FK compuesta)`, `cash_session_id (FK compuesta NULL)`, `driver_cash_settlement_id (FK compuesta NULL)`, `payment_method ENUM('CASH_NIO','CASH_USD','DEBIT_POS_NIO','DEBIT_POS_USD')`, `currency ENUM('NIO','USD')`, `amount_original DECIMAL(12,2) CHECK (>0)`, `exchange_rate_id (FK compuesta NULL)`, `exchange_rate_applied DECIMAL(10,4) NULL CHECK (>0)`, `amount_nio DECIMAL(12,2) CHECK (>0)`, `change_nio DECIMAL(12,2) DEFAULT 0.00 CHECK (>=0)`, `pos_reference VARCHAR(80) NULL`, `status ENUM('RECORDED','VOIDED') DEFAULT 'RECORDED'`, `recorded_by_user_id (FK)`, `recorded_at TIMESTAMPTZ` | Cobros del MVP. Si `currency = 'USD'`, exige `exchange_rate_applied NOT NULL` (*snapshot* obligatorio) y calcula `change_nio` **siempre en `C$`** (`DEC-010`). En débito POS solo guarda `pos_reference` opcional del voucher (jamás PAN ni CVV, `RNF-PCI-01`). |
| **`cash_movements`** | `CONFIRMED` | `id (PK)`, `establishment_id (FK)`, `cash_session_id (FK compuesta)`, `movement_type ENUM('PAYMENT_IN','DRIVER_SETTLEMENT_IN','COMMISSION_PAYOUT_OUT','EXPENSE_OUT','AUTHORIZED_ADJUSTMENT')`, `currency ENUM('NIO','USD')`, `amount_original DECIMAL(12,2) CHECK (>0)`, `exchange_rate_applied DECIMAL(10,4) NULL CHECK (>0)`, `amount_nio DECIMAL(12,2) CHECK (>0)`, `direction ENUM('IN','OUT')`, `reference_type VARCHAR(40) NULL`, `reference_id UUID NULL`, `notes TEXT NULL`, `created_by_user_id (FK)`, `created_at TIMESTAMPTZ` | Movimientos detallados de efectivo dentro de una sesión de caja (sin mezclar vouchers de débito POS con efectivo físico en caja). |
| **`driver_cash_settlements`** | `PROPOSED` | `id (PK)`, `establishment_id (FK)`, `UNIQUE (establishment_id, id)`, `driver_id (FK compuesta)`, `cash_session_id (FK compuesta)`, `received_cash_nio DECIMAL(12,2) CHECK (>=0)`, `received_cash_usd DECIMAL(12,2) CHECK (>=0)`, `received_pos_vouchers_nio DECIMAL(12,2) CHECK (>=0)`, `received_pos_vouchers_usd DECIMAL(12,2) CHECK (>=0)`, `settled_by_user_id (FK)`, `settled_at TIMESTAMPTZ`, `notes TEXT NULL` | Rendición de efectivo y vouchers POS que entrega el `Motorizado` a `Contabilidad` / caja al cerrar turno o corte. |

---

## 5. Estrategia de índices clave (`PROPOSED`)

| Tabla | Índice compuesto propuesto | Propósito principal |
| :--- | :--- | :--- |
| `customer_phones` | `(establishment_id, normalized_phone)` | Búsqueda instantánea por teléfono normalizado de 8 dígitos (`CA-LOC-01`). |
| `locations` | `(establishment_id, neighborhood_id, status)` + GIN trigram sobre `search_text_canonical` *(si `pg_trgm` habilitado)* | Acotar candidatos por sede/barrio y acelerar similitud difusa con diccionario cardinal (`CA-LOC-02`). |
| `orders` | `(establishment_id, status, created_at DESC)` y `(establishment_id, customer_id, created_at DESC)` | Bandejas operativas, dashboard y reportes de pedidos/ventas por rango de fechas. |
| `deliveries` | `(establishment_id, status, assigned_at DESC)` | Seguimiento de despachos y duración dual (`RF-MOT-03`). |
| `delivery_participants` | `(establishment_id, driver_id, delivery_id)` | Consulta acotada del `Motorizado` sobre sus pedidos asignados e historial. |
| `inventory_movements` | `(establishment_id, product_id, stock_condition, created_at DESC)` | Generación rápida del reporte de Kardex cronológico sin escaneos completos. |
| `commission_entries` | `(establishment_id, driver_id, status, accrued_at DESC)` | Liquidaciones y reporte de comisiones por período. |
| `payments` | `(establishment_id, recorded_at DESC, payment_method)` | Arqueo de caja y reporte de Caja y Pagos multimoneda. |
| `audit_logs` | `(establishment_id, created_at DESC)` y `(entity_type, entity_id, created_at DESC)` | Auditoría operativa y trazabilidad de cambios. |

---

## 6. Diagrama Entidad-Relación (Mermaid ER)

```mermaid
erDiagram
    organizations ||--o{ establishments : "contiene"
    establishments ||--|| establishment_settings : "configura"
    establishments ||--o{ commission_rules : "versiona"
    establishments ||--o{ exchange_rates : "versiona"

    users ||--o{ user_establishments : "accede"
    establishments ||--o{ user_establishments : "autoriza"
    users ||--o{ refresh_tokens : "mantiene"
    users ||--o| drivers : "perfil_motorizado"
    establishments ||--o{ audit_logs : "audita"
    establishments ||--o{ idempotency_keys : "aisla"
    users ||--o{ idempotency_keys : "ejecuta"
    user_establishments ||--o{ idempotency_keys : "autoriza"

    establishments ||--o{ customers : "aisla"
    customers ||--o{ customer_phones : "tiene"
    establishments ||--o{ neighborhoods : "cataloga"
    neighborhoods ||--o{ locations : "agrupa"
    locations ||--o{ locations : "fusiona_hacia"
    customers ||--o{ customer_locations : "asocia_NM"
    locations ||--o{ customer_locations : "asocia_NM"

    product_categories ||--o{ products : "clasifica"
    brands ||--o{ products : "identifica"
    product_sizes ||--o{ products : "dimensiona"
    products ||--o{ product_prices : "versiona"

    customers ||--o{ orders : "solicita"
    locations ||--o{ orders : "recibe_en"
    orders ||--o{ order_items : "detalla"
    products ||--o{ order_items : "referencia"
    orders ||--o{ order_status_history : "traza"

    suppliers ||--o{ purchases : "abastece"
    purchases ||--o{ purchase_items : "detalla"
    products ||--o{ purchase_items : "ingresa"
    products ||--o{ inventory_balances : "saldo_por_condicion"
    products ||--o{ inventory_movements : "kardex"
    drivers ||--o{ driver_custody_balances : "custodia_en_ruta"
    drivers ||--o{ driver_custody_movements : "traza_custodia"

    orders ||--o{ deliveries : "despacha"
    deliveries ||--o{ delivery_participants : "asigna_1_o_2"
    drivers ||--o{ delivery_participants : "participa"
    deliveries ||--o{ commission_entries : "devenga"
    commission_rules ||--o{ commission_entries : "snapshot_regla"
    commission_settlements ||--o{ commission_entries : "liquida"
    drivers ||--o{ commission_settlements : "cobra"
    drivers ||--o{ commission_adjustments : "ajusta"

    cash_registers ||--o{ cash_sessions : "abre_cierra"
    cash_sessions ||--o{ payments : "registra"
    orders ||--o{ payments : "paga"
    exchange_rates ||--o{ payments : "snapshot_tc"
    cash_sessions ||--o{ cash_movements : "movimiento_efectivo"
    cash_sessions ||--o{ driver_cash_settlements : "rinde_caja"
    drivers ||--o{ driver_cash_settlements : "entrega_cobros"
```

---

## 7. Clasificación de decisiones del modelo y pendientes técnicos

- **`CONFIRMED` / `APPROVED` (cerradas en `GATE-02`):** Aislamiento total por establecimiento (`DEC-006`), Kardex dual + `DAMAGED_LEAK` (`DEC-007`), 3 roles + no borrado físico + duración dual (`DEC-008`), Configuraciones versionadas (`RF-CFG`), `PROP-OQ-004` (comisiones bolsa única `10 %`, `50/50` editable, `0` fallidas, redondeo 2 decimales, liquidación inmutable), `PROP-OQ-006` (N:M clientes-ubicaciones, campos separados, fusión exclusiva Admin, diccionario cardinal solo en búsqueda) y `DEC-010` (solo efectivo `C$`/`USD` y débito POS, cero crédito/ACH, vuelto en `C$`, cierre físico separado).
- **`PROPOSED` (decisiones técnicas de implementación a aprobar en `GATE-03`):** Uso de UUIDs, llaves foráneas compuestas `(establishment_id, id)` en PostgreSQL, tablas de custodia separadas (`driver_custody_balances`/`driver_custody_movements`), tabla `refresh_tokens`, tabla `driver_cash_settlements`, manejo `TIMESTAMPTZ` UTC y uso de `pg_trgm` sobre `search_text_canonical`.
- **`PENDING` (no bloquean el diseño lógico MVP):** Versión exacta de Prisma y sintaxis de configuración (`schema.prisma` vs. `prisma.config.ts`) al inicializar el monorepo tras `GATE-03`; decisiones de Segunda Fase (`OQ-009`..`OQ-015`).
- **`CONFIRMED` (`DEC-013`, aprobada 2026-12-16 por Ramón Sosa):** Idempotencia persistente en PostgreSQL mediante `idempotency_keys` (41.ª tabla), `IdempotencyStatus` y `IdempotencyModule`/`IdempotencyService`; IAM migrado al servicio común.
- **`CONFIRMED` (`DEC-014`, aprobada 2026-12-16 por el Responsable del proyecto):** 4 columnas aditivas *nullable* en `orders` (`expected_payment_method`, `expected_tender_amount`, `expected_exchange_rate_snapshot`, `expected_change_nio`) con restricciones `CHECK` no negativas para pago previsto y cambio operativo en `C$`, manteniendo el esquema exacto en **41 tablas** y sin alterar las tablas de Caja/Pagos (`payments`, `cash_sessions`, `cash_movements` de Ola 3B).
