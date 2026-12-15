---
name: ui-audit
description: >-
  Audits responsive layout (mobile courier 375px and desktop backoffice 1440px),
  WCAG AA contrast, keyboard accessibility, role-based UI visibility, and
  operational form hygiene in Centro Gas Express (CGE).
---

# UI Audit — Centro Gas Express (`CGE`)

Audita componentes y vistas del frontend `Next.js` para los 3 roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`).

## Secuencia de auditoría
1. **Ergonomía por rol y viewport (`ui-ux-craft` + `mobile-native`):**
   - `Motorizado`: validar en móvil (`375px`) sin overflow horizontal, objetivos táctiles ≥ 44px y transición rápida `En camino` / `Entregado`.
   - `Administrador General` y `Contabilidad`: validar tablas densas, formularios de pedidos/caja/Kardex y filtros en tablet (`768px`) y escritorio (`1280px–1440px`).
2. **Accesibilidad WCAG AA (`web-design-guidelines`):**
   - Contraste de texto, estados, badges y `focus-visible`; HTML semántico y `aria-label` en botones de solo ícono; respeto a `prefers-reduced-motion`.
3. **Coherencia funcional y seguridad visual:**
   - Verificar que no existan botones de borrado físico destructivo (`RNF-DAT-03`).
   - Verificar que `Contabilidad` no vea acciones de catálogos maestros, Configuraciones ni creación de roles distintos a `Motorizado` (`RNF-SEG-03`).
   - Verificar que no aparezcan controles de crédito comercial, pagos en línea ni impresión operativa de ubicaciones (excluidos del MVP).
4. **Rendimiento y plataforma web:**
   - Detectar `"use client"` innecesarios y waterfalls de fetch hacia `NestJS`. Consultar bajo demanda `modern-web-guidance` o `webapp-testing` (Playwright) cuando el servidor local esté activo.
5. **Reporte:** Entregar hallazgos por severidad (`Crítico`, `Mejora`, `Pulido`) con archivo exacto y corrección recomendada.
