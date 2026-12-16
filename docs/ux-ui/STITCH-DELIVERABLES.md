# CGE — Registro de Entregables en Google Stitch (Stitch Deliverables)

- **Estado del documento:** `APROBADO UX/UI COMPLETO (GATE-04A + GATE-04B APPROVED — 21 / 21 PANTALLAS MVP)`
- **Versión:** `2.1.1`
- **Última actualización:** `2026-12-16`
- **Ubicación:** `docs/ux-ui/STITCH-DELIVERABLES.md`
- **Sistema de diseño aplicado:** [`DESIGN.md`](./DESIGN.md) (`v1.0.0`, `VIS-01 APPROVED Anti-Slop`) · Regla operativa: `.agents/rules/design-system.md`
- **Inventario fuente:** [`SCREEN-INVENTORY.md`](./SCREEN-INVENTORY.md) (`v1.1.0`, `VIS-03 APPROVED` — 21 pantallas MVP)

---

## 1. Identificadores reales del proyecto en Google Stitch

| Campo | Valor real devuelto por Stitch MCP |
| :--- | :--- |
| **Nombre del proyecto** | `Centro Gas Express Sutiaba — CGE MVP` |
| **Project Resource / ID** | `projects/5396965918396459445` (`5396965918396459445`) |
| **Visibilidad / Tipo** | `PRIVATE` · `PROJECT_DESIGN` |
| **Design System Display Name** | `CGE Operational ERP Design System v1.0 (Approved Anti-Slop)` |
| **Design System Asset / ID** | `assets/14343417912831368013` (`14343417912831368013`) |
| **Sesión de actualización Anti-Slop** | `projects/5396965918396459445/sessions/1854897537461582827` |
| **Configuración aplicada en Stitch** | `colorMode: LIGHT`, `colorVariant: FIDELITY`, `customColor: #1B4965`, `overrideSecondaryColor: #334155`, `overrideTertiaryColor: #1D5FA7`, `overrideNeutralColor: #F7F7F5`, `headlineFont: PLUS_JAKARTA_SANS`, `bodyFont: INTER`, `labelFont: INTER`, `roundness: ROUND_EIGHT`, + `designMd` Anti-Slop v1.0 |

---

## 2. Estado desglosado de `GATE-04` (Secuencia oficial: `04A → 04B → 04C`)

| Sub-etapa | Estado actual | Evidencia |
| :--- | :--- | :--- |
| **`GATE-04A` — Sistema de Diseño + 10 pantallas críticas** | **`APPROVED` (`2026-12-15`)** | Aprobado visualmente **`OK`** por el Responsable del proyecto (0 hallazgos bloqueantes/importantes; 10 `screenId` congelados). |
| **`GATE-04B` — 11 pantallas restantes del MVP en Stitch** | **`APPROVED` (`2026-12-15`)** | 11 pantallas Desktop `1440×900` heredando `assets/14343417912831368013` (`CLEAN`, 66 ops DOM) + **validación visual humana `OK`** por el Responsable del proyecto (acumulado **`21 / 21 APPROVED`**). |
| **`GATE-04C` — Fundación técnica** | **`APPROVED` (`2026-12-15`)** | Completada y aprobada (`04C.1` + `04C.2`): Git inicial, monorepo `pnpm` (`apps/api` + `apps/web`), `docker-compose.yml` PostgreSQL 16 local, `prisma/schema.prisma` (40 tablas iniciales + 41.ª tabla `idempotency_keys` vía `DEC-013`), seed Sutiaba, esqueleto NestJS/Next.js y suite base verificada. |

---

## 3. Tanda 1 — 10 Pantallas Críticas (`GATE-04A: APPROVED`, `screenId` congelados)

