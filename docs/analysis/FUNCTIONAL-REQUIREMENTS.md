# CGE — Catálogo Canónico de Requisitos Funcionales

- **Estado del documento:** `APROBADO (Línea base GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/analysis/FUNCTIONAL-REQUIREMENTS.md`

---

## 1. Propósito y alcance documental

Este archivo constituye la **única fuente de verdad de los requisitos funcionales** de Centro Gas Express. [`docs/REQUIREMENTS.md`](../REQUIREMENTS.md) funciona únicamente como índice de navegación hacia este documento.

Para evitar duplicidad, los dominios con especificación ampliada mantienen aquí sus requisitos trazables de alto nivel (`RF-REP-*`, `RF-IMP-*`, `RF-PAG-*`) y delegan sus reglas operativas detalladas y criterios de aceptación a sus respectivos documentos modulares en `docs/modules/` y `docs/integrations/`.

---

## 2. Requisitos Funcionales del MVP (Fase 1 — Centro Gas Express Sutiaba)

### 2.1. Organización y Multi-Establecimiento (`RF-ORG`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-ORG-01`** | `MVP` | `CONFIRMED` | El sistema deberá soportar una estructura de organización y establecimientos, habilitando en la primera implementación la operación de **Centro Gas Express Sutiaba**. | [`PROJECT-OVERVIEW.md`](../PROJECT-OVERVIEW.md) |
| **`RF-ORG-02`** | `MVP` | `CONFIRMED` | El modelo operativo deberá permitir incorporar nuevos establecimientos posteriormente, garantizando que cada establecimiento mantenga **operaciones e inventarios independientes**. | `DEC-001` |
| **`RF-ORG-03`** | `MVP` | `CONFIRMED` | Los catálogos de **clientes, ubicaciones, productos, marcas, presentaciones y precios NO se compartirán entre establecimientos**; cada establecimiento gestionará sus propios registros y cartera de clientes de forma independiente. | `DEC-006` (`OQ-001`) |

### 2.2. Usuarios, Roles y Permisos — RBAC (`RF-USR`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-USR-01`** | `MVP` | `CONFIRMED` | El sistema implementará control de acceso basado en roles (**RBAC**) con exactamente **tres roles oficiales en el MVP**: `Administrador General`, `Contabilidad` y `Motorizado`. | `DEC-008` (`OQ-003`) |
| **`RF-USR-02`** | `MVP` | `CONFIRMED` | El control RBAC restringirá acciones operativas, acceso al establecimiento autorizado y consulta o exportación de reportes según el rol del usuario autenticado. | [`REPORTING.md`](../modules/reports/REPORTING.md), `RNF-SEG-01` |
| **`RF-USR-03`** | `MVP` | `CONFIRMED` | **Administración de cuentas y salvaguarda anti-escalamiento:** El `Administrador General` será el único autorizado para editar cuentas de usuario, desactivarlas, administrar roles/permisos y restablecer contraseñas. El rol `Contabilidad` podrá **crear únicamente usuarios con rol `Motorizado`**, teniendo prohibido crear cuentas `Administrador General` o `Contabilidad`, así como editar, desactivar o restablecer contraseñas de cualquier usuario. | `DEC-008`, `RNF-SEG-03` |
| **`RF-USR-04`** | `MVP` | `CONFIRMED` | **Segregación de funciones operativas:** (a) `Administrador General`: acceso general, creación/edición de registros y administración exclusiva de catálogos maestros, fusión de ubicaciones y Configuraciones; (b) `Contabilidad`: creación y edición de clientes y ubicaciones (sin borrado físico), creación/aprobación/asignación de pedidos, operación de caja y consulta/exportación de reportes autorizados, sin modificar catálogos maestros ni Configuraciones; (c) `Motorizado`: visualización exclusiva de sus pedidos asignados, actualización de estados operativos e historial propio. | `DEC-008`, `PROP-OQ-006` |

