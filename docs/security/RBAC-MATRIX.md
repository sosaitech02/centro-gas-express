# CGE — Matriz de Control de Acceso y Seguridad (RBAC Matrix)

- **Estado del documento:** `APROBADO (Línea base GATE-03)`
- **Versión:** `1.0.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/security/RBAC-MATRIX.md`
- **Línea base normativa:** `docs/` `v0.4.0` (`GATE-01..03` `APPROVED`; `DEC-006`, `DEC-008`, `DEC-009`, `DEC-010`, `DEC-012`, `PROP-OQ-004`, `PROP-OQ-006`, `RNF-SEG-01..03`, `RNF-DAT-03`).

---

## 1. Propósito y principios rectores (`CONFIRMED`)

Definir la matriz autoritativa de permisos, alcance por establecimiento, salvaguardas anti-escalamiento, ciclo de vida de sesiones y auditoría de seguridad para los **tres roles oficiales del MVP** en el backend `NestJS` ([`SYSTEM-ARCHITECTURE.md`](../architecture/SYSTEM-ARCHITECTURE.md)) y el modelo de datos ([`DATABASE-DESIGN.md`](../architecture/DATABASE-DESIGN.md)).

### Principios innegociables
1. **Autorización obligatoria en servidor (`RNF-SEG-01`):** El frontend puede ocultar menús y botones por ergonomía, pero toda autorización se valida en los guards y servicios de `NestJS`.
2. **Denegación por defecto (*Default Deny*):** Toda acción o recurso no autorizado explícitamente responde `HTTP 403 Forbidden`.
3. **Aislamiento estricto por establecimiento (`DEC-006`, `RNF-SEG-02`):** Ningún rol puede leer ni escribir recursos de un `establishment_id` al que no esté asignado en `user_establishments`.
4. **Cero eliminación física destructiva (`DEC-008`, `RNF-DAT-03`):** **Ningún rol** —incluido `Administrador General`— posee permiso `*.hard_delete`. Todas las bajas son lógicas (`deactivate`) o anulaciones auditadas (`void`/`cancel`).

---

## 2. Perfiles oficiales y fronteras exactas (`CONFIRMED` — `DEC-008`)

| Rol técnico (`users.role`) | Nombre de negocio | Frontera confirmada de responsabilidad | Prohibiciones explícitas |
| :--- | :--- | :--- | :--- |
| **`GENERAL_ADMIN`** | **Administrador General** | Acceso administrativo y operativo completo dentro de su(s) establecimiento(s). Único autorizado para administrar **catálogos maestros**, **Configuraciones** (`RF-CFG-01..02`), **fusión de ubicaciones** (`PROP-OQ-006`), **edición/desactivación/reseteo de usuarios**, ajustes auditados de inventario/comisiones y lectura de auditoría. | **Prohibido** borrado físico destructivo (`RNF-DAT-03`), consultar contraseñas en texto plano o modificar registros liquidados sin nota de ajuste. |
| **`ACCOUNTING`** | **Contabilidad** | **Crea únicamente** usuarios con rol **`Motorizado`**. **Crea y edita** clientes, teléfonos, ubicaciones y asociaciones N:M. Crea, aprueba y asigna pedidos (1–2 motorizados), registra y confirma compras de abastecimiento (`DEC-012`), gestiona despachos/custodia, prepara pre-liquidaciones de comisiones, opera caja multimoneda (`C$`/`USD` efectivo y débito POS), cierres físicos de caja, rendiciones y exportaciones CSV/PDF de reportes operativos/financieros autorizados. | **Prohibido** crear usuarios `Administrador General` o `Contabilidad` (`RNF-SEG-03`); **prohibido** editar, desactivar o resetear contraseñas de cualquier usuario; **prohibido** crear/editar catálogos maestros o Configuraciones; **prohibido** fusionar ubicaciones, ejecutar liquidaciones definitivas o ajustes de comisiones (`DEC-012`), **exportar masivamente `Clientes` o `Ubicaciones`** (`DEC-012`) o ejecutar borrado físico. |
| **`DRIVER`** | **Motorizado** | Visualiza **únicamente** sus pedidos/entregas asignadas (`scope: own`). Actualiza estados operativos autorizados (`En camino`, `Entregado`, `Fallido` con motivo) registrando duración dual automática (`Asignado → Entregado` y `En camino → Entregado`). Consulta su historial, conteo de entregas y comisiones propias (`scope: own`). | **Prohibido** ver pedidos de otros motorizados, consultar cartera general de clientes, acceder a caja/compras/Kardex/Configuraciones/usuarios o exportar reportes administrativos. |

