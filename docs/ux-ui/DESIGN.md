# CGE — Sistema de Diseño Oficial (Design System)

- **Estado del documento:** `APPROVED (Base visual MVP — VIS-01 y VIS-03 aprobados; logotipo CGE sigue pendiente en OQ-008)`
- **Versión:** `1.0.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/ux-ui/DESIGN.md`
- **Proyecto Stitch asociado:** `Centro Gas Express Sutiaba — CGE MVP` (`projects/5396965918396459445`) · Design System: `assets/14343417912831368013` (v1.0 Anti-Slop, ver [`STITCH-DELIVERABLES.md`](./STITCH-DELIVERABLES.md))
- **Alineación normativa:** [`SCREEN-INVENTORY.md`](./SCREEN-INVENTORY.md) (`v1.1.0`, `VIS-03`) · [`RBAC-MATRIX.md`](../security/RBAC-MATRIX.md) (`v1.0.0`, `DEC-012`) · [`REPORTING.md`](../modules/reports/REPORTING.md) · [`DECISION-LOG.md`](../DECISION-LOG.md) (`v0.4.0`).

---

## 1. Introducción y objetivos

Este documento es la **fuente única de verdad visual** para **Centro Gas Express Sutiaba (CGE)** en Google Stitch (`GATE-04`) y su posterior traducción a `Next.js + React + TypeScript + Tailwind CSS + shadcn/ui` (tras aprobación de `GATE-04`).

### Objetivos centrales
1. **Velocidad operativa en recepción y despacho:** reducir fricción cognitiva y número de clics en las tareas repetitivas diarias de `Contabilidad` y `Administrador General`.
2. **Ergonomía real en campo (León, Nicaragua):** garantizar lectura inequívoca bajo luz solar directa y operación con una sola mano para el rol `Motorizado` (`375px`–`390px`).
3. **Cero ambigüedad financiera e inventarial:** separar visualmente divisas (`C$` vs. `USD`), estados operativos, condiciones de cilindro (`Lleno`, `Vacío`, `Dañado/Fuga`) y marcas comerciales de envases.
4. **Fidelidad estricta al alcance y RBAC:** nunca introducir controles fuera del MVP ni botones destructivos de eliminación física.

---

## 2. Principios de diseño

1. **Claridad operativa sobre estética ornamental:** toda superficie, borde y color cumple una función de jerarquía o estado; prohibidos adornos de landing page o marketing.
2. **Separación visual en tres capas de color:** (a) paleta neutra y confiable de interfaz CGE, (b) badges semánticos de estado operativo (siempre con texto + ícono), y (c) chips de color de marca de cilindro (`TropiGas`, `Gas Z`, `PetroGas`, `ESO`) con morfología distinta para impedir confusiones.
3. **Datos tabulares precisos (`tabular-nums`):** montos, cantidades de cilindros, tasas, tipos de cambio, fechas (`DD/MM/AAAA`), teléfonos (8 dígitos) y duraciones siempre alineados numéricamente.
4. **Prevención activa de errores humanos:** confirmaciones explícitas para acciones críticas (cancelar pedido, aprobar liquidación definitiva, cierre de caja, fusión de ubicaciones) y validación inline clara contra negativos inválidos (`RNF-DAT-05`).
5. **Reutilización estricta y accesibilidad WCAG 2.2 AA:** un único lenguaje de componentes para todas las pantallas, contraste verificado y foco de teclado siempre visible.

---

## 3. Dirección visual, atmósfera y 5 Reglas Anti-Slop (`APPROVED`)

- **Personalidad:** confiable, ordenada, sobria, precisa y ágil (*Industrial Operational ERP Clarity*).
- **Backoffice (`Administrador General`, `Contabilidad`):** atmósfera limpia de herramienta administrativa de precisión con barra lateral oscura sobria (`#0F2130`) que separa la navegación del lienzo neutro cálido (`#F7F7F5`) y superficies planas blancas (`#FFFFFF`) separadas por líneas limpias `1px` (`#D5D4CE`).
- **Aplicación Móvil (`Motorizado`):** **modo claro de alto contraste por defecto** (`#F7F7F5` / `#FFFFFF` con texto `#0F172A` y bordes `1.5px`) para legibilidad bajo sol intenso en León, Nicaragua, tarjetas generosas con bloques diferenciados y botones primarios anclados a la zona inferior del pulgar.