| ID | Nombre | Stitch Screen ID real | Viewport objetivo (Render 2×) | Rol asociado | Estado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`SCR-01`** | **Inicio de Sesión (Login)** | `68713b22aa8b4e84a4ee492a958e58b2` | Desktop `1440×900` (`2560×2048`) | Todos | **`APPROVED (GATE-04A)`** |
| **`SCR-03`** | **Dashboard Operativo** | `72942998fd914a65a3052b3e0f0dad55` | Desktop `1440×900` (`2560×2048`) | `Administrador General` | **`APPROVED (GATE-04A)`** |
| **`SCR-04`** | **Recepción Rápida de Pedidos** | `35ef89ddada2432c8436575f45207cba` | Desktop `1440×900` (`2560×2714`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04A)`** |
| **`SCR-05`** | **Tablero de Pedidos y Despacho** | `248249b9c2c049c7b87bd401996b0057` | Desktop `1440×900` (`2560×2120`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04A)`** |
| **`SCR-14A`** | **Caja Multimoneda** | `0da6dff59bbe4fc1af1cbf95066d15ce` | Desktop `1440×900` (`2560×2216`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04A)`** |
| **`SCR-14B`** | **Cierre Físico de Caja** | `fb9406f7a5084d2386e04989ae30ab11` | Desktop `1440×900` (`2560×2048`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04A)`** |
| **`SCR-15`** | **Centro de Reportes (CSV y PDF)** | `01fa6f3226974fa7a2831698ccac1928` | Desktop `1440×900` (`2630×2048`) | `Admin`, `Contabilidad` (`DEC-012`) | **`APPROVED (GATE-04A)`** |
| **`SCR-18`** | **Mis Pedidos — Motorizado** | `13d99747fcc84a41990d41856aea3bab` | Mobile `375px` (`780×2354`) | `Motorizado` | **`APPROVED (GATE-04A)`** |
| **`SCR-19`** | **Detalle de Pedido — Motorizado** | `bcc7e01e9692462d9f076e95eeb5f62a` | Mobile `375px` (`780×1898`) | `Motorizado` | **`APPROVED (GATE-04A)`** |
| **`SCR-20`** | **Historial y Duración — Motorizado** | `aa172534009248c6a3ef84b90c0a2ed9` | Mobile `375px` (`780×2632`) | `Motorizado` | **`APPROVED (GATE-04A)`** |

---

## 4. Tanda 2 — 11 Pantallas Restantes (`GATE-04B: APPROVED`, `screenId` congelados)

