# CGE — Registro de Decisiones y Propuestas (Decision Log)

- **Estado del documento:** `APROBADO (Línea base GATE-01, GATE-02 y GATE-03 + DEC-013)`
- **Versión:** `0.5.1`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/DECISION-LOG.md`

---

## 1. Propósito del documento

Registrar de forma cronológica y auditable las decisiones de alcance y reglas de negocio confirmadas (`CONFIRMED`), las propuestas técnicas y funcionales formalmente aprobadas por el Responsable del proyecto (`CONFIRMED / APPROVED`) y el índice de propuestas que permanecen en validación (`PROPOSED`).

> **Regla obligatoria:** Ninguna entrada con estado `PROPOSED` puede tratarse como decisión aprobada hasta que el cliente o responsable del proyecto la valide formalmente y se traslade a las secciones de decisiones aprobadas con fecha y evidencia. Asimismo, la aprobación de una propuesta individual no equivale a la aprobación automática de un Gate completo en [`GATES-REGISTRY.md`](./GATES-REGISTRY.md).

---

## 2. Decisiones de Negocio y Alcance Confirmadas (`CONFIRMED`)

### DEC-001 — Despliegue inicial en Sutiaba con arquitectura preparada para multi-establecimiento
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Requerimiento fundacional del cliente.
- **Contexto:** La primera operación del sistema será para una organización y un establecimiento único (*Centro Gas Express Sutiaba*), pero el negocio prevé crecer a más establecimientos.
- **Decisión:** El MVP se desplegará para una organización y el establecimiento *Centro Gas Express Sutiaba*, diseñando desde el inicio el aislamiento lógico para que futuros establecimientos mantengan operaciones e inventarios independientes (ampliado por `DEC-006`).
- **Referencias:** [`PROJECT-OVERVIEW.md`](./PROJECT-OVERVIEW.md), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-ORG-01`, `RF-ORG-02`).

