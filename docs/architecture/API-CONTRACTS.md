# CGE — Contratos de API REST (API Contracts)

- **Estado del documento:** `APROBADO (Línea base GATE-03)`
- **Versión:** `1.2.0`
- **Última actualización:** `2026-12-17`
- **Ubicación:** `docs/architecture/API-CONTRACTS.md`
- **Alineación 1:1:** [`SYSTEM-ARCHITECTURE.md`](./SYSTEM-ARCHITECTURE.md) (10 módulos de dominio + `IdempotencyModule` transversal `DEC-013`) · [`DATABASE-DESIGN.md`](./DATABASE-DESIGN.md) (41 tablas: 40 MVP + `idempotency_keys`) · [`RBAC-MATRIX.md`](../security/RBAC-MATRIX.md) (3 roles, 0 permisos `PENDING`, `DEC-012`).

---

## 1. Convenciones transversales del API (`CONFIRMED` / `PROPOSED`)

### 1.1. Versionado, formatos y precisión numérica
- **Prefijo base:** `/api/v1/...` (JSON UTF-8 por defecto; `text/csv; charset=utf-8` o `application/pdf` en descargas de reportes).
- **Fechas:** ISO-8601 UTC (`TIMESTAMPTZ`, ej. `"2026-12-15T18:30:00.000Z"`) en intercambio JSON; filtros de fecha de negocio aceptan `YYYY-MM-DD` interpretado en zona horaria `America/Managua`. En archivos CSV/PDF exportados se formatea como `DD/MM/AAAA` (`PROP-002`).
- **Precisión decimal (`RNF-DAT-05`):** Todos los montos monetarios (`"500.00"`), tasas (`"0.1000"`), pesos (`"0.5000"`) y tipos de cambio (`"36.6243"`) se serializan como **strings decimales exactos** (evitando errores de punto flotante IEEE-754) y se validan en DTOs rechazando valores negativos donde carezcan de sentido comercial (`400` / `422`).
- **Cero borrado físico (`RNF-DAT-03`):** **No existen endpoints `DELETE` destructivos** en ningún módulo del MVP. Las bajas y anulaciones utilizan acciones explícitas: `PATCH .../:id/deactivate`, `POST .../:id/cancel` o `POST .../:id/void`.

### 1.2. Autenticación, contexto de establecimiento e idempotencia
- **Autenticación:** `Authorization: Bearer <accessToken>` + cookie `HttpOnly; Secure; SameSite=Lax` para `refresh_token`.
- **Bloqueo `must_change_password`:** Si `users.must_change_password === true`, el guard bloquea **todas** las rutas operativas con `HTTP 403` (`errorCode: "PASSWORD_CHANGE_REQUIRED"`), permitiendo únicamente `POST /api/v1/auth/change-password` y `POST /api/v1/auth/logout`.
- **Contexto de establecimiento (`DEC-006`, `RNF-SEG-02`):** Cabecera `X-Establishment-Id: <uuid>` validada en `EstablishmentContextGuard` contra `user_establishments`. Para `GENERAL_ADMIN`, los endpoints de dashboard consolidado aceptan `scope=consolidated` solo sobre sus sedes autorizadas.
- **Idempotencia persistente (`CONFIRMED` — `DEC-013`, aprobada `2026-12-16`):**
  - **Cabecera de entrada:** `Idempotency-Key` (8–128 caracteres, patrón `^[A-Za-z0-9._:-]+$`). No se normaliza silenciosamente; una clave malformada devuelve `400 INVALID_IDEMPOTENCY_KEY`. La obligatoriedad se declara por endpoint; los endpoints IAM (`POST /users`, `POST /users/:id/reset-password`) conservan su comportamiento contractual actual.
  - **Cabecera de salida (replay):** `Idempotency-Replayed: true` (ausente en la primera ejecución).
  - **Cabecera de espera:** `Retry-After: 1` cuando otra ejecución mantiene una reserva activa.
  - **Ámbito de la clave:** `(establishment_id, actor_user_id, operation_key, idempotency_key)`; combinada con el hash SHA-256 de un sobre canónico versionado (`IDEMPOTENCY_HASH_VERSION = 1`) que incluye `operationKey`, método HTTP, payload canónico (codificación etiquetada por tipo, sin colisiones entre `Date`/`Decimal`/`bigint` y objetos planos), parámetros de ruta y parámetros de consulta relevantes. El ámbito sede/actor vive además en el índice único de PostgreSQL.
  - **Comportamientos:**

