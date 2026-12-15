# CGE — Módulo de Reportes y Exportaciones (MVP)

- **Estado del documento:** `APROBADO (Línea base GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/modules/reports/REPORTING.md`
- **Clasificación de alcance:** `MVP` (`CONFIRMED`) — *Pendiente de implementación; este documento define requisitos funcionales y criterios de aceptación.*

---

## 1. Propósito y frontera documental

Este documento define el catálogo funcional, los filtros aplicables, las reglas de control de acceso (**RBAC**) y los criterios de aceptación del módulo transversal de **Reportes y Exportaciones** dentro del alcance del **MVP**.

- **Frontera con formatos de archivo:** La convención aprobada de archivos CSV (`UTF-8 con BOM`, coma `,`, `DD/MM/AAAA`, `C$` y `USD` — `PROP-002`) y la estructura visual de documentos `PDF` (`OQ-008` / `DEC-011`) se especifican exclusivamente en [`EXPORT-FORMATS.md`](./EXPORT-FORMATS.md).
- **Frontera con impresión operativa de ubicaciones (Segunda Fase):**
  - **En este módulo (MVP):** El reporte de Ubicaciones consiste en un **listado tabular estadístico de ubicaciones y demanda exportable a CSV/PDF**.
  - **En Segunda Fase (`OUT OF SCOPE` en MVP):** La ficha individual imprimible de dirección + referencias para uso de recepción/despacho y la selección manual de direcciones para impresión en papel se documentan en [`docs/modules/locations/ADDRESS-PRINTING.md`](../locations/ADDRESS-PRINTING.md).

---

## 2. Capacidades generales del módulo en el MVP (`CONFIRMED`)

1. **`CONFIRMED`** — Todo reporte del catálogo MVP podrá consultarse en pantalla y exportarse tanto en formato **CSV** como en formato **PDF** (`RF-REP-01`, `RF-REP-06`, `RF-REP-07`).
2. **`CONFIRMED`** — Todos los reportes aplicarán filtrado obligatorio o parametrizable por **rango de fechas**, **establecimiento** y **dimensiones operativas pertinentes** (`RF-REP-03`).
3. **`CONFIRMED`** — Toda consulta y toda exportación respetarán de manera obligatoria los permisos **RBAC** de los roles oficiales del MVP (`Administrador General`, `Contabilidad`, `Motorizado` — `DEC-008`) y el aislamiento integral por establecimiento (`DEC-006`, `RF-REP-04`, `RNF-SEG-01`).
4. **`CONFIRMED`** — Las cifras y filas exportadas en CSV o PDF coincidirán exactamente con el conjunto de datos resultante de los filtros aplicados al momento de la exportación (`RF-REP-05`, `RNF-EXP-01`).

---

## 3. Catálogo de reportes incluidos en el MVP

Los 10 dominios de reporte requeridos están **`CONFIRMED`** en el alcance del MVP (`RF-REP-02`). Las dimensiones específicas marcadas como `PROPOSED` se cerrarán junto con los sub-puntos pendientes de `GATE-02`.

| # | Reporte | Estado alcance | Objetivo administrativo / operativo (`CONFIRMED`) | Filtros aplicables (`CONFIRMED`: fecha/sede; `PROPOSED`: dimensiones específicas) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Ventas** | `CONFIRMED` | Analizar ingresos por ventas concretadas, volumen comercializado y desempeño por período y establecimiento. | Fecha inicio/fin, establecimiento; `PROPOSED`: producto, marca, presentación, método/divisa de pago (`C$`/`USD`), usuario. |
| 2 | **Pedidos** | `CONFIRMED` | Auditar flujo de pedidos recibidos, aprobados, en camino, entregados o cancelados, incluyendo **medición dual de duración** (`Asignado → Entregado` y `En camino → Entregado`, `DEC-008`). | Fecha inicio/fin, establecimiento; `PROPOSED`: estado del pedido, motorizado asignado, cliente. |
| 3 | **Clientes** | `CONFIRMED` | Consultar cartera independiente de clientes del establecimiento (`DEC-006`), frecuencia y volumen de compra. | Fecha de registro o actividad, establecimiento (`DEC-006`); `PROPOSED`: estado activo/inactivo, búsqueda. |
| 4 | **Ubicaciones** | `CONFIRMED` | Obtener **listado tabular estadístico de ubicaciones del establecimiento y su demanda asociada**, exportable a CSV/PDF. | Fecha de actividad/registro, establecimiento (`DEC-006`); `PROPOSED`: sector/barrio, recurrencia de pedidos, estado. |
| 5 | **Motorizados** | `CONFIRMED` | Evaluar productividad operativa de repartidores: entregas asignadas, completadas, **tiempo total (`Asignado → Entregado`), tiempo en ruta (`En camino → Entregado`)** e incidencias. | Fecha inicio/fin, establecimiento; `PROPOSED`: motorizado específico, estado de entrega. |
| 6 | **Comisiones** | `CONFIRMED` | Consultar comisiones devengadas (con *snapshot* de tasa, base y reparto `PROP-OQ-004`), pendientes, liquidadas y ajustes auditados. | Fecha inicio/fin, establecimiento; `PROPOSED`: motorizado, estado de liquidación (`DEVENGADA`..`LIQUIDADA`). |
| 7 | **Inventario** | `CONFIRMED` | Consultar existencias independientes por establecimiento, desglosando cilindros **llenos, vacíos y `DAÑADO / CON FUGA` por marca y tamaño** (`DEC-007`). | Establecimiento (obligatorio); `PROPOSED`: producto, marca, presentación, estado de cilindro. |
| 8 | **Kardex** | `CONFIRMED` | Auditar el historial cronológico e inmutable de entradas, salidas, intercambios, ventas completas, reemplazos por daño/fuga y ajustes por establecimiento (`DEC-007`, `RNF-DAT-03`). | Fecha inicio/fin, establecimiento; `PROPOSED`: marca/presentación, estado, tipo de movimiento. |
| 9 | **Compras** | `CONFIRMED` | Controlar abastecimiento de cilindros llenos por proveedor/marca (ej. TropiGas, Z, PetroGas, ESO) y período (`DEC-007`). | Fecha inicio/fin, establecimiento; `PROPOSED`: proveedor, marca/presentación, estado. |
| 10 | **Caja y Pagos** | `CONFIRMED` | Auditar movimientos y **cierre físico separado** (Efectivo `C$`, Efectivo `USD`, vouchers débito POS `C$`/`USD`) más **equivalente consolidado en `C$`** con *snapshot* de tipo de cambio (`DEC-010`). Sin crédito comercial ni ACH en MVP. | Fecha inicio/fin, establecimiento; `PROPOSED`: sesión/turno de caja, método de pago y divisa, usuario responsable. *(En Segunda Fase integrará pagos de [`ONLINE-PAYMENTS.md`](../finance/ONLINE-PAYMENTS.md) si se habilitan).* |