### DEC-002 — Inclusión del módulo de Reportes y Exportaciones (CSV y PDF) en el MVP
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Requerimiento confirmado por el cliente.
- **Decisión:** Incorporar al alcance del MVP la consulta y exportación en **CSV** y **PDF** de reportes de ventas, pedidos, clientes, ubicaciones (listado tabular estadístico), motorizados, comisiones, inventario, Kardex, compras, caja y pagos, aplicando filtros por fechas, establecimiento y dimensiones pertinentes, y respetando obligatoriamente RBAC.
- **Referencias:** [`SCOPE.md`](./SCOPE.md), [`docs/modules/reports/REPORTING.md`](./modules/reports/REPORTING.md), [`docs/modules/reports/EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md).

### DEC-003 — Clasificación de Impresión Operativa de Ubicaciones como funcionalidad futura (Segunda Fase / Post-MVP)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Requerimiento del cliente y directriz de priorización del proyecto.
- **Decisión:** Clasificar la impresión operativa de ubicaciones como **funcionalidad futura (`OUT OF SCOPE` para el MVP)**, documentando su diferencia exacta frente al reporte tabular estadístico de ubicaciones del MVP y sin asumir impresoras térmicas ni hardware especializado.
- **Referencias:** [`SCOPE.md`](./SCOPE.md) (Sección 4), [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md).

### DEC-004 — Clasificación de Pagos Electrónicos en Línea como funcionalidad futura sujeta a investigación previa
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Requerimiento del cliente y regla de seguridad financiera del proyecto.
- **Decisión:**
  1. Clasificar los pagos electrónicos en línea como **funcionalidad futura (`OUT OF SCOPE` para el MVP)**, condicionada a investigación formal y selección verificada de proveedor (`GATE-07`).
  2. **No seleccionar ningún proveedor** ni afirmar disponibilidad de API/webhooks sin documentación oficial o confirmación directa del proveedor.
  3. Prohibir permanentemente el almacenamiento de números completos de tarjeta (PAN), CVV o credenciales bancarias en CGE.
  4. Exigir que un pago electrónico en línea solo pueda marcarse como confirmado tras verificar una respuesta autenticada del proveedor.
- **Referencias:** [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md), [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md).

### DEC-005 — Gobernanza documental: fuente única por tema y prohibición de carpetas placeholder
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Gobernanza técnica del proyecto.
- **Decisión:**
  1. Mantener los requisitos únicamente en `docs/analysis/`, dejando [`REQUIREMENTS.md`](./REQUIREMENTS.md) solo como índice breve.
  2. Separar el diseño interno de pagos ([`ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md)) de la investigación de bancos en Nicaragua ([`PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md)).
  3. Prohibir la creación de carpetas o plantillas vacías para fases futuras (`architecture/`, `security/`, `ux-ui/`, `testing/`, `infrastructure/`) hasta que se abra formalmente su fase respectiva.

### DEC-006 — Independencia total de catálogos, clientes y ubicaciones por establecimiento (Cierre de `OQ-001`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Respuesta directa del cliente a `OQ-001`.
- **Decisión:** Los catálogos de **clientes, ubicaciones, productos, marcas y presentaciones no se compartirán entre establecimientos**. Cada establecimiento tendrá sus propios registros, catálogo, precios, inventario y cartera de clientes independientes. El diseño físico de tablas y relaciones Prisma se realizará en la fase de arquitectura (`GATE-03`).
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-001`), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-ORG-03`), [`docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`](./analysis/NON-FUNCTIONAL-REQUIREMENTS.md) (`RNF-ARQ-01`).

### DEC-007 — Modelo operativo completo de cilindros e inventario en Kardex (Cierre de `OQ-002`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Respuesta del cliente y cierre final aprobado por el Responsable del proyecto (`OQ-002`).
- **Decisión:**
  1. **Abastecimiento:** Los cilindros son abastecidos llenos por el proveedor correspondiente a la marca (ej. TropiGas, Z, PetroGas, ESO u otro proveedor aplicable).
  2. **Flujos comerciales soportados en el MVP:**
     - **Intercambio (flujo habitual, ~99 % referencial):** entrega de cilindro lleno y recepción de cilindro vacío del domicilio.
     - **Venta completa:** venta de cilindro completo sin retorno de envase vacío.
  3. **Control dual en Kardex:** Se controlarán existencias de cilindros **llenos** y **vacíos** desglosados **por marca y tamaño/presentación**, dado que la reposición/recarga con proveedores depende de la marca.
  4. **Cilindros dañados o con fuga:** El Kardex contemplará el estado **`DAÑADO / CON FUGA`**. Ante un cilindro defectuoso o con fuga se permitirá el intercambio/reemplazo sin fricción operativa, registrando trazabilidad del movimiento en Kardex **sin duplicar venta ni comisión**.
  5. **Préstamos de envase sin cobro:** Quedan diferidos como flujo habitual; de autorizarse excepcionalmente, solo podrán registrarse como movimiento especial auditable, sin bloquear el modelo de inventario del MVP.
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-002`), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-INV-01`..`04`, `RF-COM-01`).

### DEC-008 — Tres roles oficiales, bordes definitivos RBAC y medición dual de duración (Cierre de `OQ-003`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Respuesta del cliente y cierre final aprobado por el Responsable del proyecto (`OQ-003`).
- **Decisión:**
  1. **Roles oficiales del MVP (3 únicamente):** `Administrador General`, `Contabilidad` y `Motorizado`.
  2. **Prohibición global de eliminación destructiva:** Ningún rol (incluido `Administrador General`) podrá eliminar físicamente registros operativos o históricos; solo se empleará desactivación lógica/anulación auditada (`RNF-DAT-03`).
  3. **`Administrador General`:** Acceso general a funcionalidades y reportes; crea y edita registros; administra en exclusiva catálogos maestros (productos, marcas, presentaciones, precios); único autorizado para editar usuarios, desactivarlos, gestionar roles/permisos y restablecer contraseñas; único autorizado para fusionar ubicaciones duplicadas (`PROP-OQ-006`) y modificar el módulo de **Configuraciones** (comisión, reparto, tipo de cambio y umbrales de similitud).
  4. **`Contabilidad`:**
     - **Usuarios del sistema:** Puede **crear únicamente** cuentas de usuario con rol **`Motorizado`**. **NO puede crear** cuentas `Administrador General` ni `Contabilidad` (salvaguarda estricta anti-escalamiento `RNF-SEG-03`), y **NO puede editar, desactivar ni restablecer contraseñas** de ningún usuario.
     - **Clientes y ubicaciones:** Puede **crear y editar** clientes (nombres, teléfonos, direcciones, referencias y asociaciones con ubicaciones), nunca eliminarlos físicamente.
     - **Operación:** Crea pedidos, aprueba pedidos, asigna pedidos a motorizados, gestiona caja/cobros y consulta/exporta reportes autorizados. **NO modifica catálogos maestros ni Configuraciones**.
  5. **`Motorizado`:** Visualiza únicamente sus pedidos asignados; actualiza estados operativos (`En camino`, `Entregado`); consulta su historial y contabilización de entregas.
  6. **Medición dual automática de duración:** El sistema registra *timestamps* en cada transición operativa para medir dos indicadores:
     - **Tiempo total del pedido:** `Asignado → Entregado`.
     - **Tiempo en ruta:** `En camino → Entregado`.
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-003`), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-USR-01`..`04`, `RF-CFG-01`, `RF-MOT-03`).

### DEC-009 — Comisión configurable (`10 %` inicial), trazabilidad histórica y validación numérica (Cierre de `OQ-004` base)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED` (complementado integralmente por `PROP-OQ-004` aprobada en §3).
- **Origen:** Respuesta del cliente y cierre final aprobado por el Responsable del proyecto (`OQ-004`).
- **Decisión:**
  1. El porcentaje de comisión **no estará hardcodeado**; se administrará en **Configuraciones** por el `Administrador General`, con tasa inicial configurable del **`10 %`** (ej. cilindro de `C$500` → `10 %`).
  2. Cada operación conservará *snapshot* inmutable de la regla, tasa y reparto aplicados (`RNF-DAT-04`).
  3. Los cálculos por distancia y otras modalidades quedan **`OUT OF SCOPE` del MVP**.
  4. Validación numérica en frontend y backend para impedir valores negativos donde no tengan sentido comercial, sin bloquear ajustes financieros negativos expresamente documentados y auditados (`RNF-DAT-05`).
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-004`, §6.2), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-CFG-02`, `RF-LIQ-01`..`03`).