### Reglas Anti-Slop obligatorias (`VIS-01` endurecido)
1. **Sin Bento Slop ni tarjetas anidadas:** superficies planas `#FFFFFF` sobre canvas `#F7F7F5` con divisores `1px`; prohibidas sombras pesadas, gradientes decorativos, *glassmorphism*, neones o ilustraciones 3D genéricas. Emplear layouts *master-detail* / paneles divididos en pantallas operativas (`SCR-04`, `SCR-05`).
2. **Dashboard orientado a operaciones reales (`SCR-03`):** prohibido el cliché de 4 KPIs de colores decorativos + gráfico gigante vacío. **Prohibido** incluir mapas de motorizados en tiempo real, pines GPS, alertas predictivas o rankings de productividad inventados.
3. **Identidad industrial limpia:** neutro cálido `#F7F7F5` + `#1B4965` primario + `#0F2130` sidebar + chips rectangulares de marcas de cilindro estrictamente separados de píldoras de estado operativo.
4. **Disciplina tipográfica tabular selectiva:** reservar **`JetBrains Mono` (`tabular-nums`) alineada a la derecha** exclusivamente para **datos numéricos operativos y financieros** (montos `C$`/`USD`, cantidades, Kardex, tasas, tipo de cambio, duraciones, códigos de pedido, teléfonos de 8 dígitos y fechas `DD/MM/AAAA`). Todo texto descriptivo, etiquetas, nombres y direcciones debe conservar **`Inter`** proporcional.
5. **Cero controles ficticios:** prohibidos botones de «Eliminar permanentemente» (basureros rojos), crédito comercial, cuentas por cobrar, transferencias ACH, pasarela de pago web, impresión operativa individual de direcciones, WhatsApp/n8n o ElevenLabs.

---

## 4. Identidad de marca y limitaciones de recursos disponibles

- **Estado de activos corporativos (`PENDING` — `OQ-008` / `DEC-011`):** al `2026-12-15` **no existe** manual de marca, paleta corporativa aprobada ni archivo gráfico oficial del logotipo de Centro Gas Express en el repositorio.
- **Reglas obligatorias mientras se entrega el logotipo oficial:**
  1. **No inventar un logotipo corporativo:** en `SCR-01` (Login), topbar del backoffice y encabezados de previsualización PDF (`SCR-15`), reservar un contenedor limpio identificado como `[Logotipo CGE]` acompañado del texto institucional `Centro Gas Express · Sutiaba`.
  2. **No adoptar colores de proveedores de gas como identidad de CGE:** los colores de TropiGas, Gas Z, PetroGas o ESO pertenecen exclusivamente a los indicadores de producto en catálogo/pedidos/Kardex.
  3. **Estado de esta paleta:** la paleta definida en §5 y sus 5 Reglas Anti-Slop han sido formalmente aprobadas como **base visual del MVP (`VIS-01` `APPROVED`, `2026-12-15`)**, permaneciendo pendiente únicamente la entrega del archivo gráfico del logotipo oficial (`OQ-008`).

---

## 5. Paleta de colores con valores HEX exactos (`APPROVED` — `VIS-01`)

### 5.1. Capa 1 — Marca operativa, superficies, texto y bordes (CGE UI)

