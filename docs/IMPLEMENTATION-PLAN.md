# CGE — Plan Maestro de Implementación (Implementation Plan)

- **Estado del documento:** `APROBADO (Línea base GATE-01..GATE-04 + Ola 1 + DEC-013 CONFIRMED)`
- **Versión:** `0.6.1`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/IMPLEMENTATION-PLAN.md`

---

## 1. Objetivo y gobernanza del plan

Este documento define la hoja de ruta estructurada para construir el sistema integral de **Centro Gas Express (CGE)**, ordenando las entregas técnicas y funcionales sin mezclar el alcance confirmado del **MVP (Fase 1)** con las iniciativas diferidas expresamente a la **Segunda Fase (Post-MVP)** ni con las investigaciones bancarias pendientes.

### Reglas de lectura para equipos y agentes posteriores
1. Toda decisión o etapa respeta los marcadores de certeza definidos en [`PROJECT-OVERVIEW.md`](./PROJECT-OVERVIEW.md): **`CONFIRMED`**, **`PROPOSED`**, **`PENDING`** y **`OUT OF SCOPE`**.
2. Ninguna etapa de codificación puede iniciarse ni darse por cerrada sin cumplir su compuerta respectiva en [`GATES-REGISTRY.md`](./GATES-REGISTRY.md) (al `2026-12-15`, **`GATE-01` a `GATE-04` (`04A`, `04B`, `04C`)** están **`APPROVED`**; **`GATE-05` a `GATE-07`** permanecen **`PENDING`**).
3. El catálogo normativo único de requisitos vive en [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) y [`docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`](./analysis/NON-FUNCTIONAL-REQUIREMENTS.md).

---

## 2. Premisas fundacionales confirmadas y aprobadas

- **`CONFIRMED` — Despliegue inicial en Sutiaba e independencia total multi-establecimiento (`DEC-001`, `DEC-006`):**
  - El MVP entrará en operación para **una organización** y **un establecimiento**: **Centro Gas Express Sutiaba**.
  - Los catálogos de **clientes, ubicaciones, productos, marcas, presentaciones y precios NO se comparten entre establecimientos**, al igual que sus operaciones e inventarios (`RF-ORG-01`..`03`, `RNF-ARQ-01`).
- **`CONFIRMED / APPROVED` — Stack tecnológico y enfoque arquitectónico (`PROP-001`):**
  - **Frontend:** Next.js, React y TypeScript.
  - **Backend:** NestJS y TypeScript.
  - **Base de datos:** PostgreSQL · **ORM:** Prisma · **Infraestructura:** Docker.
  - **Arquitectura:** Monolito modular, con frontend y backend separados (`RNF-ARQ-02`).
  - *Nota de gobernanza:* La aprobación de `PROP-001` y el cierre de `GATE-03` (`2026-12-15`) fijan el stack, arquitectura, esquema de BD, RBAC, contratos API e inventario de pantallas, habilitando `GATE-04` (diseño UX/UI en Stitch y fundación técnica del monorepo/Prisma/Docker).
- **`CONFIRMED` — Integridad transversal, parametrización y continuidad hacia Segunda Fase:**
  - Prohibición absoluta de eliminación física destructiva en todos los módulos y roles (`DEC-008`, `RNF-DAT-03`).
  - Parámetros operativos editables en **Configuraciones** exclusivamente por `Administrador General` (`10 %` inicial de comisión y tipo de cambio manual `USD`/`NIO`) con *snapshots* históricos inmutables y validación contra valores negativos inválidos (`DEC-009`, `DEC-010`, `RNF-DAT-04`, `RNF-DAT-05`).
  - Separación estructural entre **dirección principal** y **referencias adicionales** en Ubicaciones desde el MVP (`RF-LOC-01`, `RNF-DAT-01`) para habilitar sin retrabajo la impresión operativa futura.

---

## 3. Resumen ejecutivo de clasificación por fases

| Clasificación | Iniciativas / Módulos comprendidos | Estado actual | Gate asociado |
| :--- | :--- | :--- | :--- |
| **Pre-Implementación (Descubrimiento, Arquitectura y Fundación)** | `GATE-01`, `GATE-02`, `GATE-03` y `GATE-04` (`04A`, `04B`, `04C`) aprobados (`2026-12-15`). Todas las reglas de negocio del MVP (`OQ-001`..`008`, `PROP-OQ-004`, `PROP-OQ-006`, `DEC-012`), el diseño técnico, las 21 pantallas en Stitch y la fundación ejecutable están cerrados. | `GATE-01..04: APPROVED` | `GATE-01` a `GATE-04` |
| **Fase 1 — MVP (Sutiaba)** | Organización/Establecimientos aislados, RBAC (3 roles oficiales), Configuraciones, Clientes/Domicilios, Ubicaciones/Coincidencias, Catálogos/Precios, Pedidos/Ventas, Inventario/Kardex, Compras/Abastecimiento, Motorizados/Distribución, Comisiones/Liquidaciones, Caja presencial (`C$`/`USD` efectivo y débito POS), Dashboard y **Reportes/Exportaciones CSV (`PROP-002`) y PDF (`DEC-011`)**. Esquema actual: **41 tablas** (40 MVP + `idempotency_keys` por `DEC-013`). | `EN EJECUCIÓN` (Ola 1 + `DEC-013` publicadas en `0da5e9c`; siguiente unidad: **Ola 2A**) | `GATE-05` (`PENDING`) |
| **Segunda Fase A (Post-MVP)** | **Impresión Operativa de Ubicaciones:** ficha individual imprimible (dirección principal + referencias + responsable condicional), impresión de listados filtrados y exportación PDF de ubicaciones seleccionadas manualmente (`OQ-009`, `OQ-010` diferidas para no retrasar MVP). | `CONFIRMED` como futura (`OUT OF SCOPE` en MVP) | `GATE-06` |
| **Segunda Fase B — Investigación Previa (Post-MVP)** | **Investigación y Afiliación de Pasarelas en Nicaragua:** validación directa con BAC Credomatic, LAFISE, BANPRO y otros PSP autorizados ante el BCN sobre afiliación a nombre del comercio, costos vigentes y manuales oficiales (`OQ-011`..`015` diferidas a Fase 2). | `PENDING` (Ningún proveedor seleccionado) | `GATE-07` |
| **Segunda Fase B — Implementación (Post-MVP)** | **Pagos Electrónicos en Línea:** cobro en línea con tarjeta bajo máquina de estados desacoplada e idempotente (`PROP-003`), cero almacenamiento de PAN/CVV/credenciales, confirmación exclusiva vía respuesta autenticada, referencias, conciliación y comprobantes PDF. | `CONFIRMED` como futura (`OUT OF SCOPE` en MVP; bloqueada por `GATE-07`) | Posterior a `GATE-07` |
| **Expansión Organizacional** | Incorporación de establecimientos adicionales con catálogos, carteras de clientes, operaciones e inventarios independientes. | `CONFIRMED` como capacidad arquitectónica | Post-MVP |

---

## 4. Plan detallado por etapas

### Etapa 0 — Cierre de Reglas MVP, Diseño de Arquitectura y Validación UX/UI (`GATE-01..04: APPROVED`)

**Objetivo:** Completar las definiciones funcionales, arquitectónicas y visuales del MVP sobre el stack aprobado (`PROP-001`) antes de construir los módulos de negocio.

1. **Alineación documental (`GATE-01` — `APPROVED`, `2026-12-15`):** Línea base de alcance, visión y plan de implementación auditada y aprobada por el Responsable del proyecto.
2. **Cierre de reglas de negocio y requisitos MVP (`GATE-02` — `APPROVED`, `2026-12-15`):**
   - `OQ-001` a `OQ-008`, `PROP-OQ-004` y `PROP-OQ-006` cerradas y aprobadas en [`DECISION-LOG.md`](./DECISION-LOG.md) y [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md).
   - *Regla de enfoque (`DEC-011`):* `OQ-009`..`OQ-015` permanecen diferidas a Segunda Fase sin bloquear el MVP.
3. **Diseño detallado de arquitectura, BD, RBAC, API e inventario de pantallas (`GATE-03` — `APPROVED`, `2026-12-15`):** Elaborados y aprobados [`SYSTEM-ARCHITECTURE.md`](./architecture/SYSTEM-ARCHITECTURE.md), [`DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md), [`RBAC-MATRIX.md`](./security/RBAC-MATRIX.md) (con `DEC-012`), [`API-CONTRACTS.md`](./architecture/API-CONTRACTS.md) y [`SCREEN-INVENTORY.md`](./ux-ui/SCREEN-INVENTORY.md).
4. **Validación UX/UI operativa en Stitch y fundación técnica (`GATE-04` — `APPROVED`, `2026-12-15`):**
   - **`GATE-04A` (`APPROVED`, `2026-12-15`):** Sistema de diseño Anti-Slop (`DESIGN.md` `v1.0.0` + `assets/14343417912831368013`) y 10 pantallas críticas validadas visualmente `OK` en Stitch.
   - **`GATE-04B` (`APPROVED`, `2026-12-15`):** 11 pantallas restantes validadas visualmente `OK` en Stitch (**21/21 pantallas aprobadas**).
   - **`GATE-04C` (`APPROVED`, `2026-12-15`):** Fundación técnica ejecutable completa (`04C.1` Git + monorepo + Docker Postgres 16 + Prisma 40 tablas + seed Sutiaba + `verify-db` + `04C.2` NestJS API + Next.js Web `DESIGN.md` + Jest `13/13 PASS`). Habilita iniciar **Ola 1 del MVP**.