### DEC-010 — Métodos de pago MVP, exclusión de crédito/ACH, vuelto en `C$` y cierre físico de caja (Cierre de `OQ-005`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Respuesta del cliente y cierre final aprobado por el Responsable del proyecto (`OQ-005`).
- **Decisión:**
  1. **Métodos permitidos en el MVP (exclusivamente):** **Efectivo en córdobas (`NIO` / `C$`)**, **Efectivo en dólares (`USD`)** y **Tarjeta de Débito presencial** en `NIO` o `USD` (registro administrativo de POS/datáfono externo; cero almacenamiento de PAN/CVV; separado de la pasarela en línea de Segunda Fase `DEC-004`).
  2. **Exclusiones explícitas del MVP (`OUT OF SCOPE`):**
     - **Crédito comercial:** **NO permitido bajo ninguna forma en el MVP** (diferido a fases futuras solo si llegara a requerirse).
     - **Transferencias bancarias manuales / ACH:** fuera del alcance activo del MVP.
  3. **Tipo de cambio manual con *snapshot*:** Editable manualmente por el `Administrador General` en Configuraciones, almacenando el *snapshot* del tipo de cambio vigente en cada cobro en `USD` (`RNF-DAT-04`).
  4. **Vuelto multimoneda:** Cuando un cliente paga en `USD` un pedido en `C$`, el **vuelto se calcula y entrega siempre en `C$`** usando el tipo de cambio fijo manual vigente en Configuraciones.
  5. **Cierre de caja:** Debe presentar **desglose físico separado** por: (1) Efectivo `C$`, (2) Efectivo `USD` y (3) Total de vouchers de débito POS, además del **equivalente consolidado en `C$`**.
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-005`), [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) (`RF-CFG-02`, `RF-CAJ-01`..`03`).

### DEC-011 — Identidad visual inicial de PDF en MVP (`OQ-008`) y diferimiento formal de Segunda Fase (`OQ-009`..`OQ-015`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Respuesta del cliente a `OQ-008` y directriz expresa del Responsable del proyecto.
- **Decisión:**
  1. Los reportes PDF permanecen dentro del MVP utilizando inicialmente el **logotipo de Centro Gas Express** como elemento institucional requerido; el diseño visual detallado y datos fiscales/institucionales adicionales (RUC, dirección, teléfonos, firmas) se abordarán posteriormente sin bloquear el MVP ni inventar datos fiscales. *(Entrega del archivo gráfico del logotipo: insumo operativo no bloqueante para `GATE-05`).*
  2. Las preguntas `OQ-009`..`OQ-010` (impresión operativa de ubicaciones) y `OQ-011`..`OQ-015` (afiliación e integración de pagos electrónicos) se conservan como pendientes de **Segunda Fase (Post-MVP)** para no retrasar el MVP.
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-008`, §4, §5), [`docs/modules/reports/EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md).

### DEC-012 — Cierre de sub-permisos RBAC de `Contabilidad` en compras, exportaciones masivas y liquidación de comisiones (`GATE-03`)
- **Fecha:** `2026-12-15`
- **Estado:** `CONFIRMED`
- **Origen:** Aprobación explícita del Responsable del proyecto en Pasada 3B de `GATE-03`.
- **Decisión:**
  1. **Abastecimientos / Compras (`purchases`):** `Contabilidad` **SÍ puede registrar y confirmar** descargas/compras de abastecimiento de proveedores (con entrada atómica al Kardex y auditoría obligatoria), manteniendo la prohibición global de borrado físico (`*.hard_delete = NO`).
  2. **Exportaciones masivas CSV/PDF (`REPORTING.md`):**
     - `Contabilidad` tiene **DENEGADA** la exportación CSV y PDF de **`Clientes`** y **`Ubicaciones`** (exclusivas de `Administrador General` para proteger la cartera contra fuga de datos; conserva consulta operativa en pantalla).
     - `Contabilidad` tiene **PERMITIDA** la exportación CSV y PDF de **`Compras`** junto con los reportes operativos y financieros diarios autorizados (`Ventas`, `Pedidos`, `Motorizados`, `Comisiones`, `Inventario`, `Kardex`, `Caja y Pagos`).
     - `Motorizado` mantiene denegadas todas las exportaciones masivas.
  3. **Segregación en liquidación de comisiones:** `Contabilidad` puede **preparar y consultar** pre-liquidaciones (`status = DRAFT`, permiso `commissions.prepare_settlement`), pero **únicamente `Administrador General` aprueba y ejecuta la liquidación definitiva e inmutable (`commissions.settle`)** y las notas de ajuste auditadas (`commissions.adjust`).
- **Referencias:** [`docs/security/RBAC-MATRIX.md`](./security/RBAC-MATRIX.md) (§3 y §4), [`docs/architecture/API-CONTRACTS.md`](./architecture/API-CONTRACTS.md), [`docs/architecture/DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md).