| Rol semántico | Nombre descriptivo | HEX | Uso exacto | Contraste verificado (WCAG 2.2 AA) |
| :--- | :--- | :--- | :--- | :--- |
| **Primario (`--primary`)** | Azul Pizarra Operativo (*Deep Operational Slate-Blue*) | `#1B4965` | Botones primarios, encabezados de énfasis, pestañas activas, indicador de foco principal. | `9.60:1` sobre `#FFFFFF` / `8.95:1` sobre `#F7F7F5` (AAA) |
| **Primario Hover (`--primary-hover`)** | Azul Pizarra Profundo | `#14384E` | Estado `:hover` en botones primarios (`@media (hover: hover)`). | `12.1:1` con `#FFFFFF` (AAA) |
| **Primario Active (`--primary-active`)** | Azul Marino Pizarra | `#0E293A` | Estado `:active` / pulsación táctil. | `14.8:1` con `#FFFFFF` (AAA) |
| **Primario Suave (`--primary-soft`)** | Bruma Pizarra Clara | `#EBF3F8` | Fondo de fila seleccionada, bloque de dirección resaltado, banner informativo de marca. | `8.5:1` con `#1B4965` (AAA) |
| **Secundario (`--secondary`)** | Acero Operativo (*Industrial Steel*) | `#334155` | Botones secundarios destacados, subtítulos de bloque, íconos de navegación. | `10.3:1` sobre `#FFFFFF` / `9.65:1` sobre `#F7F7F5` (AAA) |
| **Acento Enlace / Foco (`--accent-focus`)** | Cobalto Limpio (*Clean Cobalt*) | `#1D5FA7` | Enlaces textuales interactivos y anillo de foco (`focus-visible`, `2px`). | `6.45:1` sobre `#FFFFFF` / `6.03:1` sobre `#F7F7F5` (AA+) |
| **Fondo General (`--bg-canvas`)** | Piedra Cálida Clara (*Warm Neutral Canvas*) | `#F7F7F5` | Fondo base del backoffice y shell móvil; tono industrial limpio que evita fatiga visual. | `16.64:1` con `#0F172A` |
| **Superficie Primaria (`--bg-surface`)** | Blanco Puro | `#FFFFFF` | Paneles, tablas, modales, inputs y formularios. | `17.85:1` con `#0F172A` |
| **Superficie Sutil (`--bg-subtle`)** | Crema Hielo Sutil | `#FBFBFA` | Encabezados de tabla (`<thead>`), zonas de totales, áreas solo lectura. | `17.3:1` con `#0F172A` |
| **Sidebar Backoffice (`--bg-sidebar`)** | Pizarra Nocturna (*Midnight Slate*) | `#0F2130` | Barra lateral fija del backoffice (sin usar `#000000` puro). Ítem activo `#1B4965` + borde izq. `#38BDF8`. | `14.97:1` con texto `#F1F5F9` |
| **Texto Principal (`--text-primary`)** | Grafito Tinta | `#0F172A` | Títulos, datos de tabla, direcciones, montos, etiquetas de formulario. | `17.85:1` sobre `#FFFFFF` / `16.64:1` sobre `#F7F7F5` (AAA) |
| **Texto Secundario (`--text-secondary`)** | Pizarra Media | `#475569` | Subtítulos, metadatos, descripciones de ayuda, leyendas de columna. | `7.58:1` sobre `#FFFFFF` / `7.06:1` sobre `#F7F7F5` (AAA) |
| **Texto Atenuado (`--text-muted`)** | Pizarra Accesible Calibrada | `#5A687A` | Placeholders, marcas de tiempo secundarias, leyendas RBAC informativas. *(Calibrado para `#F7F7F5`).* | `5.68:1` sobre `#FFFFFF` / `5.30:1` sobre `#F7F7F5` (AA+) |
| **Borde Control UI (`--border-control`)** | Acero Control Accesible | `#7A8899` | Bordes de inputs, selects y checkboxes en reposo (cumple SC 1.4.11 ≥ 3:1 sobre `#FFFFFF` y `#F7F7F5`). | `3.61:1` sobre `#FFFFFF` / `3.37:1` sobre `#F7F7F5` (AA UI) |
| **Borde Estructural (`--border-default`)** | Piedra Borde Nítido | `#D5D4CE` | Contorno limpio `1px` de paneles `#FFFFFF` sobre canvas `#F7F7F5`, modales y divisores de sección. | — |
| **Divisor Sutil (`--border-subtle`)** | Piedra Divisor Suave | `#E6E5E0` | Separadores internos entre filas de tabla. | — |
| **Deshabilitado (`--disabled-bg` / `--disabled-text`)** | Gris Piedra Inactivo | `#EFEFED` / `#5A687A` | Campos solo lectura y controles bloqueados por RBAC/estado (con borde `#D5D4CE`). | `4.9:1` / estado `disabled` |

### 5.2. Capa 2 — Estados semánticos operativos (Siempre píldora `rounded-full` + ícono + texto)

| Estado | Texto HEX | Fondo HEX | Borde HEX | Ícono HEX | Uso en CGE | Contraste texto/fondo |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Éxito (`success`)** | `#065F46` | `#ECFDF5` | `#A7F3D0` | `#047857` | `Entregado`, `Lleno (FULL)`, `Confirmado`, `Liquidado`, `Caja cuadrada`, coincidencia `EXACTA`. | `7.4:1` (AAA) |
| **Advertencia (`warning`)** | `#92400E` | `#FFFBEB` | `#FDE68A` | `#B45309` | `Pendiente aprobación`, `Teléfono compartido`, `Exceso capacidad moto`, `Posible duplicado`, `PROBABLE`/`SUGERIDA`. | `6.8:1` (AA+) |
| **Error / Alerta Crítica (`danger`)** | `#991B1B` | `#FEF2F2` | `#FECACA` | `#DC2626` | `Dañado / Con Fuga`, `Entrega fallida`, `Diferencia de caja`, `Anulado`, errores de validación. *(Nunca borrado físico).* | `7.7:1` (AAA) |
| **Información / Activo (`info`)** | `#1E40AF` | `#EFF6FF` | `#BFDBFE` | `#2563EB` | `Aprobado`, `Asignado`, `En camino`, `Pre-liquidación DRAFT`, avisos de configuración. | `8.1:1` (AAA) |
| **Neutro (`neutral`)** | `#334155` | `#F1F5F9` | `#CBD5E1` | `#475569` | `Vacío (EMPTY)`, `Cancelado`, `Inactivo / Desactivado`, `Sin coincidencia`. | `9.2:1` (AAA) |

### 5.3. Capa 3 — Chips de marca de cilindro (Diferenciados de los estados operativos)