---

## 3. Matriz granular de permisos por módulo y acción

**Convención:** `SÍ` = Permitido en su establecimiento · `PROPIO` = Solo registros donde el usuario es participante/titular (`scope: own`) · `RESTRINGIDO` = Permitido bajo condición estricta indicada en la columna *Restricciones* · `NO` = `HTTP 403 Forbidden`.

| Módulo | Recurso | Permiso (`module.action`) | `GENERAL_ADMIN` | `ACCOUNTING` | `DRIVER` | Restricciones / Alcance | Estado |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- | :---: |
| **`iam`** | Usuarios | `iam.users.read` | `SÍ` | `RESTRINGIDO` | `PROPIO` | `Contabilidad` solo lista cuentas `Motorizado` (y su propio perfil) para operación/asignación; `Motorizado` solo su perfil. | `CONFIRMED` / `PROPOSED` |
| **`iam`** | Usuarios | `iam.users.create` | `SÍ` | `RESTRINGIDO` | `NO` | **`Contabilidad` solo puede crear `role = DRIVER`** (`RNF-SEG-03`); `403` si intenta `GENERAL_ADMIN` o `ACCOUNTING`. | `CONFIRMED` |
| **`iam`** | Usuarios | `iam.users.update` | `SÍ` | `NO` | `NO` | Exclusivo `Administrador General` (`DEC-008`). | `CONFIRMED` |
| **`iam`** | Usuarios | `iam.users.deactivate` | `SÍ` | `NO` | `NO` | Desactivación lógica + revocación inmediata de `refresh_tokens`; impide auto-desactivarse si es único admin activo. | `CONFIRMED` |
| **`iam`** | Usuarios | `iam.users.reset_password` | `SÍ` | `NO` | `NO` | Genera contraseña temporal + `must_change_password = true` + revoca sesiones activas. Nunca muestra contraseña previa. | `CONFIRMED` |
| **`iam`** | Sesión propia | `iam.auth.change_own_password` | `SÍ` | `SÍ` | `SÍ` | Requiere contraseña actual válida (o flujo forzado `must_change_password`). | `PROPOSED` |
| **`organization-settings`** | Establecimientos | `org.establishments.read` | `SÍ` | `SÍ` | `SÍ` | Solo establecimientos asignados en `user_establishments`. | `CONFIRMED` |
| **`organization-settings`** | Configuraciones | `settings.general.read` | `SÍ` | `SÍ` | `NO` | Lectura de parámetros operativos vigentes (ej. tipo de cambio y umbrales para recepción/caja). | `CONFIRMED` |
| **`organization-settings`** | Configuraciones | `settings.general.manage` | `SÍ` | `NO` | `NO` | Modificar umbrales `PROP-OQ-006`, logotipo y parámetros generales (`RF-CFG-01`). | `CONFIRMED` |
| **`organization-settings`** | Reglas comisión | `settings.commissions.manage` | `SÍ` | `NO` | `NO` | Versionar tasa (`10 %` inicial) y reparto multi-motorizado (`50/50` inicial editable, `RF-CFG-02`). | `CONFIRMED` |
| **`organization-settings`** | Tipo de cambio | `settings.exchange_rate.manage` | `SÍ` | `NO` | `NO` | Versionar tipo de cambio fijo manual `USD → NIO` (`RF-CFG-02`, `DEC-010`). | `CONFIRMED` |
| **`customers-locations`** | Clientes | `customers.read` | `SÍ` | `SÍ` | `NO` | Aislado por `establishment_id`; `Motorizado` solo ve nombre/dirección del *snapshot* dentro de su entrega asignada. | `CONFIRMED` |
| **`customers-locations`** | Clientes | `customers.create` / `update` | `SÍ` | `SÍ` | `NO` | Incluye teléfonos (advirtiendo si es compartido) y relación N:M (`DEC-008`, `PROP-OQ-006`). | `CONFIRMED` |
| **`customers-locations`** | Clientes | `customers.deactivate` | `SÍ` | `NO` | `NO` | Desactivación lógica sin borrado físico (`RNF-DAT-03`). | `PROPOSED` |
| **`customers-locations`** | Barrios/Sectores | `locations.neighborhoods.manage` | `SÍ` | `NO` | `NO` | Catálogo normalizado de barrios y alias reservado al Admin (lectura para `Contabilidad`). | `PROPOSED` |
| **`customers-locations`** | Ubicaciones | `locations.read` / `search_match` | `SÍ` | `SÍ` | `NO` | Búsqueda con puntaje y diccionario cardinal (*abajo↔oeste*, *arriba↔este*); decisión auditada (`PROP-OQ-006`). | `CONFIRMED` |
| **`customers-locations`** | Ubicaciones | `locations.create` / `update` | `SÍ` | `SÍ` | `NO` | Siempre dirección principal y referencias separadas; confirmación manual ante `POSIBLE_DUPLICADO`. | `CONFIRMED` |
| **`customers-locations`** | Ubicaciones | `locations.merge` | `SÍ` | `NO` | `NO` | **Exclusivo `Administrador General`** con trazabilidad `merged_into_location_id` y auditoría (`PROP-OQ-006`). | `CONFIRMED` |
| **`catalog`** | Catálogos maestros | `catalog.read` | `SÍ` | `SÍ` | `NO` | Lectura de productos, marcas, tamaños y precios vigentes para operar pedidos/compras. | `CONFIRMED` |
| **`catalog`** | Catálogos maestros | `catalog.manage` / `deactivate` | `SÍ` | `NO` | `NO` | **Exclusivo `Administrador General`**: categorías, marcas, tamaños, productos, bandera `is_commissionable` y precios (`DEC-008`). | `CONFIRMED` |
| **`orders`** | Pedidos | `orders.read` | `SÍ` | `SÍ` | `PROPIO` | `Motorizado` solo lee pedidos donde participa en una entrega activa/histórica. | `CONFIRMED` |
| **`orders`** | Pedidos | `orders.create` / `update_draft` | `SÍ` | `SÍ` | `NO` | Guarda explícitamente `customer_id`, `location_id` y *snapshots* inmutables. | `CONFIRMED` |
| **`orders`** | Pedidos | `orders.approve` | `SÍ` | `SÍ` | `NO` | Aprueba pedido para despacho (`DEC-008`). | `CONFIRMED` |
| **`orders`** | Pedidos | `orders.cancel` | `SÍ` | `SÍ` | `NO` | Anulación lógica con motivo obligatorio (sin borrado físico; `0` comisión). | `CONFIRMED` |
| **`inventory-purchasing`** | Inventario / Kardex | `inventory.read` | `SÍ` | `SÍ` | `PROPIO` | `Motorizado` solo puede ver su propia custodia actual si se habilita en vista móvil; almacén general solo Admin/Contabilidad. | `CONFIRMED` / `PROPOSED` |
| **`inventory-purchasing`** | Custodia / Despacho | `inventory.dispatch_load` / `return` | `SÍ` | `SÍ` | `NO` | Cargar cilindros a custodia del motorizado y recibir vacíos/dañados/no entregados al retornar. | `PROPOSED` |
| **`inventory-purchasing`** | Ajustes Kardex | `inventory.adjust` | `SÍ` | `NO` | `NO` | Ajustes manuales autorizados con motivo obligatorio y auditoría (`RNF-DAT-05`, `RNF-AUD-01`). | `PROPOSED` |
| **`inventory-purchasing`** | Proveedores | `purchasing.suppliers.manage` | `SÍ` | `NO` | `NO` | Proveedores considerados catálogo maestro; lectura para `Contabilidad`. | `PROPOSED` |
| **`inventory-purchasing`** | Compras | `purchasing.orders.read` | `SÍ` | `SÍ` | `NO` | Consulta de abastecimiento de cilindros llenos. | `CONFIRMED` |
| **`inventory-purchasing`** | Compras | `purchasing.orders.create` / `confirm` | `SÍ` | `SÍ` | `NO` | `Contabilidad` puede registrar y confirmar abastecimientos con entrada atómica al Kardex y auditoría obligatoria (`DEC-012`). Sin borrado físico. | `CONFIRMED` |
| **`dispatch-commissions`** | Motorizados | `drivers.read` | `SÍ` | `SÍ` | `PROPIO` | Padrón de motorizados del establecimiento. | `CONFIRMED` |
| **`dispatch-commissions`** | Motorizados | `drivers.manage` | `SÍ` | `RESTRINGIDO` | `NO` | `Contabilidad` solo crea perfil de motorizado al dar de alta la cuenta `DRIVER`; edición/desactivación exclusiva de `Administrador General`. | `CONFIRMED` |
| **`dispatch-commissions`** | Entregas | `deliveries.assign` / `reassign` | `SÍ` | `SÍ` | `NO` | Asignar 1 o 2 motorizados (y crear reemplazo `DAMAGED_REPLACEMENT`, `DEC-007`, `DEC-008`). | `CONFIRMED` |
| **`dispatch-commissions`** | Entregas | `deliveries.transition` | `SÍ` | `RESTRINGIDO` | `PROPIO` | `Motorizado` ejecuta `IN_TRANSIT`, `DELIVERED`, `FAILED` en sus entregas (registrando duración dual); Admin/Contabilidad pueden registrar cierre asistido con auditoría ante falla móvil. | `CONFIRMED` |
| **`dispatch-commissions`** | Comisiones | `commissions.read` | `SÍ` | `SÍ` | `PROPIO` | `Motorizado` solo consulta sus propias comisiones e historial de entregas (`DEC-008`). | `CONFIRMED` |
| **`dispatch-commissions`** | Pre-liquidación | `commissions.prepare_settlement` | `SÍ` | `SÍ` | `NO` | Preparar y consultar borrador de corte (`status = DRAFT`) de comisiones para revisión (`DEC-012`). | `CONFIRMED` |
| **`dispatch-commissions`** | Liquidaciones | `commissions.settle` | `SÍ` | `NO` | `NO` | **Exclusivo `Administrador General`** por segregación de funciones: aprueba y ejecuta liquidación definitiva e inmutable (`DRAFT → SETTLED`, `DEC-012`). | `CONFIRMED` |
| **`dispatch-commissions`** | Ajustes comisión | `commissions.adjust` | `SÍ` | `NO` | `NO` | Notas de ajuste sobre comisiones/liquidaciones exclusivas de `Administrador General` (`PROP-OQ-004`, `DEC-012`). | `CONFIRMED` |
| **`cash-payments`** | Cajas / Sesiones | `cash.sessions.open` / `close` | `SÍ` | `SÍ` | `NO` | Apertura y cierre físico separado (`C$`, `USD`, vouchers débito POS + consolidado `C$`, `DEC-010`). | `CONFIRMED` |
| **`cash-payments`** | Pagos | `payments.record` | `SÍ` | `SÍ` | `NO` | Solo `CASH_NIO`, `CASH_USD`, `DEBIT_POS_NIO`, `DEBIT_POS_USD` (vuelto `C$`, *snapshot* TC, cero PAN/CVV). | `CONFIRMED` |
| **`cash-payments`** | Pagos | `payments.void` | `SÍ` | `NO` | `NO` | Anulación lógica de un pago mal registrado reservada a `Administrador General` con motivo y auditoría. | `PROPOSED` |
| **`cash-payments`** | Rendición chofer | `cash.driver_settlement.record` | `SÍ` | `SÍ` | `NO` | Recepción y cuadre de efectivo/vouchers entregados por el motorizado. | `CONFIRMED` |
| **`audit`** | Bitácora | `audit.logs.read` | `SÍ` | `NO` | `NO` | Consulta de auditoría inmutable exclusiva de `Administrador General`. | `PROPOSED` |
| **Todos** | Cualquier recurso | `*.hard_delete` | **`NO`** | **`NO`** | **`NO`** | **Prohibido permanentemente para todos los roles (`DEC-008`, `RNF-DAT-03`).** | `CONFIRMED` |