### DEC-013 - Idempotencia persistente y transaccional en PostgreSQL
- **Fecha de referencia:** `2026-12-16`
- **Fecha de aprobación formal:** `2026-12-16`
- **Estado:** `CONFIRMED`
- **Aprobador:** Ramón Sosa — Responsable del proyecto (autorización expresa posterior a la auditoría técnica de `CHECKPOINT A`).
- **Historial de estado (trazabilidad):**
  1. `2026-12-16` — Autorización de ejecución de DEC-013 V2 e implementación en el commit `d080bd7` (`feat(infra): implement persistent PostgreSQL idempotency_keys (DEC-013)`).
  2. `2026-12-16` — Auditoría técnica profunda; estado documentado como `IMPLEMENTADA — APROBACIÓN FORMAL PENDIENTE`; correcciones en el commit `ffb9c16` (`fix(infra): harden DEC-013 idempotency semantics after audit`). Resultado: `APROBABLE TÉCNICAMENTE`.
  3. `2026-12-16` — Aprobación formal por Ramón Sosa (Responsable del proyecto); estado `CONFIRMED`. La publicación en `origin/main` requirió autorización independiente.
- **Evidencias de auditoría:** `pnpm typecheck`/`lint`/`build` en verde; Jest API `104/104 PASS` (incluye 22 E2E y 20 unitarias de idempotencia contra PostgreSQL real aislado `cge_api_test`); Playwright `18/18 PASS` (BD aislada `cge_sutiaba_e2e`); `pnpm db:verify` `8/8 PASS` (41 tablas; enum, 17 columnas, 3 índices, 3 FK incluida la compuesta a `user_establishments`, 5 `CHECK`); 64 enlaces internos verificados y 0 rotos; contadores de `cge_sutiaba_dev` sin cambios.
- **Riesgos residuales aceptados:**
  1. Carrera preexistente de `driverCode` autogenerado en altas concurrentes de `DRIVER` en IAM (fuera del alcance de DEC-013).
  2. `P2028` sin mapeo idempotente específico (cae al filtro global de excepciones).
  3. Purga automática de `idempotency_keys` diferida por diseño; `purgeExpired(batchLimit)` disponible para ejecución manual.
