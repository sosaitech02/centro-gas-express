---
name: taste-design
description: >-
  Semantic design system guidelines for Google Stitch tailored to Centro Gas
  Express (CGE): high-legibility operational backoffice, fluid interaction,
  scannable tables/forms, and ergonomic mobile courier flows.
---

# Design Taste — Centro Gas Express (`CGE`)

Guía para producir archivos `DESIGN.md` en Google Stitch enfocados en **excelencia de interacción, claridad operativa y alta legibilidad** para un sistema interno de distribución de gas (sin estética genérica ni adornos de landing comercial).

## Principios visuales y de interacción
1. **Atmósfera operativa equilibrada:**
   - **Backoffice (`Administrador General`, `Contabilidad`):** densidad media-alta legible (*Daily App / Operational Balance*), jerarquía clara para tablas de pedidos, Kardex, caja y reportes, y formularios rápidos sin ruido visual.
   - **Móvil (`Motorizado`):** densidad baja-media de alta legibilidad bajo luz exterior, acciones primarias grandes (≥ 44px) y estado del pedido inequívoco (`En camino` / `Entregado`).
2. **Color calibrado y semántica:**
   - Bases neutras limpias con un único color de marca/acento controlado (sin degradados neón/violeta ni negro puro `#000000`).
   - Estados operativos siempre reforzados con texto + ícono (nunca solo color): lleno/vacío/dañado, pendiente/en camino/entregado, cobrado/anulado.
3. **Tipografía para datos:**
   - Pairing sans-serif técnico limpio con fuente **monoespaciada / `tabular-nums`** obligatoria para montos (`C$`, `USD`), cantidades de cilindros, porcentajes, duraciones y fechas (`DD/MM/AAAA`).
   - Contraste WCAG AA (≥ 4.5:1) y escalado legible desde móvil (`375px`) hasta escritorio (`1440px`).
4. **Componentes y fluidez:**
   - Botones con feedback táctil inmediato (`transform`/`opacity`), foco de teclado claro (`focus-visible`) y estados `loading` con skeletons geométricos.
   - Tablas con alineación consistente (texto izquierda, fechas/estados centro, montos derecha) y filtros compactos.
   - Formularios con etiquetas visibles arriba del input, validación inline en español y prevención de errores (sin valores negativos inválidos).
5. **Anti-patrones prohibidos:**
   - Cero métricas o KPIs inventados (usar etiquetas `[métrica]` en mockups cuando no exista dato real).
   - Cero ruido editorial de portafolio/marketing, cursores custom, 3D/WebGL o animaciones pesadas que frenen la operación.
   - Cero controles fuera del MVP (crédito comercial, pagos en línea, impresión operativa de ubicaciones).

## Estructura esperada de `DESIGN.md`
1. Atmósfera y objetivos por rol (backoffice vs. móvil motorizado).
2. Paleta de colores con códigos hex, rol funcional y contraste verificado.
3. Reglas tipográficas (`tabular-nums`, escala responsiva).
4. Componentes clave (tablas, formularios, tarjetas KPI, badges de estado, modales de confirmación).
5. Layouts responsive (`375px`, `768px`, `1280px`, `1440px`) y navegación por rol.
6. Micro-interacciones sobrias y accesibilidad (`prefers-reduced-motion`).
7. Anti-patrones explícitos.