Para que los colores comerciales de marcas de gas **nunca se confundan** con badges de estado operativo ni con la marca CGE:

- **Forma obligatoria:** etiqueta rectangular con esquinas sutilmente redondeadas (`rounded-md`, `6px`), fondo blanco `#FFFFFF`, borde `1px solid #CBD5E1`, **indicador de color sólido a la izquierda** (barra vertical de `4px` o punto cuadrado de `8px` pintado con el `color_hex` configurado en catálogo) y texto `#0F172A` (`font-semibold`) indicando `Marca · Tamaño` (ej. `TropiGas · 25 lb`).
- **Ejemplos referenciales de catálogo (`brands.color_hex` editable por Admin en `SCR-09`):**
  - TropiGas: `#EA580C` (Naranja) · Gas Z: `#CA8A04` (Amarillo Ocre) · PetroGas: `#0284C7` (Azul Cielo) · ESO: `#16A34A` (Verde).
- **Regla visual:** los colores de marca de cilindro **no** se usan como fondo completo de tarjetas ni como color de botones de acción.

---

## 6. Tipografía y escala (`APPROVED` — `VIS-01`)

### 6.1. Familias tipográficas y disciplina tabular selectiva
- **Encabezados y cifras KPI (`--font-heading`):** **`Plus Jakarta Sans`** *(fallback: `Inter, system-ui, sans-serif`)* — geométrica limpia, alta claridad en títulos y cifras resumen.
- **Interfaz, cuerpo, tablas y formularios (`--font-sans`):** **`Inter`** *(fallback: `system-ui, -apple-system, sans-serif`)* — obligatoria en **todo texto descriptivo, etiquetas, nombres de clientes, barrios y direcciones**.
- **Datos numéricos operativos y financieros (`--font-mono`):** **`JetBrains Mono`** con `font-variant-numeric: tabular-nums` y **alineación derecha en tablas**, reservada **exclusivamente** para montos (`C$`, `USD`), cantidades, saldos Kardex, tipos de cambio, tasas `%`, duraciones, códigos de pedido (`PED-*`), teléfonos de 8 dígitos y fechas (`DD/MM/AAAA`). Prohibido usar monoespaciada en párrafos, nombres o direcciones.

### 6.2. Escala tipográfica

| Nivel / Token | Familia | Tamaño | Peso | Line-Height | Tracking | Uso principal |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `page-title` | Plus Jakarta Sans | `24px` (`1.5rem`) | `700` | `32px` (`1.33`) | `-0.02em` | Título principal de pantalla backoffice. |
| `section-title` | Plus Jakarta Sans | `18px` (`1.125rem`) | `600` | `26px` (`1.44`) | `-0.01em` | Encabezados de tarjeta, modal y sección; Dirección Principal móvil. |
| `kpi-value` | Plus Jakarta Sans + `tabular-nums` | `28px` (`1.75rem`) | `700` | `34px` (`1.21`) | `-0.02em` | Cifras principales en tarjetas KPI del Dashboard y Caja. |
| `body-md` | Inter | `14px` (`0.875rem`) | `400` / `500` | `20px` (`1.43`) | `0` | Texto operativo backoffice, celdas de tabla, etiquetas de formulario. |
| `body-mobile` | Inter | `16px` (`1rem`) | `400` / `500` | `24px` (`1.50`) | `0` | Texto de lectura en `SCR-18`/`19`/`20` y **todos los inputs en móvil** (evita zoom iOS). |
| `label-sm` | Inter | `13px` (`0.8125rem`) | `600` | `18px` (`1.38`) | `0.01em` | Labels de campos, encabezados de tabla (`<th>`), nombres de filtro. |
| `caption-xs` | Inter | `12px` (`0.75rem`) | `500` | `16px` (`1.33`) | `0.02em` | Metadatos secundarios, ayudas de validación, badges compactos. *(Tamaño mínimo absoluto: 12px).* |
| `data-mono` | JetBrains Mono | `14px` (`0.875rem`) | `500` / `600` | `20px` (`1.43`) | `0` | Montos `C$`/`USD`, códigos `PED-*`, fechas `DD/MM/AAAA`, teléfonos, duraciones. |

---

## 7. Espaciado, dimensiones y densidad

Sistema base de **`4px`** (`0.25rem`):

| Token | Valor | Uso operativo |
| :--- | :--- | :--- |
| `space-1` | `4px` | Separación ícono-texto dentro de badges o etiquetas compactas. |
| `space-2` | `8px` | Espacio entre label e input; separación entre botones agrupados. |
| `space-3` | `12px` | Padding interno compacto de celdas de tabla (`10px 12px`) y gap de filtros. |
| `space-4` | `16px` | Padding estándar de tarjetas móviles y separación entre campos de formulario. |
| `space-5` | `20px` | Padding interno de tarjetas backoffice y modales. |
| `space-6` | `24px` | Margen entre secciones principales del backoffice y gutter de rejilla desktop. |
| `space-8` | `32px` | Separación vertical mayor (ej. contenedor de Login `SCR-01`). |