- **Justificación:**
  1. Evitar ejecuciones duplicadas en operaciones críticas ante reintentos HTTP, pérdida de respuesta o concurrencia.
  2. Garantizar persistencia de las claves entre reinicios de la API.
  3. Eliminar la dependencia de reservas temporales en memoria (proceso único).
  4. Proporcionar infraestructura reutilizable para operaciones transaccionales futuras.
  5. Evitar introducir Redis u otro servicio externo de bloqueo.
  6. Centralizar la coordinación de operaciones concurrentes en PostgreSQL.
- **Ámbito previsto:** `iam`, `orders`, `deliveries`, `inventory-purchasing`, `payments`, cierre de caja y liquidaciones de comisiones. Los módulos futuros quedan preparados para usar la infraestructura; no forman parte de esta implementación.
- **Decisión técnica:**
  1. **Tabla técnica `idempotency_keys` (41.ª tabla):** almacena reservas y resultados por ámbito `(establishment_id, actor_user_id, operation_key, idempotency_key)` con `UNIQUE` `uq_idempotency_keys_scope`, estado `IdempotencyStatus` (`IN_PROGRESS` | `COMPLETED`), `request_hash CHAR(64)` SHA-256 sobre sobre canónico versionado (`IDEMPOTENCY_HASH_VERSION`, `operationKey`, método HTTP, payload, ruta y consulta), `lock_token UUID`, `locked_until`, `expires_at`, respuesta sanitizada y metadatos de recurso.
  2. **Política de retención:** TTL de retención predeterminado de **24 horas** (`IDEMPOTENCY_TTL_HOURS`, configurable por entorno); tiempo de bloqueo predeterminado de **60 segundos** (`IDEMPOTENCY_LOCK_TTL_MS`). Son conceptos independientes.
  3. **Naturaleza técnica y efímera:** `idempotency_keys` es una tabla técnica de infraestructura comparable a `refresh_tokens`; su expiración y purga controlada por lotes no contravienen `RNF-DAT-03`, que protege las entidades de negocio contra borrado físico.
  4. **Propiedad de ejecución (`lock_token`):** cada reserva o recuperación genera un UUID nuevo; la transacción de negocio bloquea la fila con `SELECT … FOR UPDATE`, verifica `status = IN_PROGRESS` y la coincidencia del `lock_token`, y solo entonces ejecuta negocio + auditoría + actualización a `COMPLETED` en una única transacción ACID. Un propietario antiguo no puede ejecutar ni confirmar tras perder la reserva.
  5. **Recuperación:** una reserva `IN_PROGRESS` con bloqueo vencido o un registro expirado puede recuperarse atómicamente bajo bloqueo de fila; el competidor perdedor reevalúa el estado actual. Si la retención expiró (`expires_at <= now`), la fila puede reutilizarse como nueva reserva con nuevo `request_hash`, `lock_token` y TTL; dentro de la retención un payload distinto devuelve `409`.
  6. **Purga:** `purgeExpired(batchLimit)` elimina únicamente registros técnicos elegibles (COMPLETED expirados o IN_PROGRESS con bloqueo vencido), por lotes y con `FOR UPDATE SKIP LOCKED`; no se programa ejecución automática en esta fase.
  7. **Política de seguridad:** prohibido persistir en `response_body` contraseñas temporales, contraseñas/hashes, JWT, access/refresh tokens, cookies, cabeceras de autorización, credenciales o secretos. La sanitización es obligatoria por operación mediante listas blancas explícitas; en IAM `temporaryPassword` se persiste y reproduce como `null`.
  8. **Protocolo HTTP:** `Idempotency-Key` de entrada; `Idempotency-Replayed: true` en replay; `Retry-After: 1` cuando otra ejecución mantiene reserva activa; `409` por payload distinto, ejecución en progreso, conflicto transaccional PostgreSQL (`P2034` → `IDEMPOTENCY_CONCURRENCY_CONFLICT`) o pérdida de propiedad (`IDEMPOTENCY_LOCK_LOST`); `400` por clave malformada. Los `errorCode` y contratos de IAM se preservan.