| Situación | Respuesta |
| :--- | :--- |
| Primera ejecución exitosa | Respuesta original (201/200 según endpoint) |
| Misma clave y mismo payload, operación `COMPLETED` vigente | Replay: código persistido/contractual + `Idempotency-Replayed: true` + cuerpo sanitizado |
| Misma clave y payload diferente dentro de la retención vigente | `409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` |
| Misma clave y operación todavía `IN_PROGRESS` con bloqueo vigente | `409 IDEMPOTENCY_IN_PROGRESS` + `Retry-After: 1` |
| Clave malformada | `400 INVALID_IDEMPOTENCY_KEY` |
| Clave obligatoria ausente (endpoint con `@RequireIdempotencyKey()`) | `400 IDEMPOTENCY_KEY_REQUIRED` |
| Recuperación de reserva con bloqueo vencido / huérfano | Reintento controlado con nuevo `lock_token`; propietario anterior rechazado (`409 IDEMPOTENCY_LOCK_LOST`) |
| Clave expirada (`expires_at <= now`, retención vencida) | Se trata como nueva reserva: reutilización atómica con nuevo `lock_token`, nuevo `request_hash` y nuevo TTL (permitido aunque el payload difiera) |
| Conflicto transaccional PostgreSQL (`P2034`) | `409 IDEMPOTENCY_CONCURRENCY_CONFLICT`; rollback completo, reserva propia liberada condicionalmente y sin reintento automático del callback |
| Error de negocio | Se propaga el error contractual y se libera condicionalmente la reserva propia; negocio y auditoría se revierten |

  - **Secretos:** `response_body` se sanitiza por lista blanca antes de persistir. En IAM `temporaryPassword` se persiste y reproduce como `null`; nunca se almacenan contraseñas, hashes, JWT ni tokens. La contraseña temporal explícita opcional no se incluye en el `request_hash` para no persistir material derivado de contraseñas. Los `errorCode` de IAM existentes se preservan.
  - **Alcance previsto:** operaciones críticas futuras (`POST /orders`, `POST /deliveries/:id/transition`, `POST /payments`, `POST /cash/sessions/:id/close`, `POST /commissions/settlements/:id/settle`, `POST /purchases/:id/confirm`) usarán la misma infraestructura `IdempotencyModule`.

### 1.3. Envoltorios estándar de respuesta, paginación y errores (`PROPOSED`)
- **Paginación estándar (query):** `?page=1&limit=20&sortBy=createdAt&sortOrder=desc` (`limit` máximo `100`).
- **Respuesta exitosa:**
```json
{
  "data": {},
  "meta": { "page": 1, "limit": 20, "total": 45, "totalPages": 3 },
  "requestId": "req_01J..."
}
```
- **Respuesta de error unificada (`GlobalExceptionFilter`):**
```json
{
  "statusCode": 409,
  "errorCode": "INSUFFICIENT_STOCK",
  "message": "Existencia insuficiente de cilindro TropiGas 25 lb (FULL) en Sutiaba.",
  "details": [{ "field": "items[0].quantity", "constraint": "maxAvailable", "available": 2 }],
  "timestamp": "2026-12-15T18:30:00.000Z",
  "requestId": "req_01J..."
}
```
- **Códigos HTTP canónicos:** `200 OK`, `201 Created`, `400 Bad Request` (DTO/formato/negativos inválidos), `401 Unauthorized` (JWT ausente/expirado/revocado), `403 Forbidden` (RBAC, `PASSWORD_CHANGE_REQUIRED`, anti-escalamiento o sede ajena), `404 Not Found` (o `404` por aislamiento de sede), `409 Conflict` (stock insuficiente, doble sesión abierta de caja, doble cierre o doble liquidación), `422 Unprocessable Entity` (regla de negocio o transición ilegal de estado).

---

## 2. Catálogo completo de endpoints por módulo (10 módulos MVP)

### 2.1. Módulo `iam` (10 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Público | Iniciar sesión y emitir `accessToken` + cookie `refresh_token`. | Verifica `is_active = true`; registra `LOGIN_FAILED` en `audit_logs`. Retorna `mustChangePassword`. | `200`, `401`, `403` |
| `POST` | `/auth/refresh` | Cookie Refresh | Rotar `refresh_token` y emitir nuevo `accessToken`. | Rechaza si token revocado o `is_active = false`. | `200`, `401` |
| `POST` | `/auth/logout` | Autenticado | Cerrar sesión y revocar `refresh_token` actual. | Revocación inmediata en `refresh_tokens`. | `200`, `401` |
| `POST` | `/auth/change-password` | `iam.auth.change_own_password` | Cambiar contraseña propia (habilitado incluso con `must_change_password = true`). | Exige contraseña actual válida y política mínima; revoca otros refresh tokens. | `200`, `400`, `401` |
| `GET` | `/auth/me` | Autenticado | Obtener perfil, rol, permisos efectivos y establecimientos autorizados. | Fuente de menú dinámico para frontend. | `200`, `401` |
| `GET` | `/users` | `iam.users.read` | Listar usuarios de la sede. | `Contabilidad` solo recibe usuarios `DRIVER` (y su propio perfil). | `200`, `403` |
| `POST` | `/users` | `iam.users.create` | Crear usuario (+ perfil `drivers` si `role = DRIVER`). | **`Contabilidad` solo puede enviar `role: "DRIVER"`**; otro rol devuelve `403` + auditoría `SECURITY_PRIVILEGE_ESCALATION_BLOCKED` (`RNF-SEG-03`). Activa `must_change_password = true`. | `201`, `400`, `403`, `409` |
| `PATCH` | `/users/:id` | `iam.users.update` | Editar datos/rol/sedes de usuario. | Exclusivo `GENERAL_ADMIN`. Cambio de rol revoca `refresh_tokens`. | `200`, `400`, `403`, `404` |
| `PATCH` | `/users/:id/deactivate` | `iam.users.deactivate` | Desactivar lógicamente usuario. | Exclusivo `GENERAL_ADMIN`. Revoca todos sus `refresh_tokens`; impide desactivar último admin activo. | `200`, `403`, `404`, `409` |
| `POST` | `/users/:id/reset-password` | `iam.users.reset_password` | Restablecer contraseña (temporal de un solo uso). | Exclusivo `GENERAL_ADMIN`. `must_change_password = true` + revoca sesiones; jamás expone contraseña anterior. | `200`, `403`, `404` |