### 2.3. Configuraciones y Parámetros Administrativos (`RF-CFG`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-CFG-01`** | `MVP` | `CONFIRMED` | El sistema proveerá un módulo de **Configuraciones** por establecimiento accesible y modificable **exclusivamente por el rol `Administrador General`**, evitando valores de negocio hardcodeados en código. | `DEC-008`, `DEC-009`, `DEC-010` |
| **`RF-CFG-02`** | `MVP` | `CONFIRMED` | Desde Configuraciones, el `Administrador General` administrará: (1) **porcentaje de comisión** (inicial **`10 %`**, versionado con vigencia), (2) **política de reparto multi-motorizado** (inicial **`50/50`** sobre bolsa única), (3) **tipo de cambio fijo manual `USD`/`NIO`** y (4) **umbrales de similitud de ubicaciones**, con auditoría e inmutabilidad histórica. | `DEC-009`, `DEC-010`, `PROP-OQ-004`, `PROP-OQ-006`, `RNF-DAT-04`, `RNF-DAT-05` |

### 2.4. Clientes y Domicilios de Entrega (`RF-CLI`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-CLI-01`** | `MVP` | `CONFIRMED` | El sistema permitirá **crear y editar** clientes (nombres, teléfonos, direcciones, referencias y asociaciones con ubicaciones) dentro de la cartera independiente del establecimiento (`Administrador General` y `Contabilidad`), prohibiendo eliminación física destructiva. | `DEC-006`, `DEC-008`, `RNF-DAT-03` |
| **`RF-CLI-02`** | `MVP` | `CONFIRMED` | El sistema soportará relación **N:M** entre clientes y domicilios de entrega con rol y alias operativo, permitiendo teléfono compartido con advertencia explícita. | `OQ-006`, `PROP-OQ-006` |

### 2.5. Identificación de Ubicaciones y Coincidencias (`RF-LOC`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-LOC-01`** | `MVP` | `CONFIRMED` | El sistema gestionará ubicaciones por establecimiento con **catálogo normalizado de barrios/sectores**, **dirección principal** y **referencias adicionales en campos separados** (conservando siempre el texto original) y coordenadas GPS opcionales. | `DEC-006`, `PROP-OQ-006`, `RNF-DAT-01`, [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RF-LOC-02`** | `MVP` | `CONFIRMED` | El sistema sugerirá coincidencias por puntaje con **confirmación manual obligatoria (nunca auto-fusión)**, umbrales configurables y **diccionario cardinal local de Nicaragua (*abajo ↔ oeste*, *arriba ↔ este*)** aplicado exclusivamente al puntaje de búsqueda sin alterar el texto original. | `OQ-006`, `PROP-OQ-006`, `CA-LOC-01..08` |
| **`RF-LOC-03`** | `MVP` | `CONFIRMED` | La **fusión de ubicaciones duplicadas** será facultad exclusiva del **`Administrador General`**, conservando vínculo de trazabilidad y auditoría sin borrado destructivo. *(Los campos opcionales de contacto de recepción para impresión operativa se detallan en Fase 2 `OQ-010`).* | `DEC-008`, `PROP-OQ-006`, `RNF-DAT-03` |

### 2.6. Catálogos de Productos, Marcas, Presentaciones y Precios (`RF-CAT`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-CAT-01`** | `MVP` | `CONFIRMED` | El sistema administrará catálogos de **productos, marcas** (ej. TropiGas, Z, PetroGas, ESO) y **presentaciones** independientes por establecimiento, incluyendo una **bandera configurable de producto comisionable** (inicialmente activa para cilindros de gas), cuya creación y edición corresponderá **exclusivamente al `Administrador General`**. | `DEC-006`, `DEC-007`, `DEC-008`, `PROP-OQ-004` (`P-01`) |
| **`RF-CAT-02`** | `MVP` | `CONFIRMED` | El sistema gestionará los **precios** vigentes por producto/marca/presentación (exclusivo `Administrador General`), rechazando importes negativos y conservando *snapshot* del precio aplicado en cada venta. | `DEC-008`, `DEC-009`, `RNF-DAT-04`, `RNF-DAT-05` |