---

## 4. Control de acceso a Dashboard y Exportaciones CSV / PDF (`REPORTING.md` — `DEC-012`)

Las descargas `CSV` (`UTF-8 BOM`, `,`, `DD/MM/AAAA`, anti CSV Injection) y `PDF` (logotipo CGE) validan en servidor el permiso específico de exportación por reporte (`reports.<slug>.export_csv` / `export_pdf`) y el `establishment_id` (`RNF-SEG-01`, `CA-REP-03`). Conforme a **`DEC-012`**, existen **0 permisos `PENDING` en el MVP**:

| # | Reporte MVP | `GENERAL_ADMIN` (Ver / CSV / PDF) | `ACCOUNTING` (Ver / CSV / PDF) | `DRIVER` (Ver / CSV / PDF) | Estado de permiso |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 0 | **Dashboard Operativo** | `SÍ` (Completo / Consolidado multi-sede) | `SÍ` (Operativo / Caja de su sede) | `PROPIO` (Solo resumen propio) | `CONFIRMED` |
| 1 | **Ventas** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `NO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 2 | **Pedidos** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `PROPIO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 3 | **Clientes** | `SÍ / SÍ / SÍ` | `SÍ / NO / NO` | `NO / NO / NO` | `CONFIRMED` (`DEC-012` — exportación masiva exclusiva Admin) |
| 4 | **Ubicaciones (Estadístico)** | `SÍ / SÍ / SÍ` | `SÍ / NO / NO` | `NO / NO / NO` | `CONFIRMED` (`DEC-012` — exportación masiva exclusiva Admin) |
| 5 | **Motorizados** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `PROPIO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 6 | **Comisiones** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `PROPIO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 7 | **Inventario** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `NO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 8 | **Kardex** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `NO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 9 | **Compras** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `NO / NO / NO` | `CONFIRMED` (`DEC-012`) |
| 10 | **Caja y Pagos** | `SÍ / SÍ / SÍ` | `SÍ / SÍ / SÍ` | `NO / NO / NO` | `CONFIRMED` (`DEC-012`) |

