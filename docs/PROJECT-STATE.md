# CGE — Estado Actual del Proyecto (Project State)

- **Estado del documento:** `APROBADO (Línea base GATE-01..GATE-04 + Ola 1 + DEC-013 + Ola 2A verificada)`
- **Versión:** `0.8.0`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/PROJECT-STATE.md`

---

## 1. Resumen ejecutivo del estado actual

- **Fase activa:** **Líneas base `GATE-01`, `GATE-02`, `GATE-03` y `GATE-04` (`04A`, `04B`, `04C`) aprobadas (`APPROVED`, `2026-12-15`)**, más **Ola 1 (1A + 1B)** y **`DEC-013 V2`** publicadas en `origin/main` (`0da5e9c`), y **Ola 2A** implementada y verificada localmente (pendiente de revisión/autorización para publicación y paso a Ola 2B).
- **Siguiente paso habilitado:** Revisión y autorización del responsable para publicar **Ola 2A** e iniciar **Ola 2B** rumbo a **`GATE-05`** — Pedidos (`OrdersModule`), Recepción rápida (`SCR-04`), Tablero de despacho (`SCR-05`), Detalle de pedido (`SCR-06`) y operación móvil del motorizado (`SCR-18..20`). *(`GATE-05` permanece estrictamente `PENDING`).*
- **Organización / Establecimiento objetivo del MVP:** Centro Gas Express — Establecimiento **Centro Gas Express Sutiaba** (`CONFIRMED`), bajo arquitectura de aislamiento total por establecimiento (`DEC-006`).
- **Stack tecnológico aprobado (`PROP-001`):** Next.js `15.5.29` + React `19.3.1` + TypeScript `5.9.3` + Tailwind CSS `4.3.5` (frontend), NestJS `11.2.12` + TypeScript (backend), PostgreSQL `16.15` (Docker local), Prisma `6.19.3` y Jest `29.7.0` en monolito modular con frontend y backend separados (`CONFIRMED / APPROVED`).
- **Estado del código fuente e infraestructura:** **Ola 1 (1A + 1B)** y **`DEC-013 V2`** publicadas (`0da5e9c`) + **Ola 2A implementada y verificada (`2026-12-16`)**: Prisma **41 tablas** (sin cambios de esquema ni migraciones nuevas), `verify-db.ts` `8/8 PASS`, `CustomersLocationsModule` completo (clientes, teléfonos 8 dígitos NI con advertencia de teléfono compartido, barrios, ubicaciones con dirección principal/referencias separadas, normalizador con diccionario cardinal Nicaragua, búsqueda `pg_trgm`/`unaccent` con umbrales dinámicos, fusión irreversible exclusiva de `GENERAL_ADMIN` protegida con `IdempotencyService` DEC-013 y auditoría), interfaces `SCR-07` (`/customers`) y `SCR-08` (`/locations`), `typecheck`/`lint`/`build` `0` errores, Jest API `117/117 PASS` (`10/10` suites) y Playwright `22/22 PASS` (`4/4` suites) sobre BD aislada. **Ola 2B (pedidos, recepción rápida, despacho y móvil) todavía NO iniciada.**
- **Estado de aprobaciones (Gates):** **`GATE-01` a `GATE-04` (`04A`, `04B`, `04C`) están `APPROVED`** (`2026-12-15`). **`GATE-05` a `GATE-07` permanecen estrictamente en `PENDING`** (ver [`GATES-REGISTRY.md`](./GATES-REGISTRY.md)). `DEC-013` está `CONFIRMED` (aprobación formal de Ramón Sosa, Responsable del proyecto, `2026-12-16`; commits `d080bd7`, `ffb9c16` y `0da5e9c` publicados y sincronizados en `origin/main`).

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
   - **División oficial de `GATE-04`:** `GATE-04A` (`APPROVED`, 10 pantallas críticas) → `GATE-04B` (`APPROVED`, 11 pantallas restantes; **21/21 pantallas aprobadas**) → `GATE-04C` (`APPROVED`, fundación técnica completa), sin renumerar `GATE-05`..`07`.
8. **Cierre formal de `GATE-04C` y `GATE-04` global (`APPROVED`, `2026-12-15`):**
   - **`04C.1`:** Git `main`, monorepo `pnpm`, `docker-compose.yml` (`postgres:16-alpine` puerto `5432`), `apps/api/prisma/schema.prisma` (40 tablas), migración `20261215230806_init_cge_mvp` (`pg_trgm`, `unaccent`, `CHECK`, GIN, 5 índices parciales), `seed.ts` idempotente y `verify-db.ts` (`7/7 PASS`).
   - **`04C.2`:** `apps/api` NestJS `11.2.12` (`PrismaModule`, `HealthModule`, `IamModule`, `AuditModule`, guards JWT/`must_change_password`/Roles/Permissions/EstablishmentContext, `GlobalExceptionFilter` y 8 módulos placeholder) + `apps/web` Next.js `15.5.29` (tokens `DESIGN.md` `#F7F7F5`/`#1B4965`/`#0F2130`, 3 fuentes, 6 primitivos `shadcn/ui`, `SCR-01`, `SCR-02`, `/dashboard` y `/driver`). Verificado con `typecheck`/`lint`/`build` en verde, Jest `13/13 PASS` y humo real en puerto `3001`.