### Dimensiones de controles
- **Backoffice (`1280px–1440px` / `768px`):** inputs y selects `40px` de alto; botones estándar `40px`, botones compactos en barra de tabla `36px`; filas de tabla `44px` de alto mínimo.
- **Móvil `Motorizado` (`375px–390px`):** botones primarios de acción de entrega **`48px–52px`** de alto a ancho completo; objetivos táctiles secundarios e ítems de bottom nav mínimo **`44×44px`**; inputs `48px` de alto con fuente `16px`.

---

## 8. Radios, bordes y sombras

- **Filosofía de elevación (Anti-Slop):** diseño **estrictamente plano y estructural** (superficies `#FFFFFF` sobre canvas `#F7F7F5` separadas por bordes nítidos `1px solid #D5D4CE`, **sin tarjetas anidadas ni Bento Slop**, sin gradientes ni *glassmorphism*), reservando sombras suaves únicamente para capas flotantes (modales, dropdowns, popovers, barra fija inferior móvil).
- **Radios de esquina (`ROUND_EIGHT` base en Stitch):**
  - Controles (botones, inputs, selects, chips de marca): **`8px`** (`rounded-lg`, bordes suavemente redondeados).
  - Tarjetas, tablas contenedoras y paneles: **`12px`** (`rounded-xl`).
  - Modales y drawers/sheets: **`12px`** (`rounded-xl`).
  - Badges de estado operativo: **`9999px`** (`rounded-full`, forma píldora).
- **Sombras:**
  - `shadow-card`: `0 1px 2px 0 rgba(15, 23, 42, 0.05)` (sutilísima, casi imperceptible).
  - `shadow-popover`: `0 6px 16px -4px rgba(15, 23, 42, 0.12), 0 2px 6px -2px rgba(15, 23, 42, 0.06)`.
  - `shadow-sticky-bottom`: `0 -4px 12px -2px rgba(15, 23, 42, 0.08)` (barra de pulgar móvil).

---

## 9. Layout y estructura de navegación (3 Shells aprobados)

Alineado 1:1 con [`SCREEN-INVENTORY.md`](./SCREEN-INVENTORY.md) §1.1:

1. **Shell Auth (`SCR-01`, `SCR-02`):** lienzo `#F7F7F5`, tarjeta centrada `max-width: 420px` sobre `#FFFFFF` con borde `#D5D4CE`, contenedor `[Logotipo CGE]`, formulario limpio y nota informativa fija: *"¿Olvidaste tu contraseña? Contacta al Administrador General."* Sin barra lateral ni enlaces de registro público o recuperación automática.
2. **Shell Backoffice (`SCR-03`..`SCR-17`, con `SCR-14A` y `SCR-14B` — `Administrador General`, `Contabilidad`):**
   - **Sidebar fija izquierda (`248px` expandida / `68px` colapsada en tablet, `#0F2130`):** agrupada en 4 bloques claros (*Operación*, *Inventario y Abastecimiento*, *Finanzas y Reportes*, *Administración*). **Filtrado dinámico por RBAC:** para `Contabilidad` se ocultan `Catálogo` (`SCR-09`), `Configuraciones` (`SCR-17`) y `Auditoría`.
   - **Topbar fija (`60px`, `#FFFFFF`, borde inferior `#D5D4CE`):** breadcrumb/título de pantalla, **identificador de sede (`Centro Gas Express Sutiaba`)** — convertido en selector de sede/vista consolidada **únicamente para `Administrador General`** —, píldora de estado de caja (`Caja Abierta` / `Caja Cerrada`), tipo de cambio operativo vigente (`1 USD = C$ [valor]`) y menú de usuario con rol.
   - **Contenedor principal:** `max-width: 1440px`, padding `24px` en escritorio y `16px` en tablet (`768px`).
3. **Shell Móvil Operativo (`SCR-18`..`SCR-20` — `Motorizado`, `375px–390px`):**
   - **Header compacto (`56px`, `#FFFFFF`, borde inferior `#D5D4CE`):** nombre/código del motorizado, sede `Sutiaba` e indicador de estado de conexión.
   - **Área principal (`100dvh`):** flujo vertical de tarjetas con padding lateral `16px`, cero tablas anchas y espacio inferior reservado para la barra fija.
   - **Bottom Navigation Bar (`64px` + `env(safe-area-inset-bottom)`):** exactamente **2 pestañas** (*Mis Pedidos* y *Mi Historial*) con ícono + etiqueta `12px` `font-semibold`. En `SCR-19` (Detalle), el bottom nav se sustituye por la **barra fija de acción del pulgar** (`En camino` → `Confirmar Entregado` + `Reportar incidencia`).