### 2.2. Módulo `organization-settings` (8 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/establishments` | `org.establishments.read` | Listar establecimientos autorizados al usuario. | En MVP retorna *Centro Gas Express Sutiaba*. | `200`, `401` |
| `GET` | `/settings` | `settings.general.read` | Consultar configuración vigente (umbrales, tasa comisión activa, reparto, tipo de cambio activo). | Lectura para `GENERAL_ADMIN` y `ACCOUNTING`. | `200`, `403` |
| `PATCH` | `/settings/general` | `settings.general.manage` | Actualizar umbrales `PROP-OQ-006` y parámetros generales. | Exclusivo `GENERAL_ADMIN`. `0 < suggested < probable <= 1`. Auditoría `SETTINGS_UPDATED`. | `200`, `400`, `403` |
| `GET` | `/settings/commission-rules` | `settings.general.read` | Consultar regla de comisión vigente e historial versionado. | Ordenado por `effective_from DESC`. | `200`, `403` |
| `POST` | `/settings/commission-rules` | `settings.commissions.manage` | Versionar nueva tasa de comisión (`10 %` inicial) y/o reparto (`50/50` inicial editable). | Exclusivo `GENERAL_ADMIN`. Cierra `effective_to` anterior en transacción; `rate >= 0`, suma de pesos `= 1.0000`. No altera histórico (`RNF-DAT-04`). | `201`, `400`, `403` |
| `GET` | `/settings/exchange-rates` | `settings.general.read` | Consultar tipo de cambio vigente `USD → NIO` e historial. | Ordenado por `effective_from DESC`. | `200`, `403` |
| `POST` | `/settings/exchange-rates` | `settings.exchange_rate.manage` | Registrar nuevo tipo de cambio manual `USD → NIO`. | Exclusivo `GENERAL_ADMIN`. `rate > 0`; cierra versión anterior; no altera pagos previos (`DEC-010`). | `201`, `400`, `403` |
| `PATCH` | `/settings/establishment-logo` | `settings.general.manage` | Registrar/actualizar referencia del logotipo institucional para PDFs (`OQ-008`). | Exclusivo `GENERAL_ADMIN`. | `200`, `400`, `403` |

### 2.3. Módulo `customers-locations` (11 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/customers` | `customers.read` | Listar/buscar clientes de la sede (nombre o teléfono normalizado 8 dígitos). | Aislado por `establishment_id`. | `200`, `403` |
| `POST` | `/customers` | `customers.create` | Crear cliente con teléfonos y asociación inicial opcional a ubicación. | Advierte en respuesta si `normalizedPhone` ya existe en otro cliente (`sharedPhoneWarning: true`, `PROP-OQ-006`). | `201`, `400`, `403` |
| `GET` | `/customers/:id` | `customers.read` | Detalle de cliente, teléfonos, ubicaciones N:M e historial de pedidos. | `404` si pertenece a otra sede. | `200`, `403`, `404` |
| `PATCH` | `/customers/:id` | `customers.update` | Editar cliente, teléfonos y asociaciones `customer_locations` (rol/alias/principal). | Permitido a `GENERAL_ADMIN` y `ACCOUNTING` (`DEC-008`). | `200`, `400`, `403`, `404` |
| `PATCH` | `/customers/:id/deactivate` | `customers.deactivate` | Desactivar lógicamente cliente. | Exclusivo `GENERAL_ADMIN`. Sin borrado físico. | `200`, `403`, `404` |
| `GET` | `/neighborhoods` | `locations.read` | Listar catálogo normalizado de barrios/sectores y alias. | Aislado por sede. | `200`, `403` |
| `POST` / `PATCH` | `/neighborhoods` y `/neighborhoods/:id` | `locations.neighborhoods.manage` | Crear o editar barrios y alias de búsqueda. | Exclusivo `GENERAL_ADMIN`. | `201`/`200`, `403`, `409` |
| `POST` | `/locations/match-search` | `locations.search_match` | Motor de sugerencias `PROP-OQ-006` (teléfono + barrio + texto difuso con diccionario cardinal *abajo↔oeste*, *arriba↔este*). | Nunca auto-fusiona; devuelve candidatos ordenados con `matchLevel` (`EXACTA`, `PROBABLE`, `SUGERIDA`, `POSIBLE_DUPLICADO`, `SIN_COINCIDENCIA`). | `200`, `400`, `403` |
| `POST` | `/locations` | `locations.create` | Crear nueva ubicación con `primaryAddress` y `additionalReferences` separados. | Si similitud ≥ umbral alto exige `confirmCreateDespiteDuplicate: true` (`409 POSSIBLE_DUPLICATE` si falta). Registra `LOCATION_MATCH_DECISION` en `audit_logs`. | `201`, `400`, `403`, `409` |
| `PATCH` | `/locations/:id` | `locations.update` | Editar dirección principal, referencias, barrio o GPS opcional. | Recalcula `normalized_*` y `search_text_canonical` sin perder separación de campos. | `200`, `400`, `403`, `404` |
| `POST` | `/locations/merge` | `locations.merge` | Fusionar ubicación origen en ubicación destino sin borrado físico. | **Exclusivo `GENERAL_ADMIN`** (`PROP-OQ-006`). Marca origen `MERGED` con `merged_into_location_id`, migra vínculos N:M y audita `LOCATION_MERGED`. | `200`, `400`, `403`, `404`, `409` |

