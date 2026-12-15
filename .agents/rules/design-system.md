# Reglas del Sistema de Diseño — Centro Gas Express (CGE)

> Fuente visual canónica: `docs/ux-ui/DESIGN.md` (`v1.0.0 — VIS-01 APPROVED`) y `docs/ux-ui/SCREEN-INVENTORY.md` (`v1.1.0 — VIS-03`).

## 1. Tokens Oficiales (3 Capas Separadas — WCAG 2.2 AA sobre `#F7F7F5`)
- **Interfaz CGE (Capa 1):** Primario `#1B4965` (hover `#14384E`, active `#0E293A`, soft `#EBF3F8`), Secundario `#334155`, Foco/Enlace `#1D5FA7`, Canvas neutro cálido **`#F7F7F5`**, Superficie `#FFFFFF`, Superficie sutil `#FBFBFA`, Sidebar backoffice `#0F2130`, Texto `#0F172A` / `#475569` / **`#5A687A`** (`5.30:1` en canvas), Borde control **`#7A8899`** (`3.37:1` en canvas), Borde estructural **`#D5D4CE`**, Divisor **`#E6E5E0`**.
- **Estados Operativos (Capa 2 — siempre píldora `rounded-full` + ícono + texto):**
  - Éxito (`Entregado`/`Lleno`): `#065F46` sobre `#ECFDF5` (borde `#A7F3D0`).
  - Advertencia (`Pendiente`/`Duplicado`/`Capacidad`): `#92400E` sobre `#FFFBEB` (borde `#FDE68A`).
  - Error/Alerta (`Dañado/Fuga`/`Fallido`/`Anulado`): `#991B1B` sobre `#FEF2F2` (borde `#FECACA`).
  - Información (`Aprobado`/`Asignado`/`En camino`/`DRAFT`): `#1E40AF` sobre `#EFF6FF` (borde `#BFDBFE`).
  - Neutro (`Vacío`/`Cancelado`/`Inactivo`): `#334155` sobre `#F1F5F9` (borde `#CBD5E1`).
- **Marcas de Cilindro (Capa 3 — morfología distinta):** chip rectangular (`rounded-md`, fondo `#FFFFFF`, borde `#D5D4CE`, franja izquierda con `brands.color_hex` y texto `#0F172A`). **Prohibido** usar colores de proveedores de gas como identidad de CGE o confundirlos con estados.
- **Activos de marca:** mientras siga pendiente el logotipo oficial (`OQ-008`), usar contenedor sobrio `[Logotipo CGE]` — **nunca inventar logotipo ni RUC/datos fiscales**.

## 2. Tipografía y Disciplina Tabular Selectiva
- **Encabezados y KPIs:** `Plus Jakarta Sans` (`700`/`600`).
- **UI, tablas, etiquetas, nombres y direcciones:** `Inter` proporcional (`14px` backoffice; `16px` cuerpo e inputs móvil; mínimo absoluto `12px`).
- **Datos numéricos operativos y financieros únicamente:** `JetBrains Mono` con `tabular-nums` alineada a la derecha en tablas para montos (`C$`, `USD`), cantidades, Kardex, tasas `%`, tipo de cambio, duraciones, códigos `PED-*`, teléfonos (8 dígitos) y fechas (`DD/MM/AAAA`). Prohibido usar monoespaciada en texto descriptivo o direcciones.

## 3. Reglas Anti-Slop, Layout y Ergonomía de Campo
- **Sin Bento Slop ni tarjetas anidadas:** superficies planas `#FFFFFF` sobre `#F7F7F5` con líneas `1px #D5D4CE`; cero sombras pesadas, gradientes decorativos, *glassmorphism*, neones o 3D genérico. Usar paneles divididos / *master-detail* en `SCR-04` y `SCR-05`.
- **Dashboard operativo real (`SCR-03`):** cero mapas GPS en tiempo real, pines, alertas predictivas, rankings inventados ni gráficos gigantes vacíos.
- **3 Shells fijos:** Auth (`max-w 420px`), Backoffice (`1440px`/`1366px`/`768px`, sidebar `#0F2130` filtrada por RBAC, topbar `60px`), Móvil Operativo (`375px`/`390px` `Motorizado`).
- **Ergonomía solar León (`SCR-18..20`):** modo claro alto contraste por defecto, acciones primarias en zona inferior del pulgar (`≥ 48px`), `100dvh` + `env(safe-area-inset-*)`, inputs `≥ 16px`, `:hover` bajo `@media (hover: hover) and (pointer: fine)`, y bloques separados para **Dirección Principal** y **Referencias Visuales** (texto copiable + botón rápido de llamada).

## 4. Accesibilidad (WCAG 2.2 AA) y Restricciones Anti-Alcance
- Contraste ≥ `4.5:1` texto / ≥ `3:1` controles y foco (`2px #1D5FA7`); nunca depender solo del color; respetar `prefers-reduced-motion`.
- **Prohibiciones visuales estrictas:**
  1. **Cero botones de borrado físico** (sin basureros rojos «Eliminar» — usar «Desactivar», «Cancelar» o «Anular»).
  2. **Cero controles fuera del MVP:** crédito comercial, cuentas por cobrar, transferencias ACH, pasarela/tarjeta web (PAN/CVV), impresión operativa individual de direcciones, WhatsApp/n8n, ElevenLabs ni comisiones por distancia.
  3. **RBAC estricto (`DEC-012`):** en `SCR-15`, exportaciones CSV/PDF de `Clientes` y `Ubicaciones` marcadas como exclusivas de `Administrador General`; en `SCR-18..20`, cero edición administrativa ni exportaciones masivas.
  4. **Prohibido introducir paletas, fuentes o estilos incompatibles** sin actualizar `docs/ux-ui/DESIGN.md`.