---

## 10. Componentes compartidos y estados de interacción

| Componente | Especificación visual | Estados obligatorios |
| :--- | :--- | :--- |
| **Botón Primario** | Fondo `#1B4965`, texto `#FFFFFF`, radio `8px`, alto `40px` (desktop) / `48px–52px` (móvil). | `default`, `hover (#14384E)`, `focus-visible (ring 2px #1D5FA7)`, `active (scale 0.98)`, `disabled`, `loading (spinner + texto)`. |
| **Botón Secundario / Outline** | Fondo `#FFFFFF`, texto `#0F172A`, borde `1px #8292A6`, radio `8px`. | `default`, `hover (#F8FAFC)`, `focus-visible`, `active`, `disabled`, `loading`. |
| **Botón de Acción Crítica Controlada** | Fondo `#991B1B` (o outline `#991B1B` sobre `#FEF2F2`), usado **exclusivamente** para *"Desactivar"*, *"Cancelar pedido"* o *"Anular"* (con modal de motivo obligatorio). **Prohibido para borrado físico.** | `default`, `hover (#7F1D1D)`, `focus-visible`, `disabled`, `loading`. |
| **KPI Card** | Fondo `#FFFFFF`, borde `#CBD5E1`, padding `16px–20px`: etiqueta superior `13px #475569`, cifra `28px Plus Jakarta Sans tabular-nums`, pie secundario con desglose (ej. `C$` y `USD` separados). | `default`, `loading (skeleton geométrico)`, `empty (0 / Sin movimiento)`, `error`. |
| **Card Operativa Móvil** | Fondo `#FFFFFF`, borde `1.5px #CBD5E1`, padding `16px`, barra superior con `#Pedido` mono + badge de estado; bloque separado para Dirección Principal y bloque tintado para Referencias Visuales. | `default`, `active (borde #1B4965)`, `loading`, `error`. |
| **Selectores de Moneda y Cantidad** | Selector de moneda explícito (`C$ NIO` / `USD $`) con etiqueta de texto; control de cantidad con botones `-` / `+` (`40px` desktop, `44px` móvil) bloqueado en mínimo `1` (nunca permite `< 0`). | `default`, `focus`, `disabled`, `error`. |
| **Modales y AlertDialogs** | Backdrop `rgba(15, 23, 42, 0.55)`, contenedor `#FFFFFF` `rounded-xl`, cabecera con título y botón cerrar (`aria-label`), cuerpo scrolleable y footer con acción secundaria a la izquierda y primaria a la derecha. | `open`, `submitting (bloquea cierre accidental)`, `validation-error`. |
| **Alertas y Notificaciones (Toast)** | Banners inline (colores Capa 2 + ícono + mensaje en español) para advertencias persistentes (teléfono compartido, exceso de capacidad, `DRAFT` pendiente de Admin). Toasts en esquina superior derecha (`4s`) para confirmaciones no bloqueantes. | `info`, `success`, `warning`, `danger`. |
| **Estados Vacío, Carga, Error y Sin Resultados** | **Carga:** skeletons geométricos que preservan layout (cero saltos CLS). **Vacío / Sin resultados:** ícono neutro, mensaje claro y acción sugerida (*"Limpiar filtros"* o acción principal autorizada). **Error:** banner rojo con código de referencia y botón *"Reintentar"*. | — |

---

## 11. Tablas y densidad operativa

- **Alineación obligatoria:** texto e identificadores a la **izquierda**; badges de estado, modalidad y fechas (`DD/MM/AAAA`) al **centro** o izquierda consistente; **montos (`C$` / `USD`), cantidades y duraciones siempre a la derecha con `JetBrains Mono` + `tabular-nums`**.
- **Encabezados (`<thead>`):** fondo `#F8FAFC`, texto `#475569` `12px–13px font-semibold`, borde inferior `1px #CBD5E1`, sticky en tablas largas.
- **Filas (`<tbody>`):** altura `44px–48px`, padding `10px 12px`, separador `#E2E8F0`, hover sutil `#F8FAFC` (solo en dispositivos con cursor fino).
- **Barra superior de tabla:** búsqueda rápida + filtros compactos (rango de fechas `DD/MM/AAAA`, estado, marca/tamaño, motorizado) + contador de resultados y paginación inferior estándar (`Mostrando 1–20 de N`).
- **Control de overflow:** en `768px`–`1280px` envolver tablas en contenedor con scroll horizontal contenido + columna identificadora fija si es necesario; **en `375px` (`Motorizado`) jamás usar tablas** — emplear tarjetas apiladas.

---

## 12. Formularios y validaciones visuales

