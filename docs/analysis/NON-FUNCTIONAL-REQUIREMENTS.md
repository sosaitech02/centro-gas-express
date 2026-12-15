# CGE — Catálogo Canónico de Requisitos No Funcionales

- **Estado del documento:** `APROBADO (Línea base GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`

---

## 1. Propósito del documento

Establecer las restricciones transversales de arquitectura, aislamiento de datos, seguridad RBAC, protección de datos financieros, integridad histórica, validación numérica y calidad de exportación que rigen el diseño e implementación de Centro Gas Express.

---

## 2. Arquitectura y Aislamiento Multi-Establecimiento (`RNF-ARQ`)

| ID | Fase aplicable | Estado | Requisito no funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RNF-ARQ-01`** | `MVP` y `FUTURO` | `CONFIRMED` | **Aislamiento integral multi-establecimiento:** La arquitectura y el esquema de persistencia deben aislar por establecimiento tanto las **operaciones e inventarios** como los **catálogos de clientes, ubicaciones, productos, marcas, presentaciones y precios** desde la versión inicial (Centro Gas Express Sutiaba), permitiendo incorporar nuevas sedes independientes sin refactorización destructiva. | `DEC-001`, `DEC-006` (`OQ-001`), [`PROJECT-OVERVIEW.md`](../PROJECT-OVERVIEW.md) |
| **`RNF-ARQ-02`** | `MVP` y `FUTURO` | `CONFIRMED` | **Stack y arquitectura de monolito modular aprobados:** El sistema se estructurará como un monolito modular con frontend y backend separados, utilizando **Next.js, React y TypeScript** en frontend, **NestJS y TypeScript** en backend, **PostgreSQL** como base de datos relacional, **Prisma** como ORM y **Docker** para desarrollo y despliegue. *(El diseño detallado de módulos, esquemas y contratos permanece sujeto a `GATE-03`).* | `PROP-001` (`CONFIRMED / APPROVED`), `GATE-03` |

---

## 3. Seguridad y Control de Acceso RBAC (`RNF-SEG`)

| ID | Fase aplicable | Estado | Requisito no funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RNF-SEG-01`** | `MVP` y `FUTURO` | `CONFIRMED` | **Cumplimiento obligatorio de RBAC en servidor:** Toda consulta, mutación, cambio en Configuraciones y exportación de reportes (CSV/PDF) deberá validar permisos RBAC (`Administrador General`, `Contabilidad`, `Motorizado`) y alcance de establecimiento en el backend; nunca depender únicamente de ocultamiento visual en interfaz. | `DEC-008`, `RF-USR-01..04`, `RF-REP-04`, [`REPORTING.md`](../modules/reports/REPORTING.md) |
| **`RNF-SEG-02`** | `MVP` y `FUTURO` | `CONFIRMED` | **Prevención de fuga transversal entre establecimientos:** Toda consulta o escritura sobre catálogos maestros, clientes, ubicaciones, pedidos, ventas, inventario, Kardex, compras, caja y comisiones exigirá contexto explícito de establecimiento validado contra la sesión del usuario autenticado. | `DEC-006`, `RNF-ARQ-01` |
| **`RNF-SEG-03`** | `MVP` y `FUTURO` | `CONFIRMED` | **Salvaguarda estricta anti-escalamiento de privilegios:** El backend deberá impedir que `Contabilidad` cree usuarios con rol `Administrador General` o `Contabilidad` (**solo puede crear `Motorizado`**), y bloquear cualquier intento de editar, desactivar o restablecer contraseñas de usuarios por roles distintos al `Administrador General`. | `DEC-008` (`OQ-003`), `RF-USR-03` |

---

## 4. Seguridad Financiera y Protección de Datos de Pago (`RNF-PCI`)