### 2.7. Pedidos y Ventas (`RF-PED`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-PED-01`** | `MVP` | `CONFIRMED` | El sistema permitirá crear pedidos (`Administrador General` y `Contabilidad`), aprobarlos y asignarlos a motorizados, vinculando explícitamente cliente, ubicación de entrega, establecimiento, modalidad (`Intercambio` o `Venta completa`), productos/presentaciones y precios vigentes. | `DEC-007`, `DEC-008`, `PROP-OQ-006` |
| **`RF-PED-02`** | `MVP` | `CONFIRMED` | El sistema gestionará el ciclo de vida del pedido hasta concretar la venta, sincronizando atómicamente sus efectos con distribución, inventario/Kardex, devengo de comisiones y caja del establecimiento. | `DEC-007`, `DEC-009`, `DEC-010`, `RNF-DAT-02` |

### 2.8. Inventario y Kardex (`RF-INV`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-INV-01`** | `MVP` | `CONFIRMED` | El sistema controlará las existencias de inventario **de forma independiente por establecimiento**. | `DEC-001`, `DEC-006` |
| **`RF-INV-02`** | `MVP` | `CONFIRMED` | Todo movimiento de inventario (compras, intercambios, ventas completas, reemplazos por daño/fuga y ajustes autorizados) quedará registrado de forma trazable e inmutable en el **Kardex** del establecimiento. | `DEC-007`, `RNF-DAT-03` |
| **`RF-INV-03`** | `MVP` | `CONFIRMED` | **Operación dual de cilindros:** El sistema soportará los dos flujos comerciales del MVP —**(1) Intercambio** (entrega de lleno y recepción de vacío) y **(2) Venta completa** (sin retorno de vacío)— controlando en Kardex tanto cilindros **llenos** como **vacíos** desglosados **por marca y tamaño/presentación**. | `DEC-007` (`OQ-002`) |
| **`RF-INV-04`** | `MVP` | `CONFIRMED` | **Cilindros dañados o con fuga:** El Kardex contemplará el estado **`DAÑADO / CON FUGA`**, permitiendo el intercambio/reemplazo operativo trazable **sin duplicar venta ni comisión**. Los préstamos de envase sin cobro quedan diferidos como flujo habitual (registrables solo como movimiento especial auditable si se autorizan). | `DEC-007`, `PROP-OQ-004` (`P-05`) |

### 2.9. Compras y Abastecimiento (`RF-COM`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-COM-01`** | `MVP` | `CONFIRMED` | El sistema permitirá registrar operaciones de compras y abastecimiento de cilindros llenos recibidos del proveedor correspondiente a la marca (ej. TropiGas, Z, PetroGas, ESO u otros) para el establecimiento activo. | `DEC-007` (`OQ-002`) |
| **`RF-COM-02`** | `MVP` | `CONFIRMED` | La confirmación de una recepción/compra impactará el inventario y generará los asientos correspondientes en el Kardex del establecimiento receptor. | `RF-INV-02`, `RNF-DAT-02` |

### 2.10. Motorizados y Distribución (`RF-MOT`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-MOT-01`** | `MVP` | `CONFIRMED` | El sistema administrará el padrón de motorizados vinculados a la operación de distribución del establecimiento. | `DEC-006`, `DEC-008` |
| **`RF-MOT-02`** | `MVP` | `CONFIRMED` | El sistema permitirá asignar pedidos a uno o dos motorizados (`Administrador General` / `Contabilidad`, soportando reasignación previa a entrega) y permitirá que cada `Motorizado` visualice exclusivamente sus pedidos asignados y actualice sus estados (`En camino`, `Entregado`). | `DEC-008`, `PROP-OQ-004` (`P-02`, `P-07`) |
| **`RF-MOT-03`** | `MVP` | `CONFIRMED` | **Medición dual automática de duración:** El sistema registrará *timestamps* en cada transición operativa para medir **(1) Tiempo total del pedido (`Asignado → Entregado`)** y **(2) Tiempo en ruta (`En camino → Entregado`)**, y permitirá al `Motorizado` consultar su historial y contabilización de entregas realizadas. | `DEC-008` (`OQ-003`) |