- **Commits de referencia:** `d080bd7` (implementación) y `ffb9c16` (endurecimiento posterior a la auditoría).
- **Referencias:** [`docs/architecture/DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md) (§3.1, §4.2.1), [`docs/architecture/SYSTEM-ARCHITECTURE.md`](./architecture/SYSTEM-ARCHITECTURE.md) (§4.1, §4.3), [`docs/architecture/API-CONTRACTS.md`](./architecture/API-CONTRACTS.md) (§1.2), [`docs/PROJECT-STATE.md`](./PROJECT-STATE.md).

### DEC-014 — Pago previsto y cálculo de cambio para despacho de motorizados (Pre-Ola 3A)
- **Fecha efectiva:** `2026-12-16`
- **Estado:** `CONFIRMED`
- **Aprobador:** Responsable del proyecto (autorización expresa).
- **Naturaleza operativa y frontera con Ola 3B:**
  1. Registra de forma **estrictamente opcional** en el pedido (`orders`) la forma de pago prevista por el cliente y el monto/billete con el que pagará en efectivo, permitiendo calcular en servidor el cambio exacto en córdobas (`C$`) para que `Contabilidad` entregue el sencillo al `Motorizado` (o indique llevar datáfono POS) antes de salir a ruta.
  2. **No constituye cobro definitivo ni movimiento de Caja:** no crea ni altera registros en `payments`, `cash_sessions` ni `cash_movements` (que permanecen íntegramente en **Ola 3B**). Al habilitar `SCR-14A` (Caja Multimoneda), servirá únicamente como valor inicial editable al registrar el cobro real.
- **Reglas aprobadas (alineadas a `DEC-010`):**
  1. **Reutilización estricta de `PaymentMethod` (`DEC-010`):** únicamente `CASH_NIO`, `CASH_USD`, `DEBIT_POS_NIO` y `DEBIT_POS_USD` (cero crédito comercial, cero transferencias/ACH ni pasarela web).
  2. **Cuatro columnas aditivas opcionales en `orders` (`41` tablas intactas):** `expected_payment_method`, `expected_tender_amount`, `expected_exchange_rate_snapshot` y `expected_change_nio`, todas *nullable* (`NULL` permitido) para preservar 100 % compatibilidad retroactiva y no bloquear el registro cuando el cliente no indica con qué pagará.
  3. **Cálculo autoritativo en servidor con precisión exacta (`Decimal`, `ROUND_HALF_UP`, cero `float`):**
     - Sin método previsto: si se envía monto sin método → `400 EXPECTED_PAYMENT_METHOD_REQUIRED`; si ambos son nulos → las 4 columnas quedan `NULL`.
     - Tarjeta POS (`DEBIT_POS_NIO` / `DEBIT_POS_USD`): no admite monto de billete (`400 TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS`); guarda únicamente el método previsto y orienta a llevar datáfono POS.
     - Efectivo `C$` (`CASH_NIO`): monto opcional; si se envía debe ser `> 0` y `>= total_nio` (`400 EXPECTED_TENDER_INSUFFICIENT` si es menor), calculando `expected_change_nio = expected_tender_amount - total_nio`.
     - Efectivo `USD` (`CASH_USD`): monto opcional; si se envía consulta el tipo de cambio activo vigente del establecimiento (`exchange_rates` con `effective_to IS NULL`, rechazando `409 ACTIVE_EXCHANGE_RATE_REQUIRED` si no existe), congela `expected_exchange_rate_snapshot` (4 decimales), convierte en `Decimal` redondeando a 2 decimales y calcula `expected_change_nio` **siempre en `C$`** (`DEC-010`), rechazando `400 EXPECTED_TENDER_INSUFFICIENT` si el equivalente no cubre `total_nio`.
  4. **Visibilidad operativa:** captura opcional en `SCR-04` (`/orders/new`), edición en borradores `PENDING_APPROVAL` (`PATCH /orders/:id`) y consulta en `SCR-05` (`/orders`), `SCR-06` (`/orders/[id]`), `SCR-18` (`/driver`) y `SCR-19` (`/driver/deliveries/[id]`).
- **Referencias:** [`docs/architecture/DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md) (§4.5), [`docs/architecture/API-CONTRACTS.md`](./architecture/API-CONTRACTS.md) (§2.5, §2.7, Flujo 3), [`docs/ux-ui/SCREEN-INVENTORY.md`](./ux-ui/SCREEN-INVENTORY.md), [`docs/PROJECT-STATE.md`](./PROJECT-STATE.md).

