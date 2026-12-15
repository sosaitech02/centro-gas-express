---
name: frontend-architect
description: >-
  Guides Next.js App Router architecture, React Server/Client boundaries,
  strict TypeScript, typed REST API client consuming NestJS, and route-level
  auth guards in Centro Gas Express (CGE).
---

# Frontend Architect — Centro Gas Express (`CGE`)

> Reglas base: `.agents/rules/architecture.md` y `.agents/rules/scope-guard.md`. No crear código antes de aprobar `GATE-03`.

## Responsabilidades
- Estructurar la aplicación `Next.js` (App Router, `React`, `TypeScript` estricto) separada del backend `NestJS`.
- Definir cliente HTTP/REST tipado, manejo de sesión autenticada, protección de rutas por los 3 roles oficiales y boundaries claros entre Server y Client Components.

## Reglas de ejecución
1. **Server Components por defecto:** Mantener layouts, páginas y lecturas iniciales en el servidor cuando corresponda; aislar `"use client"` al componente interactivo mínimo (formularios, filtros, tablas interactivas, controles de `Motorizado`).
2. **Cliente REST hacia NestJS:** Toda operación de negocio, cálculo financiero, RBAC y exportación CSV/PDF se delega al backend `NestJS`. El frontend valida UX, pero **nunca** es la autoridad de permisos ni de cálculos críticos.
3. **Tipado estricto:** `strict: true`, cero `any`, validación de respuestas/formularios en fronteras con esquemas explícitos.
4. **Separación por rol y establecimiento:** Estructurar rutas/layouts diferenciando backoffice (`Administrador General`, `Contabilidad`) y vista móvil operativa (`Motorizado`), manteniendo contexto explícito de establecimiento (`DEC-006`).
5. **Cero valores hardcodeados:** Tasas de comisión, reparto, tipo de cambio y umbrales se obtienen desde el API de Configuraciones (`RF-CFG-02`).
6. **Rendimiento y composición:** Consultar bajo demanda (solo regla puntual, nunca `AGENTS.md` completo) `.agents/skills/vercel-react-best-practices/SKILL.md` y `.agents/skills/vercel-composition-patterns/SKILL.md`.