### 2.4. Módulo `catalog` (8 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/catalog/categories` | `catalog.read` | Listar categorías de productos de la sede. | `GENERAL_ADMIN` y `ACCOUNTING`. | `200`, `403` |
| `POST` / `PATCH` | `/catalog/categories` y `/:id` | `catalog.manage` | Crear/editar/desactivar categorías. | Exclusivo `GENERAL_ADMIN` (`DEC-008`). | `201`/`200`, `403`, `409` |
| `GET` | `/catalog/brands` | `catalog.read` | Listar marcas y colores asociados (TropiGas, Z, PetroGas, ESO). | Aislado por sede. | `200`, `403` |
| `POST` / `PATCH` | `/catalog/brands` y `/:id` | `catalog.manage` | Crear/editar/desactivar marcas y colores. | Exclusivo `GENERAL_ADMIN`. | `201`/`200`, `403`, `409` |
| `GET` | `/catalog/sizes` | `catalog.read` | Listar tamaños/presentaciones (`25 lb`, `10 lb`, `100 lb`, `20 L`). | Aislado por sede. | `200`, `403` |
| `POST` / `PATCH` | `/catalog/sizes` y `/:id` | `catalog.manage` | Crear/editar/desactivar tamaños. | Exclusivo `GENERAL_ADMIN`; `capacityValue > 0`. | `201`/`200`, `400`, `403` |
| `GET` | `/catalog/products` | `catalog.read` | Listar productos con precio vigente por modalidad (`EXCHANGE`, `FULL_SALE`, `STANDARD`). | Filtros por categoría, marca, tamaño, `isCommissionable`, `isActive`. | `200`, `403` |
| `POST` / `PATCH` | `/catalog/products`, `/:id`, `/:id/prices`, `/:id/deactivate` | `catalog.manage` | Crear/editar producto (bandera `isCommissionable`), versionar precios (`unitPriceNio >= 0`) o desactivar lógicamente. | Exclusivo `GENERAL_ADMIN`. Versionar precio cierra `effective_to` anterior sin alterar ventas previas (`RNF-DAT-04`). | `201`/`200`, `400`, `403`, `409` |

### 2.5. Módulo `orders` (7 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/orders` | `orders.read` | Listar pedidos con filtros (fechas, estado, cliente, motorizado, canal). | `DRIVER` solo recibe pedidos donde es participante (`scope: own`). Incluye campos opcionales de pago previsto y cambio (`expectedPaymentMethod`, `expectedTenderAmount`, `expectedExchangeRateSnapshot`, `expectedChangeNio`, `DEC-014`). | `200`, `403` |
| `POST` | `/orders` | `orders.create` | Crear pedido asociando cliente (`customerId` existente o `inlineCustomer` con teléfono estrictamente opcional) + ubicación (`locationId` existente o `inlineLocation` con dirección principal y referencias separadas) + ítems (`EXCHANGE`, `FULL_SALE`, `STANDARD`), pago previsto opcional (`expectedPaymentMethod`, `expectedTenderAmount`, `DEC-014`) y asignación inmediata opcional (`assignDriverIds` de 1–2 motorizados disponibles). | `Idempotency-Key` (`DEC-013`) en una sola transacción ACID; congela *snapshots* de cliente/dirección/referencias, precio vigente e `isCommissionable`; valida `EXCHANGE` solo si `tracksEmptyReturn = true`; calcula en servidor `expectedChangeNio` en `C$` (`Decimal`, congelando `expectedExchangeRateSnapshot` si es `CASH_USD` con `expectedTenderAmount`) y rechaza `400` (`EXPECTED_PAYMENT_METHOD_REQUIRED`, `TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS`, `EXPECTED_TENDER_INSUFFICIENT`) o `409` (`ACTIVE_EXCHANGE_RATE_REQUIRED`, `POSSIBLE_DUPLICATE`); responde `sharedPhoneWarning` no bloqueante si el teléfono ya existe; rechaza cantidades `<= 0`. | `201`, `400`, `403`, `409`, `422` |
| `GET` | `/orders/:id` | `orders.read` | Detalle completo del pedido, *snapshots*, pago previsto/cambio (`DEC-014`), historial de estados, entregas y pagos. | `DRIVER` recibe `403`/`404` si no es participante. Expone `expectedPaymentMethod`, `expectedTenderAmount`, `expectedExchangeRateSnapshot` y `expectedChangeNio` como strings decimales exactos o `null`. | `200`, `403`, `404` |
| `PATCH` | `/orders/:id` | `orders.update_draft` | Editar ubicación, canal o pago previsto (`expectedPaymentMethod`, `expectedTenderAmount`, `DEC-014`) mientras esté en `PENDING_APPROVAL`. | Bloqueado (`422`) tras aprobación/despacho. Recalcula `expectedChangeNio` y `expectedExchangeRateSnapshot` en servidor contra `totalNio`. | `200`, `400`, `403`, `409`, `422` |
| `POST` | `/orders/:id/approve` | `orders.approve` | Aprobar pedido (`PENDING_APPROVAL → APPROVED`). | Registra `approved_by_user_id`, `approved_at` y `order_status_history`. | `200`, `403`, `422` |
| `POST` | `/orders/:id/cancel` | `orders.cancel` | Cancelar pedido con motivo obligatorio. | Bloqueado si ya `DELIVERED`; garantiza `0` comisión (`P-04`). | `200`, `400`, `403`, `422` |
| `GET` | `/orders/:id/history` | `orders.read` | Consultar línea de tiempo inmutable (`order_status_history`). | Incluye actor y *timestamps*. | `200`, `403`, `404` |