---

### Etapa 1 — MVP (Ola 1 + `DEC-013`): Núcleo Multi-Establecimiento, RBAC, Configuraciones, Catálogos e Idempotencia (`IMPLEMENTADA Y PUBLICADA — 0da5e9c`)

**Objetivo:** Construir los cimientos transversales de identidad, aislamiento por establecimiento, parametrización administrativa y catálogos maestros.

- **Organización y Establecimientos (`RF-ORG-01`..`03`, `RNF-ARQ-01`):**
  - Configuración inicial de **Centro Gas Express Sutiaba** y aislamiento estricto por establecimiento para todos los catálogos, clientes y operaciones (`DEC-006`).
- **Usuarios, Roles y Permisos RBAC (`RF-USR-01`..`05`, `RNF-SEG-01`..`03`, `RNF-DAT-03`):**
  - Implementación de los 3 roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`).
  - Salvaguarda obligatoria en backend que permite a `Contabilidad` crear usuarios autorizados sin poder editarlos, desactivarlos, restablecer contraseñas ni crear cuentas `Administrador General`.
  - Desactivación lógica transversal (cero eliminación física destructiva).
- **Módulo de Configuraciones (`RF-CFG-01`, `RF-CFG-02`, `RNF-DAT-05`):**
  - Administración exclusiva por `Administrador General` del porcentaje de comisión (`10 %` inicial) y del tipo de cambio manual `USD`/`NIO`, con validación contra negativos y bitácora de auditoría.
- **Catálogos y Precios (`RF-CAT-01`, `RF-CAT-02`):**
  - Gestión exclusiva por `Administrador General` de productos, marcas, presentaciones y precios propios del establecimiento.
- **Infraestructura de Idempotencia (`DEC-013 V2`, `CONFIRMED` `2026-12-16` — `0da5e9c`):**
  - Tabla técnica `idempotency_keys` (41.ª tabla en PostgreSQL) y servicio transversal `IdempotencyModule`/`IdempotencyService` persistente y transaccional integrado inicialmente en IAM y obligatorio para operaciones críticas de Olas 2–4.

---

### Etapa 2 — MVP (Ola 2): Clientes, Ubicaciones, Pedidos y Distribución (`SIGUIENTE ETAPA — INICIANDO OLA 2A`)

**Objetivo:** Habilitar el flujo comercial completo en dos sub-olas controladas: **Ola 2A** (Clientes, Teléfonos, Barrios, Ubicaciones y Motor `PROP-OQ-006` + `SCR-07`/`SCR-08`) y **Ola 2B** (Pedidos, Recepción rápida `SCR-04`, Despacho `SCR-05`/`SCR-06` y Operación Móvil `SCR-18..20`).

- **Clientes y Domicilios (`RF-CLI-01`, `RF-CLI-02`):**
  - Alta y consulta de cartera de clientes propia del establecimiento (`Administrador General` y `Contabilidad`) y asociación con domicilios de entrega.
- **Identificación de Ubicaciones y Coincidencias (`RF-LOC-01`..`03`, `RNF-DAT-01`):**
  - Separación obligatoria entre **dirección principal** y **referencias adicionales**, más detección asistida de coincidencias dentro del establecimiento según se cierre `OQ-006` (`PROP-OQ-006`).
- **Pedidos y Ventas (`RF-PED-01`, `RF-PED-02`, `RNF-DAT-04`):**
  - Creación, aprobación y asignación de pedidos (`Administrador General` / `Contabilidad`), persistiendo *snapshot* de precios vigentes.
- **Motorizados y Distribución (`RF-MOT-01`..`03`):**
  - Vista acotada del `Motorizado` sobre sus pedidos asignados, transición de estados (`En camino`, `Entregado`), cálculo/registro de la **duración de cada pedido** e historial/contabilización personal.

---

### Etapa 3 — MVP (Ola 3): Inventario, Kardex, Compras, Comisiones y Caja Multimoneda (`CONFIRMED` en alcance)

**Objetivo:** Garantizar trazabilidad física de cilindros y control financiero exacto del establecimiento Sutiaba.

- **Inventario y Kardex por Establecimiento (`RF-INV-01`..`03`, `RNF-DAT-02`, `RNF-DAT-03`):**
  - Control de existencias aislado por establecimiento y registro transaccional en Kardex, contemplando intercambio habitual lleno-por-vacío (~99 % referencial) y las reglas de excepción que cierren `OQ-002`.
- **Compras y Abastecimiento (`RF-COM-01`, `RF-COM-02`):**
  - Ingreso de cilindros llenos provistos por proveedor de marca (ej. TropiGas u otros) con impacto atómico en stock y Kardex.
- **Comisiones y Liquidaciones (`RF-LIQ-01`..`03`, `RNF-DAT-04`, `RNF-DAT-05`):**
  - Cálculo basado en el porcentaje configurable vigente (`10 %` inicial sobre precio del cilindro vendido) guardando *snapshot* inmutable por operación, exclusión de cálculo por distancia en MVP y aplicación de las reglas de reparto/liquidación que se aprueben de `PROP-OQ-004`.
- **Caja y Control Administrativo (`RF-CAJ-01`, `RF-CAJ-02`, `RNF-PCI-01`):**
  - Registro de cobros en **efectivo `C$`** (`NIO`), **efectivo `USD`** y **tarjetas de débito presenciales en `C$` o `USD` (POS/datáfono externo)**, aplicando el tipo de cambio manual configurado con *snapshot* histórico por transacción (`OQ-005`). *(Sin pasarela de pagos en línea en esta etapa).*

---

### Etapa 4 — MVP (Ola 4): Dashboard, Reportes y Exportaciones (CSV / PDF) y Cierre UAT (`CONFIRMED` en alcance)

**Objetivo:** Entregar visibilidad operativa/administrativa y reportería descargable verificada bajo RBAC.

- **Dashboard Operativo (`RF-DSH-01`):**
  - Indicadores clave del establecimiento filtrados según rol RBAC.
- **Módulo de Reportes y Exportaciones (`RF-REP-01`..`07`, `RNF-EXP-01`, `RNF-EXP-02`):**
  - Especificación en [`docs/modules/reports/REPORTING.md`](./modules/reports/REPORTING.md) y [`docs/modules/reports/EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md).
  - **10 dominios obligatorios (`CONFIRMED`):** Ventas, Pedidos, Clientes, **Ubicaciones (listado tabular estadístico)**, Motorizados, Comisiones, Inventario, Kardex, Compras, y Caja y Pagos.
  - **Convención CSV aprobada (`PROP-002` / `OQ-007`):** `UTF-8 con BOM` (`0xEF 0xBB 0xBF`), separador coma (`,`), fecha `DD/MM/AAAA`, monedas `C$` y `USD`, RFC 4180 y mitigación contra CSV Injection.
  - **Exportación PDF (`DEC-011` / `OQ-008`):** Plantilla tabular legible con logotipo inicial de Centro Gas Express y metadatos de filtrado, sin bloqueo por datos fiscales diferidos.
  - **Seguridad (`CONFIRMED`):** Validación obligatoria en backend de permisos RBAC y aislamiento por establecimiento.
