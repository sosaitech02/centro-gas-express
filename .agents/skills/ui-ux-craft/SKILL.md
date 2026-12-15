---
name: ui-ux-craft
description: >-
  Enforces visual hierarchy, mobile-first layout, Tailwind CSS tokens,
  accessible shadcn/ui components, WCAG AA contrast, and operational clarity
  for Centro Gas Express (CGE) backoffice and mobile courier views.
---

# UI/UX Craft — Centro Gas Express (`CGE`)

## Responsabilidades
- Diseñar y refinar vistas operativas y componentes (`Next.js` + `React` + `Tailwind` + `shadcn/ui`) consumiendo la API REST de `NestJS`.
- Priorizar rapidez operativa, legibilidad en tablas/formularios densos y ergonomía táctil para los 3 roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`).

## Reglas de ejecución
1. **Mobile-first real:** Diseñar el flujo de `Motorizado` primero para móvil (375px–390px, objetivos táctiles ≥ 44px, sin scroll horizontal); backoffice (`Administrador General`, `Contabilidad`) optimizado para escritorio (1280px–1440px) y tablet.
2. **Tokens y shadcn/ui:** Reutilizar primitivos accesibles con variables semánticas de color/superficie (sin colores hex hardcodeados).
3. **Accesibilidad WCAG AA:** Contraste ≥ 4.5:1 en texto normal y ≥ 3:1 en controles UI, navegación por teclado con `focus-visible`, etiquetas `<label>` vinculadas y HTML semántico.
4. **Cero valores mágicos y UX segura:** Validar campos numéricos en UI (impidiendo negativos inválidos, alineado con `RNF-DAT-05`), usar desactivación lógica (sin botones de borrado físico destructivo, `RNF-DAT-03`) y reflejar claramente estados de pedidos/Kardex/caja.
5. **Movimiento sobrio:** Usar transiciones ligeras (`transform`/`opacity`) respetando `prefers-reduced-motion`. Para pulido puntual, consultar bajo demanda `.agents/skills/animate/SKILL.md`.
6. **Flujo Stitch (`GATE-04`):** Seguir `generate-design` → `taste-design` / `design-md` → `manage-design-system` → `react-components` / `shadcn-ui`.
7. **Idioma:** Textos claros en español operativo; prohibido hardcodear reglas de negocio (tasas, tipos de cambio, comisiones vienen del API/Configuraciones).