---

## 4. Reglas obligatorias de seguridad RBAC y aislamiento multi-establecimiento

- **`CONFIRMED`** — **Validación en backend:** Ningún endpoint de consulta o descarga (`CSV`/`PDF`) confiará en filtros enviados por el cliente sin contrastarlos contra la sesión autenticada y la matriz RBAC (`RNF-SEG-01`).
- **`CONFIRMED`** — **Alcance por rol oficial (`DEC-008`, matriz fina en `OQ-003`):**
  - `Administrador General`: acceso completo a consulta y exportación de los reportes del establecimiento autorizado.
  - `Motorizado`: acceso acotado exclusivamente a su propio historial y contabilización operativa de pedidos realizados; sin acceso a reportes administrativos globales (`HTTP 403`).
  - `Contabilidad`: consulta y exportación de reportes operativos y administrativos autorizados (`DEC-008`), respetando aislamiento por establecimiento y sin facultades sobre catálogos maestros ni Configuraciones *(detalle fino por endpoint en la matriz RBAC de `GATE-03`)*.
- **`CONFIRMED`** — **Aislamiento total por establecimiento (`DEC-006`):** Dado que catálogos, clientes, ubicaciones, operaciones e inventarios no se comparten entre establecimientos, ningún reporte mezclará ni expondrá registros de un establecimiento no autorizado al usuario (`RNF-ARQ-01`, `RNF-SEG-02`).
- **`PROPOSED`** — **Bitácora de exportaciones (`RNF-AUD-01`):** Registrar cada descarga CSV o PDF con `user_id`, `role`, `establishment_id`, `report_type`, `format`, `filters_snapshot` y `created_at`.

---

## 5. Criterios de aceptación del módulo (MVP)

| ID | Criterio de aceptación verificable |
| :--- | :--- |
| **`CA-REP-01`** | Los 10 dominios de reporte listados en la Sección 3 están disponibles para consulta y permiten exportación tanto a **CSV** como a **PDF**. |
| **`CA-REP-02`** | Al aplicar filtros de rango de fechas, establecimiento y dimensiones válidas, los registros y totales del archivo CSV y del documento PDF coinciden exactamente con los resultados de la consulta filtrada, conservando los *snapshots* históricos de precios, tasas de comisión y tipos de cambio (`RNF-DAT-04`). |
| **`CA-REP-03`** | Cualquier intento de consultar o exportar un reporte por parte de un usuario no autenticado (`401`) o cuyo rol RBAC no posea permiso sobre dicho reporte (`403`) es bloqueado en el servidor sin generar archivo. |
| **`CA-REP-04`** | Un usuario con acceso restringido a un establecimiento no puede visualizar ni exportar clientes, catálogos ni operaciones pertenecientes a otro establecimiento (`DEC-006`). |
| **`CA-REP-05`** | El reporte de Ubicaciones en el MVP genera exclusivamente el listado tabular estadístico en CSV/PDF, sin mezclarse ni requerir funcionalidades de ficha operativa individual de Segunda Fase. |
| **`CA-REP-06`** | Los archivos CSV cumplen la convención aprobada en `PROP-002`/`OQ-007` (`UTF-8 con BOM`, separador `,`, fecha `DD/MM/AAAA`, monedas `C$` y `USD`), abriendo tildes y `ñ` correctamente en Excel sobre Windows, y los PDF incorporan el logotipo institucional inicial conforme a `DEC-011`. |
| **`CA-REP-07`** | Cuando un filtro válido no arroja registros, el sistema informa claramente el resultado vacío sin producir errores `500` ni archivos corruptos. |