### 2.6. Módulo `inventory-purchasing` (9 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/inventory/balances` | `inventory.read` | Consultar existencias de almacén por producto y `stockCondition` (`FULL`, `EMPTY`, `DAMAGED_LEAK`, `STANDARD`). | Aislado por sede; filtros por marca, tamaño y condición. | `200`, `403` |
| `GET` | `/inventory/kardex` | `inventory.read` | Consultar movimientos cronológicos inmutables (`inventory_movements`). | Filtros por fecha, producto, condición y `movementType`. | `200`, `403` |
| `POST` | `/inventory/adjustments` | `inventory.adjust` | Registrar ajuste autorizado de Kardex con motivo obligatorio. | Exclusivo `GENERAL_ADMIN`. `SELECT ... FOR UPDATE`; rechaza `409` si produciría saldo `< 0`. | `201`, `400`, `403`, `409` |
| `GET` | `/inventory/driver-custody` | `inventory.read` | Consultar saldos, movimientos en custodia y **carga guiada sugerida por entregas activas estándar** (`pendingDeliveries[]` + `suggestedLoad`). | `DRIVER` solo consulta su propia custodia (`scope: own`). Excluye `DAMAGED_REPLACEMENT`; calcula faltante neto (`required - custody`), evalúa entregas compartidas (`participantCount > 1`) por custodia combinada sin duplicar sugerencias y expone `warehouseAvailableQty`/`hasWarehouseShortage` sin mutar stock (`DEC-007`). | `200`, `403` |
| `POST` | `/inventory/driver-custody/load` | `inventory.dispatch_load` | Despachar cilindros del almacén a custodia del motorizado (`DISPATCH_OUT` ↔ `LOADED_FROM_STORE`). | Transacción ACID con `FOR UPDATE`; **no genera venta ni comisión**. | `201`, `400`, `403`, `409` |
| `POST` | `/inventory/driver-custody/return` | `inventory.dispatch_return` | Registrar retorno al almacén de cilindros llenos no vendidos, vacíos recogidos o `DAMAGED_LEAK`. | Transacción ACID con `FOR UPDATE`. | `201`, `400`, `403`, `409` |
| `GET` / `POST` / `PATCH` | `/purchasing/suppliers` y `/:id` | `purchasing.orders.read` / `purchasing.suppliers.manage` | Listar proveedores (`Admin`/`Contabilidad`) y gestionarlos (`Admin`). | Sin borrado físico. | `200`/`201`, `403` |
| `GET` / `POST` | `/purchasing/orders` | `purchasing.orders.read` / `purchasing.orders.create` | Listar y crear compras de abastecimiento (`DRAFT`). | **`Contabilidad` y `Admin` autorizados (`DEC-012`)**. Rechaza cantidades `<= 0` o costos `< 0`. | `200`/`201`, `400`, `403` |
| `POST` | `/purchasing/orders/:id/confirm` | `purchasing.orders.confirm` | Confirmar recepción de compra (`DRAFT → CONFIRMED`) e ingresar stock al Kardex (`+FULL`, opcional `-EMPTY`). | **`Contabilidad` y `Admin` autorizados (`DEC-012`)**; `Idempotency-Key`; auditoría `PURCHASE_CONFIRMED`. | `200`, `403`, `409`, `422` |

### 2.7. Módulo `dispatch-commissions` (11 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/drivers` | `drivers.read` | Listar padrón de motorizados de la sede (y estado activo/capacidad). | `DRIVER` solo lee su propio perfil. | `200`, `403` |
| `PATCH` | `/drivers/:id` | `drivers.manage` | Actualizar placa, capacidad de moto o desactivar perfil de motorizado. | Exclusivo `GENERAL_ADMIN`. | `200`, `400`, `403`, `404` |
| `POST` | `/deliveries` | `deliveries.assign` | Asignar pedido aprobado a **1 o 2 motorizados** (`STANDARD_ORDER`) o crear despacho de reemplazo (`DAMAGED_REPLACEMENT`). | Valida suma de pesos `= 1.0000` (por defecto `1.0` o `50/50` desde `commission_rules`) y advierte si supera `moto_cylinder_capacity`. Registra `assigned_at`. | `201`, `400`, `403`, `409`, `422` |
| `PATCH` | `/deliveries/:id/reassign` | `deliveries.reassign` | Reasignar participantes efectivos antes de la entrega confirmada (`P-07`). | Solo permitido en `ASSIGNED` o `IN_TRANSIT`. | `200`, `400`, `403`, `422` |
| `GET` | `/deliveries/my` | `orders.read` (`DRIVER`) | Bandeja móvil de entregas asignadas e historial propio del `Motorizado` (`SCR-18`, `SCR-20`). | Filtra obligatoriamente por `driverId` del JWT (`scope: own`). Incluye conteos de entregas completadas, cilindros entregados, duración dual y pago previsto/cambio en `C$` (`DEC-014`). | `200`, `403` |
| `GET` | `/deliveries/:id` | `orders.read` | Detalle operativo de una entrega específica con *snapshots* de dirección principal, referencias separadas y pago previsto/cambio (`SCR-19`, `DEC-014`). | `DRIVER` solo puede leer entregas donde es participante (`403` en entrega ajena). Expone `expectedPaymentMethod`, `expectedTenderAmount`, `expectedExchangeRateSnapshot` y `expectedChangeNio`. | `200`, `403`, `404` |
| `POST` | `/deliveries/:id/transition` | `deliveries.transition` | Transicionar estado (`ASSIGNED → IN_TRANSIT`, `IN_TRANSIT → DELIVERED` o `FAILED`). | `Idempotency-Key`. Registra `in_transit_at` / `delivered_at` y calcula **duración dual** (`total_duration_seconds`, `transit_duration_seconds`). Al pasar a `DELIVERED`: cierra custodia, ingresa vacío (si `EXCHANGE`), confirma venta y devenga `commission_entries` atómicamente (o `0` si `DAMAGED_REPLACEMENT`/`FAILED`). | `200`, `400`, `403`, `409`, `422` |
| `GET` | `/commissions/entries` | `commissions.read` | Listar comisiones devengadas, pendientes, liquidadas o ajustadas. | `DRIVER` solo consulta sus propias entradas (`scope: own`). | `200`, `403` |
| `GET` | `/commissions/settlements` | `commissions.read` | Listar pre-liquidaciones (`DRAFT`) y liquidaciones (`SETTLED`/`VOIDED`). | `DRIVER` solo consulta sus liquidaciones `SETTLED`. | `200`, `403` |
| `POST` | `/commissions/settlements` | `commissions.prepare_settlement` | **Preparar pre-liquidación (`DRAFT`)** agrupando comisiones `ACCRUED`/`PENDING` de un motorizado y período. | Permitido a **`Contabilidad` y `GENERAL_ADMIN` (`DEC-012`)**. No marca entradas como `SETTLED` todavía; audita `COMMISSION_SETTLEMENT_PREPARED`. | `201`, `400`, `403`, `409` |
| `POST` | `/commissions/settlements/:id/settle` | `commissions.settle` | **Aprobar y ejecutar liquidación definitiva e inmutable (`DRAFT → SETTLED`)**. | **Exclusivo `GENERAL_ADMIN` (`DEC-012`)**. `Idempotency-Key`; congela entradas y suma ajustes; audita `COMMISSION_SETTLED`. | `200`, `403`, `409`, `422` |
| `POST` | `/commissions/adjustments` | `commissions.adjust` | Registrar nota de ajuste auditada (admite signo positivo o negativo con motivo obligatorio). | **Exclusivo `GENERAL_ADMIN` (`PROP-OQ-004`, `DEC-012`)**. Audita `COMMISSION_ADJUSTED`. | `201`, `400`, `403` |