---

## 3. Propuestas Técnicas y Funcionales Formalmente Aprobadas (`CONFIRMED / APPROVED`)

### PROP-001 — Selección de stack tecnológico y arquitectura de monolito modular
- **Fecha de aprobación:** `2026-12-15`
- **Estado:** `CONFIRMED / APPROVED`
- **Evidencia / Origen:** Aprobación explícita del Responsable del proyecto.
- **Decisión técnica aprobada:**
  - **Frontend:** Next.js, React y TypeScript.
  - **Backend:** NestJS y TypeScript.
  - **Base de datos:** PostgreSQL.
  - **ORM:** Prisma.
  - **Infraestructura de desarrollo y despliegue:** Docker.
  - **Enfoque arquitectónico:** Monolito modular, con frontend y backend separados.
- **Alcance y límites:** Evidencia parcial incorporada a `GATE-03`. **No autoriza iniciar implementación de código** ni cierra automáticamente los entregables restantes de `GATE-03` (diseño relacional, contratos API, matriz RBAC granular y seguridad).

### PROP-002 — Convención estándar de exportación CSV (Cierre conjunto con `OQ-007`)
- **Fecha de aprobación:** `2026-12-15`
- **Estado:** `CONFIRMED / APPROVED`
- **Evidencia / Origen:** Respuesta confirmada del cliente en `OQ-007` y aprobación explícita del Responsable del proyecto.
- **Decisión técnica aprobada:** Codificación **`UTF-8 con BOM` (`0xEF 0xBB 0xBF`)**, separador **coma (`,`)**, fecha **`DD/MM/AAAA`**, monedas **`C$` y `USD`**, escape RFC 4180 y neutralización contra CSV Injection.
- **Referencias:** [`docs/modules/reports/EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md), `RF-REP-06`, `RNF-EXP-02`.

### PROP-003 — Máquina de estados desacoplada e idempotente para pagos electrónicos futuros
- **Fecha de aprobación:** `2026-12-15`
- **Estado:** `CONFIRMED / APPROVED COMO PRINCIPIO TÉCNICO FUTURO`
- **Evidencia / Origen:** Aprobación explícita del Responsable del proyecto.
- **Decisión técnica aprobada:** La futura integración de pagos electrónicos en línea utilizará obligatoriamente una máquina de estados desacoplada, idempotente, con transiciones controladas, trazabilidad completa de eventos y prohibición estricta de confirmar pagos por redirección del navegador.
- **Alcance y límites:** **No incorpora pagos electrónicos al MVP ni autoriza su implementación actual.** La investigación bancaria y `GATE-07` continúan `PENDING`.
- **Referencias:** [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md), `RNF-PCI-03`.

### PROP-OQ-004 — Reglas de comisión, reparto multi-motorizado y liquidación (Cierre de `OQ-004` y `P-01`..`P-07`)
- **Fecha de aprobación:** `2026-12-15`
- **Estado:** `CONFIRMED / APPROVED`
- **Evidencia / Origen:** Aprobación explícita del Responsable del proyecto sobre la especificación de [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (§6.2).
- **Decisión aprobada:**
  1. **Base comisionable (`P-01`):** Aplica únicamente a **productos marcados como comisionables** (bandera configurable en catálogo/Configuraciones por el `Administrador General`; inicialmente marcada para **cilindros de gas**).
  2. **Tasa versionada:** Tasa inicial configurable del **`10 %`** (nunca hardcodeada), con vigencia (`effective_from`/`effective_to`), alcance por establecimiento y *snapshot* inmutable al devengo.
  3. **Dos motorizados en una entrega (`P-02`, `P-03`):** El `10 %` opera como **bolsa única** a repartir entre participantes mediante modelo agnóstico (`motorizado_id + rol [principal/apoyo/suplente] + peso`), con **`50/50` como reparto inicial editable** en Configuraciones (soportando pesos ponderados como `70/30` u otras políticas sin cambios de esquema).
  4. **Entregas fallidas, canceladas o devueltas (`P-04`):** **`0` comisión**. Devengo exclusivamente al confirmar entrega dentro de transacción ACID (`DEVENGADA → PENDIENTE → LIQUIDADA`, más `AJUSTADA`/`ANULADA` sin borrado físico).
  5. **Reemplazo por cilindro dañado y reasignaciones (`P-05`, `P-07`):** El reemplazo por cilindro dañado/con fuga no genera doble comisión ni descuentos automáticos no documentados; si un pedido se reasigna antes de entregarse, la comisión corresponde a los participantes efectivos de la entrega confirmada.
  6. **Redondeo y liquidación (`P-06`):** Redondeo en `NIO` a 2 decimales (*mitad hacia arriba*), ajustando la última línea del reparto para que la suma de participantes coincida exactamente con la bolsa (cero diferencias por centavos). Liquidación inmutable; correcciones posteriores solo mediante nota de ajuste auditada.
  7. **Exclusión MVP:** Cálculo por distancia permanece `OUT OF SCOPE` del MVP.
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-004`, §6.2), `RF-LIQ-01`..`03`, `RNF-DAT-02`..`05`.

