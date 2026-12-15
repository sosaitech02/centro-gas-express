# CGE — Estado Actual del Proyecto (Project State)

- **Estado del documento:** `APROBADO (Línea base GATE-01..03, GATE-04A y GATE-04B)`
- **Versión:** `0.5.1`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/PROJECT-STATE.md`

---

## 1. Resumen ejecutivo del estado actual

- **Fase activa:** **Líneas base `GATE-01`, `GATE-02`, `GATE-03`, `GATE-04A` y `GATE-04B` aprobadas (`APPROVED`, `2026-12-15` — 21/21 pantallas MVP aprobadas)**. **`GATE-04C` en progreso (`04C.1` completado y verificado; `04C.2` pendiente)**.
- **Siguiente paso habilitado:** Ejecutar **`GATE-04C.2`** — inicializar el esqueleto ejecutable de **`apps/api` (NestJS)** y **`apps/web` (Next.js + Tailwind + tokens `DESIGN.md` + `shadcn/ui`)**, healthcheck `/health` y suite base de pruebas (RBAC / aislamiento) antes de cerrar **`GATE-04C`** y **`GATE-04`** global.
- **Organización / Establecimiento objetivo del MVP:** Centro Gas Express — Establecimiento **Centro Gas Express Sutiaba** (`CONFIRMED`), bajo arquitectura de aislamiento total por establecimiento (`DEC-006`).
- **Stack tecnológico aprobado (`PROP-001`):** Next.js + React + TypeScript (frontend), NestJS + TypeScript (backend), PostgreSQL (`16.15` Docker local), Prisma (`6.19.3`) y Docker en monolito modular con frontend y backend separados (`CONFIRMED / APPROVED`).
- **Estado del código fuente e infraestructura:** **Fundación de datos e infraestructura local iniciada (`GATE-04C.1`)** — Git inicializado en `main`, monorepo `pnpm 12.23.0`, `docker-compose.yml` (`postgres:16-alpine` en puerto `5432`), `apps/api/prisma/schema.prisma` (40 tablas), migración inicial `20261215230806_init_cge_mvp`, seed idempotente Sutiaba y verificación `verify-db.ts` (`7/7 PASS`). Módulos NestJS y páginas Next.js aún no iniciados (`GATE-04C.2`).
- **Estado de aprobaciones (Gates):** **`GATE-01: APPROVED`**, **`GATE-02: APPROVED`**, **`GATE-03: APPROVED`**, **`GATE-04A: APPROVED`** y **`GATE-04B: APPROVED`** (`2026-12-15`). **`GATE-04C` se encuentra `IN_PROGRESS` (`04C.1` completado; `04C.2` pendiente)**, y **`GATE-04` global más `GATE-05` a `GATE-07` permanecen estrictamente en `PENDING`** (ver [`GATES-REGISTRY.md`](./GATES-REGISTRY.md)).

---

## 2. Hitos documentales completados (`2026-12-15`, `v0.4.0`)

1. **Cierre formal de `GATE-01` (`APPROVED`):** Alineación de alcance, visión, plan maestro y estructura documental sin carpetas placeholder.
2. **Cierre total de reglas de negocio MVP (`OQ-001` a `OQ-008`) y aprobación de `PROP-OQ-004` y `PROP-OQ-006`:**
   - **`OQ-001` (`DEC-006`):** Independencia total de clientes, ubicaciones, catálogos, precios, inventario y operaciones por establecimiento.
   - **`OQ-002` (`DEC-007`):** Intercambio y venta completa; Kardex dual (**llenos**, **vacíos** y **`DAÑADO / CON FUGA`**) desglosado **por marca y tamaño**; préstamos sin cobro diferidos.
   - **`OQ-003` (`DEC-008`):** 3 roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`), `Contabilidad` solo crea `Motorizado` (sin editar/desactivar/resetear ni escalar privilegios) y sí crea/edita clientes y ubicaciones (sin borrado destructivo); medición dual de duración (`Asignado → Entregado` y `En camino → Entregado`).
   - **`OQ-004` (`DEC-009` + `PROP-OQ-004` aprobada):** `P-01`..`P-07` cerrados; bandera de producto comisionable (inicialmente cilindros de gas), tasa versionada inicial `10 %`, bolsa única con reparto inicial `50/50` editable, `0` en fallidas/canceladas/devueltas, reemplazo por daño sin doble comisión, redondeo `NIO` a 2 decimales (*mitad hacia arriba*) ajustando última línea y liquidación inmutable.
   - **`OQ-005` (`DEC-010`):** Solo Efectivo `C$`, Efectivo `USD` y Tarjeta de Débito presencial (`C$`/`USD`, POS externo); **crédito comercial y transferencias manuales/ACH explícitamente `OUT OF SCOPE` del MVP**; vuelto de `USD` siempre en `C$` con *snapshot* de tipo de cambio; cierre físico separado + equivalente consolidado en `C$`.
   - **`OQ-006` (`PROP-OQ-006` aprobada):** Confirmación manual obligatoria, estructura separada, umbrales configurables, GPS opcional, teléfono compartido con advertencia, relación N:M, fusión exclusiva de `Administrador General` y **diccionario cardinal de Nicaragua** (*abajo ↔ oeste*, *arriba ↔ este*) solo para puntaje de sugerencias.
   - **`OQ-007` (`PROP-002` aprobada):** Estándar CSV (`UTF-8 con BOM`, `,`, `DD/MM/AAAA`, `C$`/`USD`, RFC 4180, anti-CSV Injection).
   - **`OQ-008` (`DEC-011`):** Logotipo de CGE como único elemento institucional inicial en PDFs del MVP (entrega del archivo gráfico no bloqueante para `GATE-05`).