### 2.8. Módulo `cash-payments` (8 endpoints)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/cash/registers` | `cash.sessions.open` | Listar cajas físicas de la sede y su sesión activa (si existe). | Aislado por sede. | `200`, `403` |
| `POST` | `/cash/sessions/open` | `cash.sessions.open` | Abrir sesión de caja con saldos iniciales `openingCashNio >= 0` y `openingCashUsd >= 0`. | Índice único parcial impide doble sesión abierta (`409 CASH_SESSION_ALREADY_OPEN`). | `201`, `400`, `403`, `409` |
| `GET` | `/cash/sessions/current` | `cash.sessions.open` | Consultar sesión abierta con acumulados esperados separados (`C$`, `USD`, vouchers débito POS). | Incluye tipo de cambio vigente de referencia. | `200`, `403`, `404` |
| `POST` | `/cash/sessions/:id/close` | `cash.sessions.close` | Cerrar sesión registrando arqueo físico separado (`countedCashNio`, `countedCashUsd`, `countedDebitPosNio`, `countedDebitPosUsd`). | `Idempotency-Key`; congela `closing_exchange_rate_snapshot`, calcula `consolidated_total_nio` y `difference_nio`; audita `CASH_SESSION_CLOSED`. | `200`, `400`, `403`, `409`, `422` |
| `POST` | `/payments` | `payments.record` | Registrar cobro de pedido en `CASH_NIO`, `CASH_USD`, `DEBIT_POS_NIO` o `DEBIT_POS_USD`. | `Idempotency-Key`; **rechaza `400` cualquier método no permitido (crédito/ACH/online)** y montos `<= 0`. Si `USD`, aplica *snapshot* de `exchange_rates` y calcula `changeNio` siempre en `C$`. Cero PAN/CVV. | `201`, `400`, `403`, `409`, `422` |
| `POST` | `/payments/:id/void` | `payments.void` | Anular lógicamente pago mal registrado con motivo obligatorio. | Exclusivo `GENERAL_ADMIN`; audita `PAYMENT_VOIDED`. | `200`, `400`, `403`, `422` |
| `POST` | `/cash/movements` | `cash.sessions.open` | Registrar ingreso/egreso operativo de efectivo dentro de la sesión abierta. | Rechaza montos `<= 0`; vincula a `cash_session_id` abierta. | `201`, `400`, `403`, `422` |
| `POST` | `/cash/driver-settlements` | `cash.driver_settlement.record` | Registrar rendición de efectivo (`C$`, `USD`) y vouchers débito POS entregados por el motorizado. | Vincula pagos cobrados en ruta a la sesión de caja abierta. | `201`, `400`, `403`, `422` |

### 2.9. Módulo `reports` (3 endpoints parametrizados cubriendo Dashboard + 10 Reportes)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/dashboard` | `reports.dashboard.read` | Indicadores operativos y comerciales (filtros: `dateFrom`, `dateTo`, `driverId`, `brandId`, `productId`, `status`, `scope=establishment|consolidated`). | `scope=consolidated` solo para `GENERAL_ADMIN`. `DRIVER` recibe únicamente resumen propio. | `200`, `400`, `403` |
| `GET` | `/reports/:reportSlug` | `reports.<slug>.read` | Consulta tabular JSON paginada de los 10 reportes (`sales`, `orders`, `customers`, `locations`, `drivers`, `commissions`, `inventory`, `kardex`, `purchases`, `cash-payments`). | Aplica filtros de fecha, sede y dimensiones; `DRIVER` solo `orders`, `drivers` y `commissions` en `scope: own`. | `200`, `400`, `403` |
| `GET` | `/reports/:reportSlug/export` | `reports.<slug>.export_csv` / `export_pdf` | Descargar cualquiera de los 10 reportes con `?format=csv` o `?format=pdf` y mismos filtros de consulta. | **`Contabilidad` recibe `403 Forbidden` si `reportSlug` ∈ `{customers, locations}` (`DEC-012`)**; permitida en `purchases` y demás reportes operativos/financieros. `DRIVER` recibe `403` en todos. CSV: `UTF-8 BOM`, `,`, `DD/MM/AAAA`, anti CSV Injection; PDF: logotipo CGE. Audita `REPORT_EXPORTED`. | `200`, `400`, `403` |