| ID | Fase aplicable | Estado | Requisito no funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RNF-PCI-01`** | `PERMANENTE` | `CONFIRMED` | **Cero almacenamiento de datos sensibles de tarjetas:** Ni en el registro presencial de cobros POS del MVP ni en la futura pasarela en línea podrá el sistema capturar, almacenar, registrar en logs o retransmitir números completos de tarjetas (PAN), códigos CVV/CVC ni credenciales bancarias. | `DEC-004`, `DEC-010`, [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RNF-PCI-02`** | `FUTURO` | `CONFIRMED` | **Verificación autenticada obligatoria:** Ninguna transacción electrónica futura podrá transicionar al estado confirmado/pagado mediante parámetros de redirección del navegador del cliente; exigirá validar en servidor una notificación o respuesta autenticada oficial del proveedor seleccionado. | `DEC-004`, `PROP-003`, `RF-PAG-04`, [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |
| **`RNF-PCI-03`** | `FUTURO` | `CONFIRMED` | **Máquina de estados desacoplada e idempotente (principio técnico futuro aprobado):** El subsistema futuro de pagos electrónicos operará desacoplado de los módulos principales, procesando notificaciones de forma idempotente, con transiciones controladas y trazabilidad completa de eventos para evitar cobros, asientos o comprobantes duplicados. | `PROP-003` (`CONFIRMED / APPROVED`), [`ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md) |

---

## 5. Integridad de Datos, Validación Numérica y Trazabilidad (`RNF-DAT`, `RNF-AUD`)

| ID | Fase aplicable | Estado | Requisito no funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RNF-DAT-01`** | `MVP` y `FUTURO` | `CONFIRMED` | **Separación semántica de direcciones:** La dirección principal y las referencias adicionales de una ubicación deben almacenarse en campos estructurados independientes, prohibiendo concatenarlas de forma irreversible en un solo campo plano. | `RF-LOC-01`, `RF-IMP-02`, [`ADDRESS-PRINTING.md`](../modules/locations/ADDRESS-PRINTING.md) |
| **`RNF-DAT-02`** | `MVP` y `FUTURO` | `CONFIRMED` | **Atomicidad transaccional:** Las operaciones que afecten simultáneamente ventas/compras, existencias, Kardex, devengo de comisiones, caja y liquidaciones deberán ejecutarse dentro de transacciones ACID en PostgreSQL. | `PROP-001` |
| **`RNF-DAT-03`** | `MVP` y `FUTURO` | `CONFIRMED` | **Prohibición de eliminación física (destructiva):** Queda prohibido el borrado físico (`DELETE` destructivo) de registros operativos, catálogos con historial, transacciones financieras, comisiones, liquidaciones y usuarios para todos los roles (incluido `Administrador General`). Las bajas y anulaciones se manejarán mediante estados lógicos y trazabilidad de auditoría. | `DEC-008` (`OQ-003`) |
| **`RNF-DAT-04`** | `MVP` y `FUTURO` | `CONFIRMED` | **Inmutabilidad histórica (*snapshots*) de parámetros configurables:** Cada pedido, venta, cobro en moneda extranjera y comisión devengada deberá almacenar una copia inmutable (*snapshot*) del precio unitario, regla/porcentaje/peso de comisión y tipo de cambio `USD`/`NIO` vigentes al momento de la operación, impidiendo que futuras ediciones en Configuraciones alteren cifras históricas. | `DEC-009`, `DEC-010`, `PROP-OQ-004`, `RF-CFG-02` |
| **`RNF-DAT-05`** | `MVP` y `FUTURO` | `CONFIRMED` | **Validación numérica y control de valores negativos:** Tanto el frontend como el backend deberán validar tipos, rangos y signos numéricos, rechazando valores negativos donde carezcan de sentido comercial (precios, cantidades, porcentajes de comisión, tipos de cambio, montos de cobro). No se aplicarán restricciones ciegas que impidan representar futuros ajustes financieros o contables negativos cuando estos estén expresamente definidos, documentados y auditados. | `DEC-009` (`OQ-004`) |
| **`RNF-AUD-01`** | `MVP` y `FUTURO` | `PROPOSED` | **Auditoría de exportaciones, configuraciones y operaciones críticas:** Registrar usuario, rol, establecimiento, fecha/hora, valores previos/nuevos (en cambios de Configuraciones o usuarios) y filtros aplicados (en descargas CSV o PDF). | [`REPORTING.md`](../modules/reports/REPORTING.md), `RF-CFG-02` |

---

## 6. Calidad, Consistencia e Interoperabilidad de Exportaciones (`RNF-EXP`)

| ID | Fase aplicable | Estado | Requisito no funcional | Referencias |
| :--- | :--- | :--- | :--- | :--- |
| **`RNF-EXP-01`** | `MVP` y `FUTURO` | `CONFIRMED` | **Consistencia y legibilidad documental:** Todos los reportes CSV y PDF deberán presentar estructuras homogéneas, encabezados claros, metadatos de filtrado visibles (en PDF) y correspondencia exacta de cifras respecto a los datos consultados bajo los mismos filtros. | `RF-REP-05`, [`EXPORT-FORMATS.md`](../modules/reports/EXPORT-FORMATS.md) |
| **`RNF-EXP-02`** | `MVP` y `FUTURO` | `CONFIRMED` | **Estándar aprobado de exportación CSV para Excel en español:** Todo archivo CSV se emitirá con secuencia inicial **`UTF-8 con BOM` (`0xEF 0xBB 0xBF`)**, separador **coma (`,`)**, formato de fecha **`DD/MM/AAAA`**, monedas **`C$` y `USD`**, escape RFC 4180 y neutralización contra CSV Injection, garantizando visualización íntegra de tildes y `ñ` en Windows/Excel. | `PROP-002` (`CONFIRMED / APPROVED`), `OQ-007`, [`EXPORT-FORMATS.md`](../modules/reports/EXPORT-FORMATS.md) |