9. **Ola 1 cerrada en código (`2026-12-15`/`2026-12-16`):** `1A.1` shell responsive, `1A.2` IAM/Auditoría API, `1A.3` `/users` y `/audit`, `1B.1`/`1B.1b` `organization-settings` y `catalog` API, `1B.2` `/settings` (`SCR-17`) y `/catalog` (`SCR-09`). Todos verificados con `typecheck`, `lint`, `build`, Jest y Playwright en BD aislada.
10. **DEC-013 - Idempotencia persistente y transaccional en PostgreSQL (`2026-12-16`):** nueva tabla técnica `idempotency_keys` (41.ª tabla), enum `IdempotencyStatus`, migración aditiva `20261216152240_add_idempotency_keys_dec_013` (con `CHECK` de integridad y FK compuesta a `user_establishments`), `IdempotencyModule`/`IdempotencyService` en `apps/api/src/infrastructure/idempotency/`, migración de IAM (`POST /users`, `POST /users/:id/reset-password`) desde la reserva en memoria hacia PostgreSQL, sanitización por lista blanca (`temporaryPassword: null` persistido), hash canónico versionado (`IDEMPOTENCY_HASH_VERSION`), conflicto `P2034` controlado y pruebas unitarias + E2E de concurrencia, `lock_token`, recuperación, expiración/reutilización, respuesta HTTP perdida, atomicidad, aislamiento, FK compuesta física y purga. `schema.prisma` y `verify-db.ts` actualizados a 41 tablas; seed original intacto.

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
| **Fundación Técnica (`GATE-04C`)** | `APPROVED` | `04C.1` (Docker Postgres 16 + Prisma + seed + `verify-db`) + `04C.2` (NestJS API + Next.js Web `DESIGN.md` + `typecheck`/`lint`/`build` + Jest + humo `200`). **`GATE-04` global `APPROVED`.** |
| **Ola 1 (1A + 1B)** | `IMPLEMENTADA Y PUBLICADA` | IAM/Usuarios/Auditoría (`/users`, `/audit`), Configuraciones (`/settings`) y Catálogo (`/catalog`) operativos y publicados en `origin/main`; Playwright 18/18 y Jest API 104/104 verificados tras `DEC-013`. |
| **Infraestructura de Idempotencia (`DEC-013`)** | `CONFIRMED` (`2026-12-16`, Ramón Sosa) — publicada (`0da5e9c`) | 41 tablas (`idempotency_keys`), `IdempotencyModule`/`IdempotencyService` persistentes, IAM migrado sin reserva en memoria, pruebas de concurrencia/seguridad/recuperación. |
| **Ola 2A — Clientes, Teléfonos, Barrios y Ubicaciones (`PROP-OQ-006`)** | `IMPLEMENTADA Y VERIFICADA (LOCAL)` | `CustomersLocationsModule` + `SCR-07` (`/customers`) + `SCR-08` (`/locations`) verificados con `typecheck`/`lint`/`build`, `db:verify` `8/8`, Jest API `117/117` y Playwright `22/22` sobre BD aislada. Pendiente autorización para `git push`. |
| **Implementación MVP — Olas 2B a 4 (`GATE-05`)** | `PENDING` *(Siguiente: Ola 2B)* | **Ola 2B** (Pedidos, Recepción rápida `SCR-04`, Despacho `SCR-05`/`SCR-06`, Móvil `SCR-18..20`), **Ola 3** y **Ola 4** no iniciadas. `GATE-05` permanece estrictamente `PENDING`. |
| **Impresión Operativa de Ubicaciones (`GATE-06`)** | `PENDING` *(Segunda Fase)* | `OQ-009` y `OQ-010` diferidas sin bloquear MVP. |
| **Pagos Electrónicos en Línea (`GATE-07`)** | `PENDING` *(Segunda Fase)* | `PROP-003` aprobada como principio futuro; `OQ-011`..`015` diferidas y sin proveedor seleccionado. |

---

## 4. Siguiente paso habilitado

1. Revisar y aprobar los commits locales de **Ola 2A** y autorizar explícitamente su publicación en `origin/main`.
2. Iniciar la **Ola 2B del MVP** rumbo a **`GATE-05`**: implementar `OrdersModule` + despacho de `DispatchCommissionsModule` y las vistas `SCR-04` (`/orders/new`), `SCR-05` (`/orders`), `SCR-06` (`/orders/[id]`) y operación móvil (`SCR-18..20`). `GATE-05` permanece `PENDING` hasta completar Olas 2B–4 y UAT en Sutiaba.