3. **Limpieza editorial de `GATE-01`:** Alineados los **13 dominios del MVP** entre [`PROJECT-OVERVIEW.md`](./PROJECT-OVERVIEW.md) y [`SCOPE.md`](./SCOPE.md).
4. **Cierre formal de `GATE-02` (`APPROVED`):** Auditoría integral limpia (0 hallazgos bloqueantes, 0 enlaces rotos, 0 IDs canónicos huérfanos, 0 archivos fuera de `docs/`).
5. **Propuestas pendientes:** Ninguna propuesta pendiente para el MVP; `PROP-001`, `PROP-002`, `PROP-003`, `PROP-OQ-004` y `PROP-OQ-006` figuran aprobadas en [`DECISION-LOG.md`](./DECISION-LOG.md).
6. **Cierre formal de `GATE-03` (`APPROVED`, `2026-12-15`):**
   - **Pasada 3A:** [`SYSTEM-ARCHITECTURE.md`](./architecture/SYSTEM-ARCHITECTURE.md) (10 módulos NestJS + PostgreSQL portátil), [`DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md) (40 tablas normalizadas, FKs compuestas, `DECIMAL`, Kardex dual/custodia y ER Mermaid) y [`RBAC-MATRIX.md`](./security/RBAC-MATRIX.md) (3 roles oficiales, anti-escalamiento y auditoría).
   - **Pasada 3B:** Cierre de las 3 micro-decisiones RBAC vía **`DEC-012`** (0 permisos `PENDING` en el MVP: `Contabilidad` registra/confirma compras, exportaciones masivas de `Clientes`/`Ubicaciones` reservadas al `Administrador General`, y segregación `prepare_settlement` vs. `settle` en comisiones), creación de [`API-CONTRACTS.md`](./architecture/API-CONTRACTS.md) (76 endpoints + 8 flujos DTO críticos + frontera Fase 2) y [`SCREEN-INVENTORY.md`](./ux-ui/SCREEN-INVENTORY.md) (20 pantallas `SCR-01`..`SCR-20` listas para Stitch).
   - **Auditoría integral limpia (`cge-qa-gate`):** 0 hallazgos bloqueantes, 0 enlaces rotos, 0 IDs canónicos huérfanos, 0 archivos fuera de `docs/` y `.agents/`.
7. **Cierre formal de `GATE-04A` (`APPROVED`, `2026-12-15`) y reconciliación `04A → 04B → 04C`:**
   - **Reconciliación `VIS-03` y endurecimiento Anti-Slop (`VIS-01` `APPROVED`):** preservada `SCR-13` intacta para `GATE-04B` y desdoblada `SCR-14` en `SCR-14A` (Caja Multimoneda) y `SCR-14B` (Cierre Físico) en [`SCREEN-INVENTORY.md`](./ux-ui/SCREEN-INVENTORY.md) (`v1.1.0`); actualizado [`DESIGN.md`](./ux-ui/DESIGN.md) (`v1.0.0`), `.agents/rules/design-system.md` y el asset Stitch `assets/14343417912831368013` con canvas `#F7F7F5`, contrastes WCAG 2.2 AA calibrados (`#5A687A` / `#7A8899`) y las 5 Reglas Anti-Slop.
   - **10 pantallas críticas aprobadas visualmente (`GATE-04A: APPROVED`):** `SCR-01`, `03`, `04`, `05`, `14A`, `14B`, `15`, `18`, `19`, `20` en `projects/5396965918396459445` validadas `OK` por el Responsable del proyecto (0 hallazgos bloqueantes/importantes; `screenId` congelados en [`STITCH-DELIVERABLES.md`](./ux-ui/STITCH-DELIVERABLES.md)).
   - **División oficial de `GATE-04`:** `GATE-04A` (`APPROVED`, 10 pantallas críticas) → `GATE-04B` (`APPROVED`, 11 pantallas restantes; **21/21 pantallas aprobadas**) → `GATE-04C` (`IN_PROGRESS`, fundación técnica), sin renumerar `GATE-05`..`07`.
8. **Avance técnico de `GATE-04C` — `GATE-04C.1` completado (`2026-12-15`):**
   - Git inicializado en `main` con Commit #1 de línea base documental; monorepo `pnpm` (`pnpm-workspace.yaml`, `package.json`, `.env.example`, `apps/api`, `apps/web`).
   - `docker-compose.yml` con `postgres:16-alpine` (`PostgreSQL 16.15`, `healthy` en puerto `5432`, volumen `cge_postgres_data`).
   - `apps/api/prisma/schema.prisma` (`Prisma 6.19.3`, **40 tablas exactas** 1:1 con [`DATABASE-DESIGN.md`](./architecture/DATABASE-DESIGN.md)), migración `20261215230806_init_cge_mvp` (`pg_trgm`, `unaccent`, restricciones `CHECK`, índice GIN trigramas y 5 índices únicos parciales), `seed.ts` idempotente (verificado 2×) y `verify-db.ts` (`7/7 PASS`, incluyendo rechazo físico `PG 23503` por aislamiento entre sedes y `PG 23514` por negativos).

---

## 3. Estado por área de trabajo

| Área | Estado actual | Observaciones |
| :--- | :--- | :--- |
| **Alcance y Plan (`GATE-01`)** | `APPROVED` | Línea base cerrada (`v0.3.0`, 13 dominios MVP alineados). |
| **Reglas de Negocio y Requisitos MVP (`GATE-02`)** | `APPROVED` | `OQ-001`..`008`, `PROP-OQ-004` y `PROP-OQ-006` cerradas; crédito comercial y ACH excluidos del MVP. |
| **Reportes y Exportaciones (MVP)** | `APROBADO (GATE-02)` | 10 reportes especificados; CSV (`PROP-002`) y PDF (`DEC-011`) listos para diseño técnico. |
| **Arquitectura, BD, RBAC y Contratos API (`GATE-03`)** | `APPROVED` | Línea base cerrada (`v0.4.0`): `SYSTEM-ARCHITECTURE.md`, `DATABASE-DESIGN.md`, `RBAC-MATRIX.md` (`DEC-012`, 0 `PENDING`), `API-CONTRACTS.md` (76 endpoints) y `SCREEN-INVENTORY.md` (20 pantallas `SCR-01..20`). |
| **Diseño UX/UI Crítico (`GATE-04A`)** | `APPROVED` | Sistema de diseño `DESIGN.md` (`v1.0.0`, `VIS-01` `APPROVED`) + 10 pantallas críticas (`SCR-01`, `03`, `04`, `05`, `14A`, `14B`, `15`, `18`, `19`, `20`) validadas visualmente `OK` en Stitch `5396965918396459445`. |
| **Diseño UX/UI Complementario (`GATE-04B`)** | `APPROVED` | 11 pantallas (`SCR-02`, `SCR-06`..`SCR-13`, `SCR-16`, `SCR-17`) validadas visualmente `OK` en Stitch `5396965918396459445`. Cobertura UX/UI cerrada: **21/21 pantallas aprobadas**. |
| **Fundación Técnica (`GATE-04C`)** | `IN_PROGRESS` *(04C.1 completado; 04C.2 pendiente)* | **`04C.1` completado:** Git `main`, monorepo `pnpm`, Docker `postgres:16-alpine` (`5432`), Prisma `6.19.3` (40 tablas + migración + seed Sutiaba idempotente + `verify-db.ts` `7/7 PASS`). **Pendiente `04C.2`:** esqueleto NestJS/Next.js, tokens CSS y suite base de pruebas. |
| **Impresión Operativa de Ubicaciones (`GATE-06`)** | `PENDING` *(Segunda Fase)* | `OQ-009` y `OQ-010` diferidas sin bloquear MVP. |
| **Pagos Electrónicos en Línea (`GATE-07`)** | `PENDING` *(Segunda Fase)* | `PROP-003` aprobada como principio futuro; `OQ-011`..`015` diferidas y sin proveedor seleccionado. |

---

## 4. Siguiente paso habilitado

1. Ejecutar **`GATE-04C.2`**: inicializar el esqueleto base de **`apps/api` (NestJS)** con `PrismaService`, `/health` y arquitectura modular, más **`apps/web` (Next.js App Router + Tailwind + tokens `DESIGN.md` + `shadcn/ui`)** y la suite base de pruebas (`Jest` / RBAC / aislamiento).
2. Tras verificar compilación, pruebas y criterios de salida, cerrar formalmente **`GATE-04C`** y **`GATE-04`** global para iniciar la **Ola 1 del MVP** (`iam`, `organization-settings` y `catalog`).