- **Pruebas de Aceptación y Puesta en Marcha (`GATE-05`):**
  - Apertura de `docs/testing/` en la fase de pruebas y validación UAT en **Centro Gas Express Sutiaba**.

---

### Etapa 5 — Segunda Fase (Carril Post-MVP A): Impresión Operativa de Ubicaciones (`CONFIRMED` como Segunda Fase / `OUT OF SCOPE` en MVP)

- **Documento rector:** [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md).
- **Priorización (`DEC-011`):** Abordada después de presentar el MVP. Requiere resolver `OQ-009` (soporte físico/impresora sin asumir etiquetas térmicas) y `OQ-010` (regla del responsable) para aprobar `GATE-06`.
- **Alcance futuro (`RF-IMP-01`..`06`):** Ficha individual imprimible con separación clara entre dirección principal y referencias adicionales, responsable condicional, listados filtrados para papel y exportación PDF de selección manual (diferenciado del reporte estadístico tabular de Etapa 4).

---

### Etapa 6 — Segunda Fase (Carril Post-MVP B): Investigación e Integración de Pagos Electrónicos en Línea (`CONFIRMED` como Segunda Fase / `OUT OF SCOPE` en MVP)

#### Sub-etapa 6.1 — Investigación Bancaria Directa, Afiliación del Comercio y Selección (`PENDING` — `GATE-07`)
- **Documento rector:** [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md).
- **Priorización (`DEC-011`):** Diferida a Segunda Fase (`OQ-011`..`OQ-015`) para no condicionar ni retrasar el MVP.
- **Actividades requeridas (`RF-PAG-07`):**
  1. Gestión comercial directa por parte de la empresa propietaria del negocio (**a nombre del comercio**, con cuenta activa y autorización formal del desarrollador como contacto técnico cuando corresponda).
  2. Verificación contractual escrita con BAC (`Compra Click` vs. `E-commerce`), LAFISE, BANPRO (CyberSource) u otros PSP inscritos en el BCN de costos vigentes (sin asumir referencias preliminares como cotización final), monedas `NIO`/`USD`, manuales oficiales de API/notificaciones/Sandbox y distinción frente a transferencias ACH.
  3. Aprobación explícita del proveedor con evidencia oficial en `GATE-07`.