> **Protección de cartera de clientes (`DEC-012`):** Si `Contabilidad` intenta invocar los endpoints de exportación CSV o PDF de **`Clientes`** o **`Ubicaciones`**, el backend responde **`HTTP 403 Forbidden`** sin generar archivo y registra el intento en auditoría de seguridad. `Motorizado` recibe **`HTTP 403 Forbidden`** ante cualquier endpoint de exportación masiva.

---

## 5. Ciclo de vida de credenciales, sesiones y salvaguarda anti-escalamiento

### 5.1. Contraseñas y credenciales (`PROPOSED` / `CONFIRMED`)
- **Hashing:** Almacenamiento exclusivo de hash robusto (`argon2id` preferido o `bcrypt` con costo ≥ 12) en `users.password_hash`. **Jamás** se almacena, loggea ni devuelve una contraseña existente en texto plano, ni siquiera al `Administrador General`.
- **Alta y reseteo seguro:** Toda cuenta nueva (creada por `Administrador General` o cuenta `DRIVER` creada por `Contabilidad`) y todo reseteo ejecutado por `Administrador General` activa `must_change_password = true`, obligando al usuario a definir su propia contraseña en el primer inicio de sesión.

### 5.2. Tokens JWT y revocación inmediata (`PROPOSED`)
- **Access Token JWT:** Vida corta (ej. `15 min`), firmado con secreto de entorno en servidor, portando `sub` (`user_id`), `role` y `establishment_ids` autorizados.
- **Refresh Token persistido (`refresh_tokens`):** Rotado en cada renovación y almacenado solo como hash SHA-256 en base de datos, entregado en cookie `HttpOnly` + `Secure` + `SameSite=Lax`.
- **Revocación inmediata obligatoria:** Al ejecutar cualquiera de las siguientes acciones en `iam`, el backend revoca en la misma transacción todos los `refresh_tokens` activos del usuario afectado y el `JwtAuthGuard` verifica `users.is_active = true` y coincidencia de rol actual (evitando que un token emitido antes de la revocación siga operando):
  1. Desactivación de usuario (`is_active = false`).
  2. Cambio de rol del usuario.
  3. Reseteo de contraseña por `Administrador General`.
  4. Cierre de sesión explícito.

