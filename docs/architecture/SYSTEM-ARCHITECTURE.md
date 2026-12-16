# CGE — Arquitectura del Sistema (System Architecture)

- **Estado del documento:** `APROBADO (Línea base GATE-03)`
- **Versión:** `1.1.0`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/architecture/SYSTEM-ARCHITECTURE.md`
- **Línea base normativa:** `docs/` `v0.5.0` (`GATE-01`, `GATE-02` y `GATE-03` `APPROVED`; `PROP-001`, `PROP-002`, `PROP-003`, `PROP-OQ-004`, `PROP-OQ-006` y `DEC-012` aprobadas; `DEC-013` implementada con aprobación formal pendiente).

---

## 1. Propósito y gobernanza

Este documento establece la arquitectura lógica, modular, de despliegue y de portabilidad de **Centro Gas Express (CGE)** para su despliegue inicial en **Centro Gas Express Sutiaba**, preparada estructuralmente para múltiples establecimientos independientes (`DEC-001`, `DEC-006`).

- **Documentos hermanos de `GATE-03`:**
  - Diseño lógico de base de datos: [`DATABASE-DESIGN.md`](./DATABASE-DESIGN.md).
  - Matriz de control de acceso RBAC y seguridad: [`RBAC-MATRIX.md`](../security/RBAC-MATRIX.md).
  - Contratos de API REST: [`API-CONTRACTS.md`](./API-CONTRACTS.md).
  - Inventario de pantallas para Stitch: [`SCREEN-INVENTORY.md`](../ux-ui/SCREEN-INVENTORY.md).
- **Estado de compuerta (`GATE-03`):** Aprobado formalmente el `2026-12-15` en [`GATES-REGISTRY.md`](../GATES-REGISTRY.md). Habilita iniciar `GATE-04` (diseño UX/UI en Stitch y fundación técnica del monorepo/Prisma/Docker).

---

## 2. Visión arquitectónica y monolito modular (`CONFIRMED` — `PROP-001`)

### 2.1. Justificación del monolito modular frente a microservicios
- **Consistencia transaccional ACID obligatoria (`RNF-DAT-02`):** En CGE, una entrega confirmada impacta en una sola unidad atómica el pedido, la entrega, la custodia del motorizado, el Kardex dual (`FULL`/`EMPTY`/`DAMAGED_LEAK`), el devengo de comisiones (`PROP-OQ-004`) y el registro financiero. Un monolito modular sobre una única base de datos PostgreSQL garantiza transacciones ACID locales sin la fragilidad de sagas distribuidas.
- **Tamaño real de operación:** El despliegue inicial atiende a un establecimiento (<10 usuarios concurrentes entre `Administrador General`, `Contabilidad` y `Motorizado`). Los microservicios introducirían latencia de red, sobrecosto operativo de VPS y complejidad de despliegue sin beneficio práctico.
- **Evolución ordenada:** Los módulos internos mantienen fronteras explícitas de servicio y propiedad de tablas; si en el futuro un subsistema (p. ej. integraciones de Fase 2 o motor pesado de PDF) necesitara escalar por separado, su frontera modular ya existe.

### 2.2. Separación Frontend / Backend y estructura de monorepo (`PROPOSED` para layout físico)
El sistema separa estrictamente la capa de presentación del núcleo de negocio (`PROP-001`):

```text
apps/
├── web/          # Frontend Next.js + React + TypeScript + Tailwind CSS + shadcn/ui
└── api/          # Backend NestJS + TypeScript + Prisma (Monolito Modular)
packages/         # [PROPOSED] Tipos compartidos ligeros o contratos DTO/enums (sin lógica de BD)
prisma/           # [Alternativa dentro de apps/api/prisma/] Única fuente de verdad del esquema
docker/           # Configuración Docker Compose por ambiente (post GATE-03)
```

> **Estado de la estructura física de carpetas (`PROPOSED`):** La separación `apps/web` y `apps/api` (y la ubicación final de `prisma/` dentro de `apps/api/prisma/` o raíz) se congelará al aprobar `GATE-03`.

### 2.3. Reglas de cohesión y comunicación interna entre módulos (`CONFIRMED` / `PROPOSED`)
1. **Propiedad exclusiva de tablas (`PROPOSED`):** Cada módulo de dominio es dueño exclusivo de escribir en sus tablas (ver Sección 4 y [`DATABASE-DESIGN.md`](./DATABASE-DESIGN.md)). Ningún módulo puede ejecutar `INSERT`/`UPDATE` directo sobre tablas de otro módulo.
2. **Comunicación vía servicios exportados (`PROPOSED`):** Cuando un módulo necesita consultar o mutar otro dominio (p. ej. `dispatch-commissions` invocando a `inventory-purchasing` al confirmar una entrega), lo hace a través de un servicio público del módulo destino, aceptando un cliente transaccional opcional (`tx?: Prisma.TransactionClient`) para participar en la misma transacción ACID.
3. **Prohibición de dependencias circulares:** Las dependencias entre módulos deben formar un grafo acíclico dirigido (DAG): `organization-settings` y `iam` en la base; `catalog` y `customers-locations` en capa de maestros; `orders`, `inventory-purchasing`, `dispatch-commissions` y `cash-payments` en capa operativa; `reports` en capa de lectura agregada; `audit` como servicio transversal.

---

## 3. Arquitectura del Frontend (`apps/web`)

### 3.1. Stack y principios (`CONFIRMED` — `PROP-001`)
- **Tecnologías:** Next.js (App Router), React, TypeScript (`strict: true`), Tailwind CSS y `shadcn/ui`.
- **Idioma MVP:** Español operativo directo, sin exigir `next-intl` ni duplicidad bilingüe en el MVP (sin impedir añadir i18n en el futuro si se aprobara).
- **Sin librerías innecesarias:** Cualquier librería adicional (p. ej. gestor de formularios o cliente de caché como `react-hook-form`, `zod`, `@tanstack/react-query`) queda `PROPOSED` y sujeta a justificación concreta antes de instalar dependencias tras `GATE-03`.

### 3.2. Organización conceptual y experiencias por rol (`CONFIRMED` — `DEC-008`)
El frontend separa la experiencia en dos superficies ergonómicas sobre la misma aplicación `Next.js`:
1. **Backoffice Operativo y Administrativo (`1280px–1440px` y tablet `768px`):**
   - Para **`Administrador General`**: acceso completo a dashboard, pedidos, clientes/ubicaciones (incluyendo fusión), catálogos maestros, compras/Kardex, motorizados/comisiones/liquidaciones, caja multimoneda, los 10 reportes CSV/PDF, gestión total de usuarios y **Configuraciones** (`RF-CFG-01..02`).
   - Para **`Contabilidad`**: recepción rápida de pedidos con sugerencia manual de coincidencias de ubicación (`PROP-OQ-006`), alta/edición de clientes y ubicaciones, aprobación y asignación de pedidos, operación de caja y cierres físicos, alta exclusiva de usuarios `Motorizado` y reportes autorizados (sin acceso visual ni funcional a catálogos maestros ni Configuraciones).
2. **Interfaz Móvil Operativa (`375px–390px`, mobile-first):**
   - Para **`Motorizado`**: bandeja limpia de sus pedidos asignados, detalle con dirección principal y referencias separadas, botones táctiles amplios (≥ 44px) para transiciones `En camino` → `Entregado` / `Incidencia`, y vista de su historial/conteo propio con duración registrada.

### 3.3. Sesiones, autorización en cliente y consumo de API (`PROPOSED` / `CONFIRMED`)
- **Comunicación con `apps/api` (`PROPOSED`):** Cliente HTTP tipado centralizado consumiendo endpoints REST JSON de NestJS. Las descargas de reportes CSV y PDF se solicitan como respuestas binarias (`Blob`/stream) directamente desde el backend para preservar RBAC y codificación exacta.
- **Sesión JWT (`PROPOSED`):** `Access Token` de corta duración y `Refresh Token` en cookie `HttpOnly`, `Secure` (en HTTPS), `SameSite=Lax` para mitigar XSS, evitando almacenar secretos persistentes en `localStorage`.
- **Protección de rutas como complemento (`CONFIRMED` — `RNF-SEG-01`):** El middleware/layout de Next.js redirige usuarios no autenticados y oculta menús fuera del rol para mejorar UX, pero **nunca sustituye la autorización obligatoria en los guards de NestJS**.
- **Validación de formularios y manejo de errores (`CONFIRMED` — `RNF-DAT-05`):** Los formularios validan tipos y bloquean valores numéricos negativos donde carecen de sentido comercial (precios, cantidades, montos de cobro, porcentajes, tipo de cambio), mostrando mensajes claros en español a partir del contrato estándar de errores del backend (a detallarse en Pasada 3B).

---

## 4. Arquitectura del Backend (`apps/api`)

### 4.1. Mapa cohesionado de módulos NestJS (10 módulos MVP + 1 reserva Fase 2 + infraestructura transversal)
En lugar de crear un módulo por tabla, el backend se organiza en **10 módulos cohesionados de dominio** que cubren los 13 dominios funcionales de [`SCOPE.md`](../SCOPE.md) §2.1, más la infraestructura transversal de idempotencia `DEC-013`:

| # | Módulo NestJS | Responsabilidad de negocio | Requisitos cubiertos | Tablas propietarias ([`DATABASE-DESIGN.md`](./DATABASE-DESIGN.md)) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **`iam`** | Autenticación JWT, rotación/revocación de sesiones, gestión de usuarios, roles (3 oficiales) y guarda anti-escalamiento. | `RF-USR-01..04`, `RNF-SEG-01..03` | `users`, `user_establishments`, `refresh_tokens` |
| 2 | **`organization-settings`** | Organización, establecimientos (Sutiaba inicial + multi-sede) y **Módulo de Configuraciones** exclusivo del Admin (comisiones, reparto, tipo de cambio, umbrales). | `RF-ORG-01..03`, `RF-CFG-01..02`, `RNF-ARQ-01`, `RNF-DAT-04` | `organizations`, `establishments`, `establishment_settings`, `commission_rules`, `exchange_rates` |
| 3 | **`customers-locations`** | Cartera de clientes, teléfonos normalizados (8 dígitos NI), barrios/sectores, ubicaciones separadas, relación N:M, motor de sugerencias con diccionario cardinal y fusión exclusiva Admin. | `RF-CLI-01..02`, `RF-LOC-01..03`, `RNF-DAT-01` | `customers`, `customer_phones`, `neighborhoods`, `locations`, `customer_locations` |
| 4 | **`catalog`** | Categorías, marcas (con color), tamaños/presentaciones, productos (bandera comisionable y retorno de vacío) e historial de precios. | `RF-CAT-01..02`, `RNF-DAT-04..05` | `product_categories`, `brands`, `product_sizes`, `products`, `product_prices` |
| 5 | **`orders`** | Creación, aprobación, ciclo de vida del pedido, *snapshots* de dirección y precio, historial de estados y conversión operativa a venta efectiva. | `RF-PED-01..02`, `RNF-DAT-02`, `RNF-DAT-04` | `orders`, `order_items`, `order_status_history` |
| 6 | **`inventory-purchasing`** | Proveedores, compras/recepción de cilindros llenos, saldos por condición (`FULL`, `EMPTY`, `DAMAGED_LEAK`, `STANDARD`), Kardex inmutable y custodia física del motorizado. | `RF-INV-01..04`, `RF-COM-01..02`, `RNF-DAT-02..03` | `suppliers`, `purchases`, `purchase_items`, `inventory_balances`, `inventory_movements`, `driver_custody_balances`, `driver_custody_movements` |
| 7 | **`dispatch-commissions`** | Padrón de motorizados, despachos, entregas con medición dual de duración (`Asignado→Entregado`, `En camino→Entregado`), participantes (1–2), devengo de comisiones (`PROP-OQ-004`), liquidaciones y ajustes auditados. | `RF-MOT-01..03`, `RF-LIQ-01..03`, `RNF-DAT-02..05` | `drivers`, `deliveries`, `delivery_participants`, `commission_entries`, `commission_settlements`, `commission_adjustments` |
| 8 | **`cash-payments`** | Cajas, apertura/cierre con arqueo físico separado (`C$`, `USD`, vouchers débito POS + consolidado `C$`), registro de pagos multimoneda con *snapshot* de tipo de cambio, vuelto en `C$` y liquidación de efectivo de motorizados. | `RF-CAJ-01..03`, `RNF-DAT-02`, `RNF-DAT-04..05`, `RNF-PCI-01` | `cash_registers`, `cash_sessions`, `payments`, `cash_movements`, `driver_cash_settlements` |
| 9 | **`reports`** | Dashboard operativo y los 10 reportes tabulares del MVP con generación en servidor de **CSV** (`UTF-8 BOM`, `,`, `DD/MM/AAAA`, RFC 4180, anti CSV Injection) y **PDF** (logotipo inicial CGE). | `RF-DSH-01`, `RF-REP-01..07`, `RNF-EXP-01..02` | Solo lectura agregada (aislada por `establishment_id`); registra auditoría de exportación en `audit_logs` |
| 10 | **`audit`** | Servicio transversal para escritura inmutable y consulta administrativa de `audit_logs` (usuarios, Configuraciones, fusiones, decisiones de coincidencia, ajustes, exportaciones). | `RNF-AUD-01`, `RNF-DAT-03` | `audit_logs` |
| 11 | **`IdempotencyModule`** *(infraestructura transversal, `DEC-013`)* | `IdempotencyService`: validación de claves, canonización, SHA-256, reserva persistente, replay/conflicto, recuperación de locks, transacción de negocio+auditoría+resultado, sanitización y purga. | Transversal a mutaciones críticas (`RNF-DAT-02`, `RNF-DAT-04`) | `idempotency_keys` |
| *(Reserva)* | **`integrations`** *(OUT OF SCOPE MVP)* | Frontera futura para pagos en línea bajo máquina de estados `PROP-003` (`GATE-07`), impresión operativa (`GATE-06`), WhatsApp/n8n y voz. | `RF-IMP-01..06`, `RF-PAG-01..08`, `RNF-PCI-02..03` | *(Sin tablas en el MVP)* |

### 4.2. Capas internas, validación, errores y pipeline de petición (`PROPOSED`)
Cada petición HTTP atraviesa una cadena uniforme en NestJS:
1. **`JwtAuthGuard`:** Verifica firma, expiración y que el usuario exista y siga activo (`is_active = true`).
2. **`EstablishmentContextGuard` (`RNF-SEG-02`):** Valida el `establishment_id` operativo contra los establecimientos asignados al usuario en `user_establishments` (en Sutiaba MVP resuelve al establecimiento autorizado; en multi-sede impide fuga transversal incluso manipulando parámetros).
3. **`RolesAndPermissionsGuard` (`RNF-SEG-01`, `RNF-SEG-03`):** Contrasta el permiso requerido por el endpoint contra la matriz definida en [`RBAC-MATRIX.md`](../security/RBAC-MATRIX.md).
4. **`ValidationPipe` global:** Configurado con `whitelist: true`, `forbidNonWhitelisted: true` y `transform: true`. Los DTOs comerciales rechazan negativos (`@Min(0)` / `@IsPositive()`); los DTOs de notas de ajuste de comisión o movimientos correctivos autorizados son explícitos y separados (`RNF-DAT-05`).
5. **Controller fino → Service de aplicación → Capa Prisma:** Los controllers no contienen lógica de negocio ni acceso a Prisma; delegan al service del módulo.
5.1. **`IdempotencyKeyGuard` (`DEC-013`):** Guard global que solo actúa cuando un endpoint declara `@RequireIdempotencyKey()`; valida presencia y formato de `Idempotency-Key` (`400` si falta o es inválida). Los endpoints IAM conservan su política contractual actual.
6. **`GlobalExceptionFilter`:** Normaliza errores de dominio, validación, autorización (`401`/`403`), conflicto de concurrencia (`409`, incluye `Retry-After: 1` para idempotencia en progreso) y violaciones Prisma (`P2002`, `P2003`, `P2025`) a un formato JSON uniforme sin filtrar trazas internas ni SQL crudo.

### 4.3. Transacciones ACID, concurrencia e idempotencia (`CONFIRMED` objetivo / mecanismos `PROPOSED`)
Para garantizar consistencia física y financiera ante peticiones concurrentes o reintentos de red:
- **Bloqueo pesimista en inventario y custodia (`SELECT ... FOR UPDATE`):** Toda mutación que afecte `inventory_balances` o `driver_custody_balances` (compra, despacho a motorizado, entrega, devolución, reemplazo `DAMAGED_LEAK` o ajuste) se ejecuta dentro de `prisma.$transaction()` bloqueando las filas involucradas en orden determinístico por `(establishment_id, product_id, stock_condition)` para evitar *deadlocks* e impedir saldos negativos (`CHECK (quantity >= 0)`).
- **Separación Despacho ≠ Venta:** Despachar cilindros a un motorizado mueve stock del almacén del establecimiento a la custodia del motorizado (`driver_custody_balances`), pero **no genera venta ni comisión**. Solo la confirmación de entrega (`deliveries.status = 'DELIVERED'`) liquida la custodia, registra el retorno del vacío (en modalidad `EXCHANGE`), consolida la venta del pedido y devenga la comisión atómicamente.
- **Idempotencia de comisiones:** La tabla `commission_entries` impone `UNIQUE (delivery_id, driver_id)` y el servicio verifica dentro de la transacción que la entrega no haya sido marcada previamente como `DELIVERED`, evitando doble devengo ante reintentos desde la vista móvil del `Motorizado`.
- **Unicidad de sesión de caja abierta:** Un índice único parcial en PostgreSQL (`UNIQUE (establishment_id, cash_register_id) WHERE status = 'OPEN'`) impide abrir dos sesiones simultáneas o ejecutar doble cierre de la misma sesión (controlado además con `SELECT ... FOR UPDATE` sobre `cash_sessions`).
- **Idempotencia persistente `DEC-013` (`IdempotencyModule` + `IdempotencyService`):**
  - **PostgreSQL como única fuente de verdad:** sin Redis, sin `Map` ni estado en memoria; las claves sobreviven reinicios de la API.
  - **Separación reserva/ejecución:** la reserva atómica persiste una fila `IN_PROGRESS` con `lock_token` UUID nuevo, `locked_until = now + IDEMPOTENCY_LOCK_TTL_MS` y `expires_at = now + IDEMPOTENCY_TTL_HOURS`. La recuperación de una reserva vencida o huérfana bloquea la fila (`SELECT … FOR UPDATE`), reevalúa estado y genera un `lock_token` nuevo. Si `expires_at <= now` (retención vencida), la fila puede reutilizarse como nueva reserva actualizando `request_hash`, `lock_token` y TTL; dentro de la retención el payload debe coincidir.
  - **Protección de propiedad:** la ejecución del negocio abre una transacción Prisma, bloquea la fila de idempotencia con `FOR UPDATE`, valida `status = IN_PROGRESS` y la coincidencia exacta de `lock_token`, y recién entonces ejecuta el callback con el cliente transaccional `tx`. Un propietario antiguo no puede ejecutar ni confirmar tras perder la reserva.
  - **Atomicidad:** negocio + auditoría (`AuditService.record(input, tx)`) + sanitización + actualización a `COMPLETED` (respuesta y `resource_type`/`resource_id`) se confirman en la misma transacción. Si falla auditoría o la actualización a `COMPLETED`, todo se revierte y la reserva propia se libera condicionalmente.
  - **Hash canónico versionado:** `IdempotencyService` calcula SHA-256 sobre un sobre con `IDEMPOTENCY_HASH_VERSION`, `operationKey`, método HTTP, payload canónico con codificación etiquetada por tipo (sin colisiones `Date`/`Decimal`/`bigint` frente a objetos planos), parámetros de ruta y consulta. El ámbito sede/actor/operación/clave se refuerza con el índice único.
  - **Conflictos y resultado incierto:** `P2034` se traduce a `409 IDEMPOTENCY_CONCURRENCY_CONFLICT` sin reintentar automáticamente el callback; la limpieza de la reserva propia es condicional (`id`, `lock_token`, `status = IN_PROGRESS`), por lo que si el COMMIT ya se confirmó la fila permanece `COMPLETED` y el siguiente intento recibe replay.
  - **Sanitización obligatoria por operación:** listas blancas explícitas antes de persistir `response_body`; jamás se almacenan contraseñas temporales, hashes, JWT, cookies ni secretos. El `request_hash` tampoco incluye la contraseña temporal explícita opcional.
  - **Purga:** `purgeExpired(batchLimit)` por lotes con `FOR UPDATE SKIP LOCKED`; ejecución automática de mantenimiento diferida a una fase posterior.

### 4.4. Estrategia de exportación CSV y PDF (`CONFIRMED` — `PROP-002`, `DEC-011`)
- Todo reporte se genera exclusivamente en el módulo `reports` del backend `NestJS` (TypeScript), aplicando el mismo guard RBAC y filtro de `establishment_id` que la vista en pantalla (`CA-REP-01..07`).
- **CSV:** Serializador RFC 4180 anteponiendo BOM UTF-8 (`0xEF 0xBB 0xBF`), separador `,`, fechas `DD/MM/AAAA`, monedas `C$`/`USD` y neutralización de prefijos peligrosos (`=`, `+`, `-`, `@`) contra CSV Injection.
- **PDF:** Motor en TypeScript (ej. `PDFKit` o plantilla HTML-to-PDF — selección de librería específica `PROPOSED` para confirmar antes de instalar dependencias en Fase de implementación) con fuentes UTF-8 embebidas, logotipo inicial de Centro Gas Express, filtros aplicados y paginación `Página X de Y`, sin inventar datos fiscales.

---

## 5. Estrategia de PostgreSQL portátil (3 ambientes) (`CONFIRMED` / `PROPOSED`)

El sistema está diseñado para moverse limpiamente entre tres ambientes sin reescribir lógica de negocio:

| Dimensión | 1. Desarrollo Local | 2. Staging / Demo Remota (Opcional) | 3. Producción Definitiva |
| :--- | :--- | :--- | :--- |
| **PostgreSQL** | Contenedor oficial `postgres` en `Docker Compose` local. | **Supabase exclusivamente como PostgreSQL administrado estándar** *(opcional; también puede ser PostgreSQL en contenedor/VPS de pruebas)*. | Contenedor `postgres` en **VPS propio** con volumen persistente y respaldos externos. |
| **Frontend / Backend** | `Next.js` y `NestJS` locales o en `Docker Compose`. | `Next.js` y `NestJS` desplegados de forma independiente apuntando al PostgreSQL remoto por cadena estándar. *(Nota: evitar capas gratuitas que prohíban uso comercial, p. ej. Vercel Hobby, para operación real).* | Contenedores independientes `web` (`Next.js`) y `api` (`NestJS`) orquestados con `Docker Compose` en el VPS. |
| **Migraciones / Esquema** | `prisma migrate dev` sobre `prisma/schema.prisma`. | `prisma migrate deploy` usando conexión directa (`DIRECT_URL`). **Prohibido alterar DDL desde el panel o MCP de Supabase.** | `prisma migrate deploy` controlado en ventana de despliegue tras backup verificado. |
| **Uso de MCP Supabase** | No aplica. | Limitado estrictamente a **lectura, inspección y diagnóstico**; nunca mutaciones de esquema ni acceso productivo. | No aplica. |
| **Seguridad de red y backups** | Red local Docker; datos de prueba (*seeds*) independientes. | TLS obligatorio en conexión a PostgreSQL; datos ficticios/anonimizados (nunca datos reales sensibles sin protección). | Reverse proxy (ej. Nginx/Caddy) con HTTPS/TLS automático, firewall mínimo (puerto PostgreSQL cerrado al exterior) y backups externos cifrados diarios (`pg_dump` + prueba periódica de restauración). |

---

## 6. Reglas obligatorias y limitaciones reales de portabilidad

### 6.1. Diez reglas obligatorias de desacoplamiento (`CONFIRMED`)
1. **No utilizar `Supabase Auth` ni referenciar `auth.users`.**
2. **No instalar ni utilizar el SDK de Supabase (`@supabase/supabase-js`) como dependencia funcional.**
3. **No depender de `Supabase Storage`, `Realtime`, `Edge Functions` ni políticas RLS dependientes de funciones propias de Supabase (`auth.uid()`).**
4. **La autenticación (JWT) y la autorización (RBAC) pertenecen exclusivamente a `NestJS`.**
5. **Utilizar PostgreSQL estándar** y el esquema de aplicación (`public` o esquema estándar definido por el proyecto) sin objetos propietarios del proveedor.
6. **`prisma/schema.prisma` es la única fuente de verdad del esquema.**
7. **Todo cambio estructural se realiza exclusivamente mediante migraciones versionadas de Prisma.**
8. **Prohibido crear, alterar o eliminar tablas/columnas desde MCP o consola SQL** sin reflejarlo en Prisma y su migración correspondiente.
9. **Cero dependencias de proveedor dentro del modelo de dominio o lógica de negocio.**
10. **Cambio de proveedor portable:** Migrar de Staging a VPS implica aprovisionar PostgreSQL estándar, configurar variables de conexión, restaurar dump lógico o ejecutar `prisma migrate deploy` y validar extensiones/collations.

### 6.2. Limitaciones reales de portabilidad (análisis honesto)
Cambiar de proveedor PostgreSQL es **controlado y predecible, pero no de complejidad cero**. Deben considerarse estas diferencias reales:
- **Versiones menores/mayores de PostgreSQL:** Fijar la misma versión mayor de PostgreSQL (ej. PostgreSQL 16 o 17, a fijar al iniciar `apps/api`) entre Docker local, staging y VPS para evitar diferencias en planificador de consultas o sintaxis de `pg_dump`/`pg_restore`.
- **Extensiones (`pg_trgm`, `unaccent`):** Su disponibilidad y esquema de instalación (p. ej. Supabase suele instalar extensiones en el esquema `extensions` en lugar de `public`) exigen revisar `search_path` o crear las extensiones de forma portable dentro de una migración Prisma controlada.
- **Collations y ordenamiento en español:** Las imágenes Alpine/Debian de Docker y los servicios administrados pueden diferir en versión de `glibc`/ICU; los dumps lógicos (`pg_dump` → `pg_restore`) y reindexado al migrar evitan corrupción de índices B-Tree/GIN.
- **Connection pooling (`PgBouncer` / `Supavisor`):** El pooling en modo *transaction* impide características de sesión persistente (como *prepared statements* por defecto o *advisory locks* de sesión), lo que exige separar `DATABASE_URL` (runtime/pooling) de `DIRECT_URL` (migraciones) y validar el parámetro de compatibilidad del pooler.

---

## 7. Gestión de conexiones Prisma y extensiones PostgreSQL

### 7.1. Estrategia de variables de conexión (`PROPOSED`)
- **`DATABASE_URL`:** Cadena de conexión utilizada por el runtime de `NestJS` (en local/VPS apunta directo a `postgres` o a un pooler propio si se agrega; en staging con Supabase apunta al pooler de transacciones con TLS obligatorio).
- **`DIRECT_URL`:** Cadena de conexión directa sin pooler, reservada exclusivamente para ejecutar migraciones de Prisma (`prisma migrate deploy` / `migrate dev`) y tareas administrativas controladas.
- **Verificación de sintaxis de Prisma:** La sintaxis exacta para declarar `url`/`directUrl` (en `schema.prisma` vs. `prisma.config.ts` según la versión mayor vigente de Prisma — p. ej. Prisma 6 vs. Prisma 7) se verificará contra la documentación oficial de la versión instalada **al inicializar el repositorio tras aprobar `GATE-03`**.
- **Gestión de secretos:** Variables separadas por ambiente (`.env.example` versionado sin secretos; `.env` reales fuera de Git y gestionados de forma segura en el VPS).

### 7.2. Evaluación de extensiones `pg_trgm` y `unaccent` (`PROPOSED`)
En `GATE-02` se aprobó `PROP-OQ-006` (búsqueda difusa de dirección + referencias + diccionario cardinal local *abajo ↔ oeste*, *arriba ↔ este*, con confirmación manual obligatoria y umbrales configurables):
- **`pg_trgm` (trigramas):** Permite índices GIN/GiST y cálculo eficiente de similitud textual (`similarity()`) directamente en PostgreSQL para puntuar coincidencias `PROBABLE` / `SUGERIDA` dentro de cada establecimiento.
- **`unaccent`:** Remueve tildes/diacríticos en consultas SQL; sin embargo, como CGE ya persiste columnas normalizadas en aplicación (`normalized_primary_address`, `normalized_references`) donde además se expanden abreviaturas (`cdra` → `cuadra`) y el diccionario cardinal nicaragüense, **`unaccent` es opcional** si la normalización se ejecuta determinísticamente en TypeScript antes de persistir y consultar.
- **Portabilidad y respaldo:** Ambas extensiones vienen incluidas en `postgresql-contrib` de las imágenes oficiales de Docker y están soportadas en Supabase y VPS. Si en algún entorno restringido no estuvieran habilitadas, el servicio de `customers-locations` puede operar con búsqueda acotada por `establishment_id` + `neighborhood_id` + similitud calculada en capa de aplicación (estrategia de degradación limpia). Su habilitación formal quedará registrada en una migración Prisma controlada tras aprobar `GATE-03`.

---

## 8. Seguridad, auditoría, observabilidad y tiempo real

- **Autenticación y sesiones (`CONFIRMED` / `PROPOSED`):** Contraseñas hasheadas con `argon2id` (o `bcrypt` con factor de costo ≥ 12), tokens JWT firmados con secretos rotables, `refresh_tokens` persistidos (hash del token) para permitir revocación inmediata ante desactivación de usuario o cambio de rol (`RBAC-MATRIX.md` §5).
- **Auditoría inmutable (`RNF-AUD-01`, `RNF-DAT-03`):** Registro append-only en `audit_logs` para login fallido/exitoso relevante, creación/edición/desactivación/reseteo de usuarios, cambios en Configuraciones, fusión de ubicaciones, decisiones de coincidencia, ajustes de inventario/comisión, cierre de caja y exportaciones CSV/PDF.
- **Observabilidad (`PROPOSED`):** Logs estructurados en JSON con `request_id`, `user_id`, `role`, `establishment_id`, duración y código HTTP, redactando automáticamente cabeceras `Authorization`, contraseñas y cualquier campo sensible. Endpoint `/health` para monitoreo de contenedores Docker.
- **Actualización de estado sin WebSockets obligatorios (`PROPOSED`):** Para el volumen del MVP (<10 usuarios por establecimiento), refresco controlado en cliente (polling ligero o revalidación al enfocar ventana/acción) cubre la operación entre recepción y motorizados sin añadir infraestructura WebSocket ni acoplamiento a Realtime de terceros.

---

## 9. Diagrama arquitectónico

```mermaid
flowchart TB
    subgraph Clients["Clientes MVP (Navegador Web / Móvil)"]
        AdminUI["Administrador General / Contabilidad\nBackoffice Desktop & Tablet"]
        DriverUI["Motorizado\nVista Móvil 375px"]
    end

    subgraph FutureChannels["Integraciones Futuras (Fase 2 — OUT OF SCOPE MVP)"]
        WA["WhatsApp / n8n\n(Futuro vía API)"]
        Voice["Agente de Voz\n(Futuro vía API)"]
        PayGW["Pasarela de Pagos NI\n(Futuro GATE-07 / PROP-003)"]
    end

    subgraph WebApp["Frontend — apps/web (Next.js + React + TS)"]
        NextUI["App Router + Tailwind + shadcn/ui\nValidación UX + Cliente REST Tipado"]
    end

    subgraph ApiApp["Backend Monolito Modular — apps/api (NestJS + TS)"]
        Guards["Pipeline Seguridad\nJWT + EstablishmentGuard + RBAC + ValidationPipe"]
        subgraph CoreModules["Módulos de Dominio MVP"]
            IAM["iam"]
            OrgCfg["organization-settings\n(Configuraciones RF-CFG)"]
            CustLoc["customers-locations\n(PROP-OQ-006)"]
            Cat["catalog"]
            Ord["orders"]
            InvPur["inventory-purchasing\n(Kardex Dual + Custodia)"]
            DispCom["dispatch-commissions\n(Duración + PROP-OQ-004)"]
            CashPay["cash-payments\n(C$ / USD / Débito POS)"]
            Rep["reports\n(CSV UTF-8 BOM + PDF)"]
            Aud["audit"]
        end
        IntBound["integrations\n(Frontera reservada Fase 2)"]
        Prisma["Prisma ORM\n(Única fuente de verdad + ACID)"]
    end

    subgraph DataEnvs["PostgreSQL Portátil (Mismo Esquema Prisma)"]
        LocalDB["Desarrollo Local\nDocker Compose PostgreSQL"]
        StagingDB["Staging / Demo Opcional\nSupabase solo PostgreSQL\n(Sin Auth/RLS/Storage; MCP solo lectura)"]
        ProdDB["Producción Definitiva\nVPS + Docker Compose PostgreSQL\n(HTTPS + Backups Externos)"]
    end

    AdminUI --> NextUI
    DriverUI --> NextUI
    NextUI -->|"HTTPS REST JSON / CSV / PDF"| Guards

    WA -.->|"Fase 2"| IntBound
    Voice -.->|"Fase 2"| IntBound
    PayGW -.->|"Fase 2 Webhooks Autenticados"| IntBound
    IntBound -.-> Guards

    Guards --> CoreModules
    CoreModules --> Prisma
    Prisma -->|"DATABASE_URL / DIRECT_URL"| LocalDB
    Prisma -.->|"Staging opcional"| StagingDB
    Prisma -->|"Despliegue VPS"| ProdDB
```