### 2.11. Comisiones y Liquidaciones (`RF-LIQ`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-LIQ-01`** | `MVP` | `CONFIRMED` | Las comisiones se calcularán **exclusivamente sobre productos marcados como comisionables** (inicialmente cilindros de gas), aplicando la tasa versionada vigente en Configuraciones (**inicial `10 %`**, nunca hardcodeada) y guardando *snapshot* inmutable al confirmarse la entrega en transacción ACID. | `DEC-009`, `PROP-OQ-004` (`P-01`), `RNF-DAT-02`, `RNF-DAT-04` |
| **`RF-LIQ-02`** | `MVP` | `CONFIRMED` | En entregas con dos motorizados, la tasa opera como **bolsa única** bajo modelo agnóstico de participantes con **`50/50` inicial editable** en Configuraciones. Entregas fallidas/canceladas/devueltas = **`0` comisión**; reemplazo por daño/fuga no duplica comisión; reasignación asigna a participantes efectivos de entrega confirmada. Redondeo en `NIO` a 2 decimales (*mitad hacia arriba*) ajustando última línea para cuadre exacto. Liquidaciones inmutables (`DEVENGADA → PENDIENTE → LIQUIDADA`; correcciones solo vía nota de ajuste auditada). | `DEC-008`, `PROP-OQ-004` (`P-02..P-07`), `CA-LIQ-01..06` |
| **`RF-LIQ-03`** | `MVP` | `OUT OF SCOPE` | Los cálculos de comisión por distancia recorrida y otras modalidades distintas al porcentaje configurable sobre venta quedan excluidos del MVP y podrán estudiarse en versiones posteriores. | `DEC-009` |

### 2.12. Caja y Control Administrativo (`RF-CAJ`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-CAJ-01`** | `MVP` | `CONFIRMED` | La operación de caja aceptará **exclusivamente**: **Efectivo en córdobas (`NIO` / `C$`)**, **Efectivo en dólares (`USD`)** y **Tarjeta de Débito presencial en `NIO` o `USD`** (registro administrativo de POS/datáfono externo, cero PAN/CVV). **Crédito comercial** y **transferencias manuales/ACH** quedan **`OUT OF SCOPE` del MVP**. | `DEC-010` (`OQ-005`), `RNF-PCI-01` |
| **`RF-CAJ-02`** | `MVP` | `CONFIRMED` | **Tipo de cambio y vuelto multimoneda:** Toda operación en `USD` empleará el tipo de cambio fijo manual vigente en Configuraciones guardando *snapshot* por cobro. Cuando un cliente paga en `USD` un pedido en `C$`, el **vuelto se calcula y entrega siempre en `C$`**. | `DEC-010`, `RF-CFG-02`, `RNF-DAT-04` |
| **`RF-CAJ-03`** | `MVP` | `CONFIRMED` | **Cierre físico de caja:** El arqueo/cierre de caja deberá presentar **desglose físico separado** por: (1) Efectivo `C$`, (2) Efectivo `USD` y (3) Total de vouchers de débito POS, además del **equivalente consolidado en `C$`**. | `DEC-010` (`OQ-005`) |

### 2.13. Dashboard y Reportes / Exportaciones (`RF-DSH`, `RF-REP`)