### 5.3. Defensa en profundidad contra escalamiento de privilegios (`CONFIRMED` — `RNF-SEG-03`)
Para garantizar que `Contabilidad` nunca escale privilegios ni modifique usuarios existentes:
1. **Nivel Guard/Ruta (`RolesAndPermissionsGuard`):** Los endpoints `PATCH /users/:id`, `POST /users/:id/deactivate`, `POST /users/:id/reset-password`, `PATCH /settings/*`, `POST/PATCH /catalog/*` y `POST /locations/merge` exigen explícitamente rol `GENERAL_ADMIN`.
2. **Nivel Servicio (`IamService.createUser`):** Si `actor.role === 'ACCOUNTING'`, el servicio verifica explícitamente `dto.role === 'DRIVER'`; cualquier otro valor (`GENERAL_ADMIN`, `ACCOUNTING` o desconocido) lanza `403 Forbidden` y registra un evento `SECURITY_PRIVILEGE_ESCALATION_BLOCKED` en `audit_logs`.
3. **Nivel Establecimiento (`EstablishmentContextGuard`):** Al crear un `DRIVER`, `Contabilidad` solo puede asignarlo al `establishment_id` donde el propio actor está autorizado; jamás a otro establecimiento.
4. **Nivel Propiedad (`Motorizado` `scope: own`):** En `orders`, `deliveries` y `commissions`, si `actor.role === 'DRIVER'`, el servicio inyecta obligatoriamente el predicado `driver_id = actor.driverId` desde el token autenticado, ignorando cualquier parámetro `driverId` enviado en query o body.