#### Sub-etapa 6.2 — Implementación del Módulo de Pagos Electrónicos (Posterior a `GATE-07`)
- **Documento rector:** [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md).
- **Alcance técnico aprobado como principio futuro (`PROP-003`, `RF-PAG-01`..`06`, `RF-PAG-08`, `RNF-PCI-01`..`03`):**
  - Máquina de estados **desacoplada, idempotente, con transiciones controladas y trazabilidad de eventos**, donde ningún pago se confirma por redirección del navegador sino únicamente tras verificar la respuesta autenticada del proveedor.
  - Cero almacenamiento de PAN completo, CVV o credenciales bancarias; referencias de transacción, conciliación bancaria y comprobantes PDF descargables.

---

### Etapa 7 — Post-MVP: Expansión a Nuevos Establecimientos (`CONFIRMED` como capacidad arquitectónica)

- Alta operativa de nuevos establecimientos dentro de la organización, cada uno con sus propios catálogos, cartera de clientes, inventario, Kardex, caja, configuraciones y reportes aislados (`DEC-006`).

---

## 5. Matriz maestra de trazabilidad documental

| Dominio / Módulo | Fase | Estado alcance | Requisitos asociados | Documento especializado | Preguntas / Propuestas abiertas | Gate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Organización y Multi-Establecimiento | `MVP` | `CONFIRMED` | `RF-ORG-01..03`, `RNF-ARQ-01..02` | [`PROJECT-OVERVIEW.md`](./PROJECT-OVERVIEW.md) | Cerrada (`OQ-001` → `DEC-006`) | `GATE-03` |
| Usuarios, Roles y RBAC (3 roles) | `MVP` | `CONFIRMED` | `RF-USR-01..04`, `RNF-SEG-01..03`, `RNF-DAT-03` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-003` → `DEC-008`) | `GATE-03` |
| Configuraciones Administrativas | `MVP` | `CONFIRMED` | `RF-CFG-01..02`, `RNF-DAT-04..05`, `RNF-AUD-01` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | — | `GATE-03`, `GATE-05` |
| Clientes y Domicilios | `MVP` | `CONFIRMED` | `RF-CLI-01..02` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-003`, `OQ-006` → `PROP-OQ-006`) | `GATE-03`, `GATE-04` |
| Ubicaciones y Coincidencias | `MVP` | `CONFIRMED` | `RF-LOC-01..03`, `RNF-DAT-01` | [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (§6.1) | Cerrada (`OQ-006` → `PROP-OQ-006`) | `GATE-03`, `GATE-04` |
| Catálogos y Precios | `MVP` | `CONFIRMED` | `RF-CAT-01..02`, `RNF-DAT-04..05` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-002` → `DEC-007`, `PROP-OQ-004`) | `GATE-03` |
| Pedidos y Ventas | `MVP` | `CONFIRMED` | `RF-PED-01..02`, `RNF-DAT-02..05` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-002`, `OQ-005`) | `GATE-03`, `GATE-05` |
| Inventario y Kardex | `MVP` | `CONFIRMED` | `RF-INV-01..04`, `RNF-DAT-02..03` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-002` → `DEC-007`) | `GATE-03`, `GATE-05` |
| Compras y Abastecimiento | `MVP` | `CONFIRMED` | `RF-COM-01..02` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-002` → `DEC-007`) | `GATE-03`, `GATE-05` |
| Motorizados y Distribución | `MVP` | `CONFIRMED` | `RF-MOT-01..03` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-003`, `OQ-004`) | `GATE-03`, `GATE-05` |
| Comisiones y Liquidaciones | `MVP` | `CONFIRMED` | `RF-LIQ-01..03`, `RNF-DAT-03..05` | [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) (§6.2) | Cerrada (`OQ-004` → `PROP-OQ-004`) | `GATE-03`, `GATE-05` |
| Caja y Control Administrativo | `MVP` | `CONFIRMED` | `RF-CAJ-01..03`, `RNF-DAT-04..05`, `RNF-PCI-01` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-005` → `DEC-010`) | `GATE-03`, `GATE-05` |
| Dashboard Operativo | `MVP` | `CONFIRMED` | `RF-DSH-01` | [`FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) | Cerrada (`OQ-003`) | `GATE-04`, `GATE-05` |
| **Reportes y Exportaciones (CSV / PDF)** | **`MVP`** | **`CONFIRMED`** | `RF-REP-01..07`, `RNF-EXP-01..02`, `RNF-AUD-01` | [`REPORTING.md`](./modules/reports/REPORTING.md), [`EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md) | Cerradas (`OQ-007`, `OQ-008`; logo p/ `GATE-05`) | `GATE-03`, `GATE-05` |
| **Impresión Operativa de Ubicaciones** | **`FASE 2`** | **`CONFIRMED`** (`OUT OF SCOPE` MVP) | `RF-IMP-01..06`, `RNF-DAT-01` | [`ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md) | `OQ-009`, `OQ-010` (Diferidas Fase 2) | `GATE-06` |
| **Investigación de Pasarelas en Nicaragua** | **`FASE 2`** | **`PENDING`** | `RF-PAG-02`, `RF-PAG-07` | [`PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md) | `OQ-011`..`OQ-014` (Diferidas Fase 2) | `GATE-07` |
| **Pagos Electrónicos en Línea** | **`FASE 2`** | **`CONFIRMED`** (`OUT OF SCOPE` MVP) | `RF-PAG-01..08`, `RNF-PCI-01..03` | [`ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md) | `OQ-012`, `OQ-013`, `OQ-015` (Diferidas Fase 2) | `GATE-07` |