| ID | Fase | Estado | Requisito funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-DSH-01`** | `MVP` | `CONFIRMED` | El sistema proveerá un Dashboard operativo y administrativo con indicadores clave filtrados según establecimiento y permisos RBAC del usuario. | `DEC-008` |
| **`RF-REP-01`** | `MVP` | `CONFIRMED` | El sistema permitirá consultar y exportar reportes en formatos **CSV** y **PDF**. | [`REPORTING.md`](../modules/reports/REPORTING.md), [`EXPORT-FORMATS.md`](../modules/reports/EXPORT-FORMATS.md) |
| **`RF-REP-02`** | `MVP` | `CONFIRMED` | El catálogo obligatorio de reportes del MVP cubrirá: **ventas, pedidos, clientes, ubicaciones (listado tabular estadístico), motorizados, comisiones, inventario, Kardex, compras, caja y pagos**. | [`REPORTING.md`](../modules/reports/REPORTING.md), [`SCOPE.md`](../SCOPE.md) (Sección 4) |
| **`RF-REP-03`** | `MVP` | `CONFIRMED` | Todos los reportes soportarán filtros por **rango de fechas, establecimiento** y dimensiones operativas aplicables a cada dominio. | [`REPORTING.md`](../modules/reports/REPORTING.md) |
| **`RF-REP-04`** | `MVP` | `CONFIRMED` | Tanto la visualización en pantalla como la descarga en CSV o PDF harán cumplir **obligatoriamente las reglas RBAC** y el aislamiento por establecimiento autorizado. | `RF-USR-02`, `RNF-SEG-01` |
| **`RF-REP-05`** | `MVP` | `CONFIRMED` | Los archivos exportados en CSV y PDF mantendrán formatos de salida consistentes, íntegros y legibles. | [`EXPORT-FORMATS.md`](../modules/reports/EXPORT-FORMATS.md) |
| **`RF-REP-06`** | `MVP` | `CONFIRMED` | Las exportaciones CSV utilizarán obligatoriamente codificación **UTF-8 con BOM (`0xEF 0xBB 0xBF`)**, separador **coma (`,`)**, formato de fecha **`DD/MM/AAAA`** y símbolos/códigos de moneda **`C$` y `USD`**. | `PROP-002`, `OQ-007` |
| **`RF-REP-07`** | `MVP` | `CONFIRMED` | Los reportes PDF del MVP incorporarán inicialmente el **logotipo de Centro Gas Express** junto con los metadatos de consulta; la ausencia de RUC, dirección, teléfonos o bloques de firma queda diferida sin bloquear el MVP y sin inventar datos fiscales. | `DEC-011` (`OQ-008`) |

---

## 3. Requisitos Funcionales Futuros (Segunda Fase / Post-MVP — `OUT OF SCOPE` para el MVP)

### 3.1. Impresión Operativa de Ubicaciones (`RF-IMP`)

> **Frontera con el MVP y priorización:** Mientras `RF-REP-02` entrega en el MVP un **listado tabular estadístico de ubicaciones y demanda exportable a CSV/PDF**, los requisitos `RF-IMP-*` pertenecen a la **Segunda Fase** (`DEC-003`, `DEC-011`) y cubren la **ficha individual imprimible de dirección + referencias para recepción/despacho y la selección manual de direcciones para impresión en papel**. Ver [`docs/modules/locations/ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md).