- **Etiquetas siempre visibles arriba del campo** (`13px font-semibold #0F172A`) — nunca depender solo de `placeholder`.
- **Campos requeridos** marcados claramente (`*` en `#991B1B` con leyenda accesible).
- **Separación estructural obligatoria en formularios de dirección (`SCR-04`, `SCR-08`):** dos campos independientes y visualmente diferenciados:
  1. `Dirección principal` (barrio/sector + calle/cuadras).
  2. `Referencias adicionales` (señas visuales: color de casa, árboles, portón, esquina).
- **Validación en tiempo real y al enviar (`RNF-DAT-05`):**
  - Borde `#DC2626` + ícono de error + mensaje inline específico en español debajo del campo (ej. *"La cantidad debe ser mayor a cero"*, *"El monto no puede ser negativo"*).
  - Campos de solo lectura calculados (ej. tipo de cambio *snapshot*, vuelto en `C$`, subtotal congelado) con fondo `#F8FAFC` y texto `JetBrains Mono` `font-semibold`.

---

## 13. Estados de interacción y micro-interacciones

- **Transiciones sobrias:** únicamente sobre `background-color`, `border-color`, `opacity` y `transform` (`120ms–160ms ease-out`).
- **Feedback táctil instantáneo:** `:active { transform: scale(0.98) }` en botones; en móvil desactivar `-webkit-tap-highlight-color: transparent` y aplicar `touch-action: manipulation`.
- **Gating de hover (`mobile-native`):** todo estilo `:hover` encapsulado en `@media (hover: hover) and (pointer: fine)` para eliminar estados *hover* pegajosos tras toque en teléfonos.
- **Respeto a `prefers-reduced-motion`:** reducir o eliminar desplazamientos cuando el usuario lo configure.

---

## 14. Responsive design y ergonomía de campo (León, Nicaragua)

| Contexto | Breakpoints objetivo | Reglas de diseño obligatorias |
| :--- | :--- | :--- |
| **Backoffice Desktop** | `1440 × 900`, `1366 × 768` | Sidebar expandida (`248px`), rejilla de 12 columnas (`gap: 20px–24px`), formularios de alta velocidad en 2 columnas (`SCR-04`: Captura cliente/ubicación izquierda + Productos/Resumen derecha). |
| **Backoffice Tablet** | `768 × 1024` | Sidebar colapsable a drawer u overlay (`68px` iconos), KPIs en grilla `2×2`, formularios apilados en 1 columna limpia sin recortes. |
| **Móvil Motorizado (Campo)** | `375px`, `390px` | **Modo claro alto contraste por defecto** (legible bajo sol directo); sin overflow horizontal; `100dvh` + `viewport-fit=cover` + `env(safe-area-inset-*)`; inputs `≥ 16px` (`inputmode="numeric"`/`"decimal"`); acciones primarias fijadas en **zona inferior del pulgar (`≥ 48px`)**; `user-select: none` solo en botones (texto de dirección y teléfono **siempre seleccionable/copiable** + botón rápido de llamada). |

---

## 15. Accesibilidad WCAG 2.2 AA

1. **Contraste de texto (SC 1.4.3):** mínimo `4.5:1` en texto normal y `3:1` en texto grande (todos los pares de §5.1–§5.2 verificados sobre `#FFFFFF` y `#F7F7F5` entre `5.30:1` y `17.85:1`).
2. **Contraste no-textual (SC 1.4.11):** bordes de inputs (`#7A8899` = `3.61:1` sobre `#FFFFFF` y `3.37:1` sobre `#F7F7F5`), íconos de estado y anillos de foco (`#1D5FA7` = `6.03:1`) superan el mínimo `3:1`.
3. **No depender solo del color (SC 1.4.1):** todo estado operativo combina color + ícono + etiqueta textual; todo chip de cilindro incluye nombre y tamaño textual.
4. **Foco visible y navegación por teclado (SC 2.4.7 / 2.4.11):** anillo `2px solid #1D5FA7` con `outline-offset: 2px` en todos los elementos interactivos; orden lógico `Tab` en `SCR-04` para captura rápida sin soltar el teclado.
5. **Tamaño de objetivo (SC 2.5.8):** mínimo `40px` en backoffice y `44px–52px` en móvil; prohibido `user-scalable=no` o `maximum-scale=1`.
6. **Semántica y lectores de pantalla:** `<label htmlFor>`, `aria-invalid`, `aria-describedby` en errores, `aria-live="polite"` en alertas de coincidencia de ubicación y cálculo de vuelto, y `aria-label` en botones de solo ícono.

---

## 16. Adaptación conceptual a Tailwind CSS y shadcn/ui

*(Referencia conceptual para implementación posterior a `GATE-04`; no genera código en esta fase).*