---

## 6. Matriz de eventos obligatorios en `audit_logs` (`CONFIRMED` / `PROPOSED`)

| Categoría | Acción registrada (`audit_logs.action`) | Datos obligatorios en `before_data` / `after_data` / `metadata` |
| :--- | :--- | :--- |
| **Seguridad / IAM** | `USER_CREATED`, `USER_UPDATED`, `USER_DEACTIVATED`, `USER_PASSWORD_RESET`, `LOGIN_FAILED`, `SECURITY_PRIVILEGE_ESCALATION_BLOCKED` | `actor_user_id`, `actor_role`, `target_user_id`, rol asignado/cambiado, IP/User-Agent (sin contraseñas ni hashes). |
| **Configuraciones** | `SETTINGS_UPDATED`, `COMMISSION_RULE_VERSIONED`, `EXCHANGE_RATE_VERSIONED` | Valores previos y nuevos (`rate`, `split_policy`, `weights`, `exchange_rate`, umbrales) y vigencia. |
| **Catálogos** | `CATALOG_ITEM_CREATED`, `CATALOG_ITEM_UPDATED`, `CATALOG_PRICE_VERSIONED`, `CATALOG_ITEM_DEACTIVATED` | `product_id`, `is_commissionable`, precio anterior/nuevo. |
| **Ubicaciones** | `LOCATION_MATCH_DECISION`, `LOCATION_MERGED` | Candidatos sugeridos, puntajes, decisión del operador; en fusión: `source_location_id`, `target_location_id`, motivo. |
| **Inventario / Compras** | `PURCHASE_CONFIRMED`, `INVENTORY_ADJUSTMENT_RECORDED`, `DAMAGED_REPLACEMENT_DISPATCHED` | `product_id`, `stock_condition`, `quantity_delta`, saldos antes/después y motivo. |
| **Comisiones / Caja** | `COMMISSION_SETTLEMENT_PREPARED`, `COMMISSION_SETTLED`, `COMMISSION_ADJUSTED`, `CASH_SESSION_OPENED`, `CASH_SESSION_CLOSED`, `PAYMENT_VOIDED` | Montos por moneda, diferencias de arqueo, tipo de cambio aplicado y motivo de ajuste/anulación. |
| **Exportaciones** | `REPORT_EXPORTED` | Tipo de reporte (1..10), formato (`CSV`/`PDF`), filtros aplicados, conteo de filas y `establishment_id` (`RNF-AUD-01`). |