| ID | Fase | Estado | Requisito funcional | Referencias / Pendientes |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-IMP-01`** | `FUTURO` | `CONFIRMED` | Permitir la impresión individual de una ubicación desde su vista o ficha operativa. (`OUT OF SCOPE` en MVP). | [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RF-IMP-02`** | `FUTURO` | `CONFIRMED` | Generar una ficha imprimible que conserve una separación visual y estructural clara entre **dirección principal** y **referencias adicionales**. (`OUT OF SCOPE` en MVP). | `RF-LOC-01`, [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RF-IMP-03`** | `FUTURO` | `CONFIRMED` | Incluir en la ficha imprimible la información del responsable de la ubicación cuando corresponda. (`OUT OF SCOPE` en MVP). | Condición diferida a Fase 2 en `OQ-010`. |
| **`RF-IMP-04`** | `FUTURO` | `CONFIRMED` | Permitir la impresión operativa de listados filtrados de ubicaciones. (`OUT OF SCOPE` en MVP). | [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RF-IMP-05`** | `FUTURO` | `CONFIRMED` | Permitir la selección manual de un subconjunto de ubicaciones y su exportación a PDF listo para impresión. (`OUT OF SCOPE` en MVP). | [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RF-IMP-06`** | `FUTURO` | `PENDING` | Determinar en Segunda Fase si se requerirá soporte para etiquetas térmicas o impresoras especializadas; **no debe asumirse** ningún hardware especializado sin confirmación del cliente. | `OQ-009` (Fase 2), `GATE-06` |

### 3.2. Pagos Electrónicos en Línea (`RF-PAG`)

> **Condición de habilitación y frontera con el MVP:** En el MVP únicamente se registran en Caja cobros presenciales en efectivo (`C$`/`USD`) y tarjeta de débito vía datáfono externo (`RF-CAJ-01`, `RF-CAJ-02`). Todos los requisitos `RF-PAG-*` corresponden a la **Segunda Fase** (`OUT OF SCOPE` en MVP, `DEC-004`, `DEC-011`) y permanecen bloqueados hasta completar la investigación y selección verificada de proveedor en [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](../integrations/PAYMENT-GATEWAY-RESEARCH.md) (`GATE-07`). El flujo interno detallado reside en [`docs/modules/finance/ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md).

| ID | Fase | Estado | Requisito funcional | Referencias / Pendientes |
| :--- | :--- | :--- | :--- | :--- |
| **`RF-PAG-01`** | `FUTURO` | `CONFIRMED` | Habilitar en Segunda Fase la aceptación de pagos electrónicos en línea mediante **tarjetas de débito** a través de un proveedor autorizado en Nicaragua. (`OUT OF SCOPE` en MVP). | `GATE-07`, [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RF-PAG-02`** | `FUTURO` | `PENDING` | Evaluar comercial y operativamente en Segunda Fase la habilitación de **tarjetas de crédito** como alternativa de pago electrónico. | `OQ-012` (Fase 2), [`PAYMENT-GATEWAY-RESEARCH.md`](../integrations/PAYMENT-GATEWAY-RESEARCH.md) |
| **`RF-PAG-03`** | `FUTURO` | `CONFIRMED` | Registrar unívocamente las **referencias de transacción** emitidas por la pasarela/banco y vincularlas al pedido, venta y movimiento financiero interno bajo máquina de estados desacoplada e idempotente. (`OUT OF SCOPE` en MVP). | `PROP-003` aprobada, [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RF-PAG-04`** | `FUTURO` | `CONFIRMED` | Un pago electrónico en línea **solo podrá marcarse como confirmado** después de recibir y verificar autenticadamente la respuesta oficial del proveedor, nunca por simple redirección del navegador. (`OUT OF SCOPE` en MVP). | `DEC-004`, `PROP-003`, `RNF-PCI-02` |
| **`RF-PAG-05`** | `FUTURO` | `CONFIRMED` | Soportar procesos y vistas de **conciliación bancaria** entre las transacciones electrónicas confirmadas en CGE y las liquidaciones del banco adquirente/proveedor. (`OUT OF SCOPE` en MVP). | [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RF-PAG-06`** | `FUTURO` | `CONFIRMED` | Generar **comprobantes de pago descargables en PDF** para transacciones electrónicas confirmadas. (`OUT OF SCOPE` en MVP). | `OQ-015` (Fase 2), [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RF-PAG-07`** | `FUTURO` | `PENDING` | Completar en Segunda Fase la validación directa con bancos/PSP en Nicaragua sobre requisitos de afiliación a nombre del comercio, autorización técnica, costos contractuales vigentes, tarjetas aceptadas, moneda de procesamiento/liquidación y manuales oficiales de API, notificaciones y Sandbox. | `OQ-011`..`OQ-014` (Fase 2), [`PAYMENT-GATEWAY-RESEARCH.md`](../integrations/PAYMENT-GATEWAY-RESEARCH.md) |
| **`RF-PAG-08`** | `PERMANENTE` | `OUT OF SCOPE` | Queda estrictamente excluido y prohibido capturar o almacenar en sistemas propios de CGE números completos de tarjeta (PAN), códigos CVV/CVC o credenciales bancarias. | `DEC-004`, `RNF-PCI-01` |