| Token lógico `DESIGN.md` | Variable CSS destino (`shadcn/ui`) | Valor HEX |
| :--- | :--- | :--- |
| Fondo general | `--background` | `#F7F7F5` |
| Superficie tarjeta | `--card` / `--popover` | `#FFFFFF` |
| Texto principal | `--foreground` / `--card-foreground` | `#0F172A` |
| Primario | `--primary` / `--primary-foreground` | `#1B4965` / `#FFFFFF` |
| Secundario | `--secondary` / `--secondary-foreground` | `#EFEFED` / `#334155` |
| Atenuado | `--muted` / `--muted-foreground` | `#FBFBFA` / `#5A687A` |
| Destructivo *(solo anulación/cancelación/error)* | `--destructive` / `--destructive-foreground` | `#991B1B` / `#FFFFFF` |
| Borde / Input / Anillo foco | `--border` / `--input` / `--ring` | `#D5D4CE` / `#7A8899` / `#1D5FA7` |
| Radio base | `--radius` | `0.5rem` (`8px`) |

---

## 17. Reglas de consistencia y checklist anti-alcance visual (`GATE-04`)

Al diseñar cualquier pantalla en Google Stitch o construir componentes en Next.js:
1. **Heredar siempre este sistema de diseño:** prohibido cambiar paletas, tipografías, radios o estilos de tabla entre pantallas.
2. **Prohibido diseñar controles de borrado físico (`RNF-DAT-03`):** cero íconos de basurero rojo o etiquetas *"Eliminar permanentemente"*; usar exclusivamente *"Desactivar"*, *"Cancelar pedido"* o *"Anular"*.
3. **Prohibido incluir elementos `OUT OF SCOPE` del MVP:**
   - Cero controles de **crédito comercial**, *"fiado"* o *"cuentas por cobrar"* (`DEC-010`).
   - Cero **transferencias ACH** ni formularios de **tarjeta en línea** (PAN, vencimiento, CVV, *"Pagar en línea"*, *"Compra Click"* — `GATE-07`). En caja solo existen **4 métodos**: Efectivo `C$`, Efectivo `USD`, Débito POS `C$` y Débito POS `USD` (voucher externo).
   - Cero botones de **impresión operativa individual de direcciones** o etiquetas térmicas (`GATE-06`).
   - Cero módulos de **WhatsApp/n8n**, **agente de voz ElevenLabs** ni **comisiones por distancia**.
4. **Fidelidad RBAC visual (`DEC-012`):**
   - En **`SCR-15` (Centro de Reportes)**: mostrar las exportaciones CSV/PDF de **`Clientes`** y **`Ubicaciones`** como exclusivas de `Administrador General` (ocultas o con leyenda informativa bloqueada para `Contabilidad`), y disponibles para ambos en los otros 8 reportes (`Ventas`, `Pedidos`, `Motorizados`, `Comisiones`, `Inventario`, `Kardex`, `Compras`, `Caja y Pagos`).
   - En **`SCR-03` (Dashboard)** y topbar: selector de sede/vista consolidada visible **solo** para `Administrador General`.
   - En **`SCR-18`/`19`/`20` (`Motorizado`)**: sin edición de precios, clientes, ubicaciones ni exportaciones masivas.
5. **Datos demostrativos honestos:** cualquier cifra o ejemplo en prototipos Stitch representa **datos ilustrativos demostrativos** (nunca resultados reales ni datos fiscales/RUC inventados).

---

## 18. Registro de decisiones visuales (`VIS-01`..`VIS-03`)

| ID | Punto visual | Impacto | Estado |
| :--- | :--- | :--- | :--- |
| **`VIS-01`** | **Aprobación de paleta industrial limpia (`#F7F7F5` / `#1B4965` / `#0F2130`), contrastes WCAG calibrados (`#5A687A`, `#7A8899`), tipografía (`Plus Jakarta Sans` + `Inter` + `JetBrains Mono`) y 5 Reglas Anti-Slop** | Base visual oficial aplicada en `assets/14343417912831368013` para generar pantallas del MVP. | **`APPROVED`** (`2026-12-15`) |
| **`VIS-02`** | **Entrega del logotipo oficial de Centro Gas Express (`OQ-008` / `DEC-011`)** | Reemplazará el contenedor `[Logotipo CGE]` en `SCR-01`, topbar y encabezados PDF antes de `GATE-05`. | `PENDING` *(No bloquea `GATE-04`)* |
| **`VIS-03`** | **Reconciliación `SCR-13` vs. `SCR-14` (Opción A aprobada)** | Se conserva `SCR-13` (*Motorizados/Comisiones*) intacta para `GATE-04B` y se desdobla `SCR-14` en `SCR-14A` (*Caja Multimoneda*) y `SCR-14B` (*Cierre Físico de Caja*). | **`APPROVED`** (`2026-12-15`) |