### PROP-OQ-006 — Coincidencia de ubicaciones, domicilios compartidos y diccionario cardinal (Cierre de `OQ-006`)
- **Fecha de aprobación:** `2026-12-15`
- **Estado:** `CONFIRMED / APPROVED`
- **Evidencia / Origen:** Aprobación explícita del Responsable del proyecto sobre la especificación de [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (§6.1).
- **Decisión aprobada:**
  1. **Confirmación manual obligatoria:** El sistema sugiere candidatos por puntaje y **nunca fusiona automáticamente**.
  2. **Estructura separada:** Catálogo normalizado de barrios/sectores + dirección principal + referencias adicionales en campos independientes (conservando siempre el texto original).
  3. **Umbrales configurables:** Administrados desde Configuraciones por el `Administrador General`.
  4. **Coordenadas GPS opcionales.**
  5. **Teléfono compartido permitido con advertencia** y relación **N:M** entre clientes y ubicaciones con rol/alias operativo.
  6. **Fusión de ubicaciones exclusiva del `Administrador General`**, con trazabilidad y auditoría (sin borrado destructivo).
  7. **Diccionario local de equivalencias cardinales de Nicaragua** (*abajo ↔ oeste*, *arriba ↔ este*) aplicado **exclusivamente para mejorar el puntaje de sugerencias en búsqueda**, sin sobrescribir el texto original ni auto-fusionar.
  8. **Aislamiento estricto por establecimiento** (`DEC-006`).
- **Referencias:** [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (`OQ-006`, §6.1), `RF-LOC-01`..`03`, `RNF-DAT-01`, `RNF-DAT-03`.

---

## 4. Propuestas en Validación Pendientes de Aprobación (`PROPOSED`)

> Al `2026-12-15`, **no existen propuestas funcionales ni técnicas pendientes de aprobación para el MVP (`GATE-02`)**: `PROP-001`, `PROP-002`, `PROP-003`, `PROP-OQ-004` y `PROP-OQ-006` han sido formalmente aprobadas y trasladadas a la **Sección 3**.