| ID | Nombre | Stitch Screen ID real | Viewport objetivo (Render 2×) | Rol asociado | Estado | Refinamientos aplicados (`ui-audit`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`SCR-02`** | **Cambio Obligatorio de Contraseña** | `b0e0051c941a404fb1f1c5021c69f1bd` | Desktop `1440×900` (`2560×2048`) | Todos (`must_change_password`) | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, borde tarjeta `#D5D4CE`, inputs `#7A8899`, CTA `#1B4965` (4 ops DOM); `[Logotipo CGE]` y checklist clave verificados. |
| **`SCR-06`** | **Detalle de Pedido, Historial y Reemplazo `DAMAGED_LEAK`** | `117b66922c6e4fd9afad65108fe156f8` | Desktop `1440×900` (`2560×2268`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` + barra `#38BDF8` (4 ops DOM); *snapshot*, duraciones duales y reemplazo 0 cobro/0 comisión. |
| **`SCR-07`** | **Directorio de Clientes y Domicilios N:M** | `34618e580a4c4f71a86ab41df9d7719a` | Desktop `1440×900` (`2560×2048`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (8 ops DOM); relación N:M, teléfono compartido, sin export aquí ni borrado físico. |
| **`SCR-08`** | **Gestión de Ubicaciones, Barrios y Fusión** | `3c75a528d4d94aa48642d23ff40a91f9` | Desktop `1440×900` (`2560×2154`) | `Admin` *(Fusión y barrios exclusivos)* | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (4 ops DOM); comparativa manual lado a lado `LOC-0089 → LOC-0042` sin impresión individual. |
| **`SCR-09`** | **Catálogo de Productos, Marcas, Tamaños y Precios** | `9fb65af434df4a7d8167004627144694` | Desktop `1440×900` (`2560×2138`) | **`Admin` únicamente** | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (7 ops DOM); chips marca, switch comisionable, historial vigencias y desactivación lógica. |
| **`SCR-10`** | **Inventario Dual y Kardex** | `ac0fc1563c8d4317b7d5aff580ff1ac1` | Desktop `1440×900` (`2560×2526`) | `Admin`, `Contabilidad` *(Ajuste solo Admin)* | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (7 ops DOM); 4 condiciones (`FULL`, `EMPTY`, `DAMAGED_LEAK`, `STANDARD`) y Kardex inmutable. |
| **`SCR-11`** | **Compras y Abastecimiento** | `c40ba8b1038a479c8f6a28b8e1d5d3f3` | Desktop `1440×900` (`2560×2048`) | `Admin`, `Contabilidad` (`DEC-012`) | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (7 ops DOM); recepción `+FULL / -EMPTY` atómica a Kardex y proveedores solo Admin. |
| **`SCR-12`** | **Custodia de Cilindros por Motorizado** | `afab9ecd034e4898aef6cfc3caa8b32a` | Desktop `1440×900` (`2560×2360`) | `Admin`, `Contabilidad` | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (4 ops DOM); banner `Despacho ≠ Venta` y saldos por motorizado incl. `DAMAGED_LEAK`. |
| **`SCR-13`** | **Motorizados, Comisiones y Liquidaciones** | `e3d9793340664283822b7d458b98599a` | Desktop `1440×900` (`2560×2048`) | `Admin`, `Contabilidad` (`DEC-012`) | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (8 ops DOM); segregación `DRAFT` vs. `SETTLED`/ajuste Admin y redondeo `PROP-OQ-004`. |
| **`SCR-16`** | **Gestión de Usuarios y Auditoría** | `d04ee2a4be4b4168b888e6942ea2656d` | Desktop `1440×900` (`2560×2048`) | `Admin`, `Contabilidad` *(Solo alta `Motorizado`)* | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (7 ops DOM); 3 roles oficiales, salvaguarda anti-escalamiento y bitácora sin texto plano. |
| **`SCR-17`** | **Configuraciones del Establecimiento** | `94eca9cfef5a473bb3c209bcf02f3360` | Desktop `1440×900` (`2560×2696`) | **`Admin` únicamente** | **`APPROVED (GATE-04B)`** | Canvas `#F7F7F5`, sidebar `#0F2130` + `[Logotipo CGE]` (6 ops DOM); rejilla 2×2 (comisión `10 %` / `50/50`, TC manual, umbrales `PROP-OQ-006`, logotipo) + historial. |

---

## 5. Resumen de auditoría `ui-audit` (`GATE-04B` — 11 / 11 `CLEAN`)

- **`0`** elementos prohibidos en el HTML real de las 11 pantallas: cero basureros rojos/borrado físico, cero crédito comercial/cuentas por cobrar o pagar, cero ACH/PAN/CVV/pasarela web, cero mapas GPS, cero WhatsApp/n8n/ElevenLabs, cero impresión individual de direcciones y cero CSS slop (`bg-gradient-*`, `backdrop-blur`, `shadow-xl`/`2xl`).
- **`66`** operaciones DOM de alineación aplicadas in-place vía `edit_screens` únicamente sobre los 11 `screenId` de `GATE-04B` (canvas exacto `#F7F7F5`, borde `#D5D4CE`, sidebar `#0F2130` + barra activa `#38BDF8` + `[Logotipo CGE]`, y `SCR-02` con inputs `#7A8899` y CTA `#1B4965`).
- **`10 / 10` pantallas de `GATE-04A` preservadas sin ninguna modificación.** Cobertura total de diseño en Stitch: **21 / 21 pantallas del MVP**.