### 2.10. Módulo `audit` (1 endpoint)

| Método | Ruta (`/api/v1/...`) | Permiso RBAC exacto | Propósito | Reglas / Validaciones clave | Códigos HTTP |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/audit/logs` | `audit.logs.read` | Consultar bitácora inmutable filtrada por fecha, módulo, actor, entidad y acción. | Exclusivo `GENERAL_ADMIN`. Solo lectura (nunca editar ni borrar). | `200`, `403` |

---

## 3. Contratos DTO clave de los 8 flujos críticos transaccionales (`PROPOSED`)

### Flujo 1 — Alta de usuario por `Contabilidad` y bloqueo anti-escalamiento (`POST /api/v1/users`)
```json
// Request válido (Contabilidad creando Motorizado)
{
  "username": "j.perez",
  "fullName": "Juan Pérez",
  "role": "DRIVER",
  "temporaryPassword": "Temp#ChangeMe1",
  "driverProfile": { "driverCode": "MOT-04", "vehiclePlate": "LE-12345", "motoCylinderCapacity": 6 }
}
// Response 403 si Contabilidad intenta role = "GENERAL_ADMIN" o "ACCOUNTING"
{
  "statusCode": 403,
  "errorCode": "PRIVILEGE_ESCALATION_BLOCKED",
  "message": "El rol Contabilidad solo está autorizado para crear cuentas de Motorizado (DRIVER).",
  "timestamp": "2026-12-15T15:30:00.000Z",
  "requestId": "req_sec_01"
}
```

### Flujo 2 — Búsqueda inteligente de ubicaciones (`POST /api/v1/locations/match-search`, `PROP-OQ-006`)
```json
// Request
{ "phone": "+505 8888-1234", "neighborhoodId": "uuid-sutiaba", "primaryAddress": "De la iglesia 2 cdra abajo", "additionalReferences": "portón azul" }
// Response 200 (diccionario cardinal abajo<->oeste aplicado solo al puntaje; texto original intacto)
{
  "data": {
    "sharedPhoneWarning": true,
    "matchedCustomers": [{ "customerId": "uuid-c1", "fullName": "María López", "phone": "88881234" }],
    "candidates": [{
      "locationId": "uuid-loc1",
      "primaryAddress": "De la iglesia 2 cuadras al oeste",
      "additionalReferences": "portón azul",
      "score": 0.9125,
      "matchLevel": "PROBABLE",
      "requiresExplicitConfirmation": true,
      "associatedCustomers": [{ "customerId": "uuid-c1", "fullName": "María López", "roleInLocation": "TITULAR", "operationalAlias": "Casa principal" }]
    }]
  }
}
```

### Flujo 3 — Creación atómica de pedido (`SCR-04`), asignación 1–2 motorizados y entrega con duración dual
```json
// POST /api/v1/orders (Request — referencia existente y/o alta en línea en 1 transacción con Idempotency-Key DEC-013)
{
  "customerId": "uuid-c1",
  "inlineCustomer": {
    "fullName": "María López",
    "phone": "+505 8888-1234",
    "phoneType": "MOBILE"
  },
  "locationId": "uuid-loc1",
  "inlineLocation": {
    "neighborhoodId": "uuid-sutiaba",
    "primaryAddress": "De la iglesia 2 cuadras al oeste",
    "additionalReferences": "Portón azul, casa esquinera",
    "confirmDuplicate": false
  },
  "sourceChannel": "PHONE",
  "items": [{ "productId": "uuid-tropigas-25", "fulfillmentMode": "EXCHANGE", "quantity": 1 }],
  "expectedPaymentMethod": "CASH_NIO",
  "expectedTenderAmount": "1000.00",
  "assignDriverIds": ["uuid-d1"]
}
// Nota: customerId y inlineCustomer son mutuamente excluyentes (phone es estrictamente opcional en inlineCustomer);
// locationId y inlineLocation son mutuamente excluyentes; assignDriverIds (1..2 motorizados disponibles) es opcional;
// expectedPaymentMethod y expectedTenderAmount (DEC-014) son opcionales; el servidor calcula expectedChangeNio en C$
// (y congela expectedExchangeRateSnapshot cuando expectedPaymentMethod = "CASH_USD" con expectedTenderAmount).
// POST /api/v1/deliveries (Asignación 2 motorizados con bolsa única 50/50 editable)
{
  "orderId": "uuid-ord1",
  "deliveryType": "STANDARD_ORDER",
  "participants": [
    { "driverId": "uuid-d1", "participantRole": "PRINCIPAL", "weight": "0.5000" },
    { "driverId": "uuid-d2", "participantRole": "SUPPORT", "weight": "0.5000" }
  ]
}
// POST /api/v1/deliveries/:id/transition (Motorizado marca DELIVERED — respuesta)
// Nota: En Ola 2B actualiza entrega/pedido/historial y duración dual; impacto Kardex y devengo commission_entries se activan en Ola 3.
{
  "data": {
    "deliveryId": "uuid-del1",
    "status": "DELIVERED",
    "assignedAt": "2026-12-15T15:00:00.000Z",
    "inTransitAt": "2026-12-15T15:08:00.000Z",
    "deliveredAt": "2026-12-15T15:23:00.000Z",
    "totalDurationSeconds": 1380,
    "transitDurationSeconds": 900,
    "assignedToDeliveredSeconds": 1380,
    "inTransitToDeliveredSeconds": 900
  }
}
```

### Flujo 4 — Compra/abastecimiento y reemplazo `DAMAGED_LEAK`
```json
// POST /api/v1/purchasing/orders (Contabilidad o Admin — DEC-012)
{
  "supplierId": "uuid-tropigas-sup",
  "purchaseDate": "2026-12-15",
  "items": [{ "productId": "uuid-tropigas-25", "quantityReceived": 50, "emptiesReturnedToSupplier": 48, "unitCostNio": "410.00" }]
}
// POST /api/v1/deliveries (Reemplazo por daño/fuga: mueve Kardex DAMAGED_LEAK, 0 venta y 0 comisión)
{
  "orderId": "uuid-ord1",
  "deliveryType": "DAMAGED_REPLACEMENT",
  "participants": [{ "driverId": "uuid-d1", "participantRole": "PRINCIPAL", "weight": "1.0000" }]
}
```

### Flujo 5 — Cobro multimoneda en `USD` con vuelto en `C$` y cierre físico de caja
```json
// POST /api/v1/payments (Pedido de C$ 500.00 pagado con USD 20.00 a TC 36.6243)
{
  "orderId": "uuid-ord1",
  "cashSessionId": "uuid-cs1",
  "paymentMethod": "CASH_USD",
  "currency": "USD",
  "amountOriginal": "20.00"
}
// Response 201 (snapshot de TC y vuelto siempre en C$)
{
  "data": {
    "paymentId": "uuid-pay1",
    "amountOriginal": "20.00",
    "currency": "USD",
    "exchangeRateApplied": "36.6243",
    "amountNio": "732.49",
    "orderTotalNio": "500.00",
    "changeNio": "232.49"
  }
}
// POST /api/v1/cash/sessions/:id/close (Desglose físico separado + consolidado C$)
{
  "countedCashNio": "14250.00",
  "countedCashUsd": "120.00",
  "countedDebitPosNio": "3500.00",
  "countedDebitPosUsd": "40.00",
  "notes": "Cierre turno vespertino Sutiaba"
}
```

### Flujo 6 — Pre-liquidación (`Contabilidad`) vs. Liquidación definitiva (`Admin`)
```json
// POST /api/v1/commissions/settlements (Contabilidad o Admin — crea DRAFT)
{ "driverId": "uuid-d1", "periodStart": "2026-12-01", "periodEnd": "2026-12-15" }
// POST /api/v1/commissions/settlements/:id/settle (Exclusivo GENERAL_ADMIN — congela SETTLED)
{ "confirmSettlement": true }
// POST /api/v1/commissions/adjustments (Exclusivo GENERAL_ADMIN — nota con signo permitido)
{ "driverId": "uuid-d1", "settlementId": "uuid-set1", "amountNio": "-25.00", "reason": "Ajuste por devolución autorizada #ORD-104" }
```

### Flujo 7 — Exportación de reportes (`GET /api/v1/reports/:slug/export?format=csv|pdf`)
- **Cabeceras CSV (`PROP-002`):** `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="cge_sutiaba_ventas_20261215-1530.csv"`, bytes iniciales `0xEF 0xBB 0xBF` (BOM).
- **Cabeceras PDF (`DEC-011`):** `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="cge_sutiaba_kardex_20261215-1530.pdf"`.
- **Seguridad `DEC-012`:** `GET /api/v1/reports/customers/export?format=csv` o `/reports/locations/export?format=pdf` invocado por `ACCOUNTING` retorna **`403 Forbidden`** (`errorCode: "REPORT_EXPORT_FORBIDDEN"`).

### Flujo 8 — Configuraciones globales (`POST /api/v1/settings/commission-rules` y `/exchange-rates`)
```json
// Exclusivo GENERAL_ADMIN — crea nueva versión vigente sin alterar históricos
{ "rate": "0.1000", "splitPolicy": "EQUAL_50_50", "defaultTwoDriverWeights": { "PRINCIPAL": "0.5000", "SUPPORT": "0.5000" } }
{ "fromCurrency": "USD", "toCurrency": "NIO", "rate": "36.6243" }
```

---

## 4. Frontera reservada para Fase 2 (`RESERVADO FASE 2 — NO IMPLEMENTAR EN MVP`)

- **Espacio de rutas reservado:** `/api/v1/integrations/...` (autenticación máquina-a-máquina / firma criptográfica de webhooks + `Idempotency-Key` obligatoria) para:
  - Webhooks y callbacks autenticados de pasarela de pagos en línea (`GATE-07`, máquina de estados `PROP-003`).
  - Integraciones futuras de WhatsApp/n8n y agente de voz.
  - Endpoints futuros de fichas operativas imprimibles de ubicaciones (`GATE-06`).
- **Constancia expresa MVP:** En el MVP existen **0 endpoints** de crédito comercial, cuentas por cobrar, transferencias ACH, pasarela de pagos en línea o impresión operativa individual de direcciones.
