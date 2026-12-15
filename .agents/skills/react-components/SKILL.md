---
name: react-components
description: >-
  Converts approved Stitch designs into modular Next.js App Router React
  components styled with Tailwind CSS and shadcn/ui, connected to NestJS REST
  APIs in Centro Gas Express (CGE).
---

# Stitch to Next.js Components — Centro Gas Express (`CGE`)

Transforma pantallas aprobadas en Stitch (`GATE-04`) en componentes React modulares para el frontend **Next.js + Tailwind + shadcn/ui** de CGE.

## Flujo de ejecución
1. **Recuperación desde Stitch MCP:** Obtener metadatos y capturas de las pantallas aprobadas en Stitch (`get_screen` / `get_project`). Si ya existen archivos locales en `.stitch/designs/`, preguntar antes de sobrescribir.
2. **Sincronización de tokens:** Extraer colores, tipografía, espaciado y radios desde el diseño aprobado y consolidarlos en variables CSS semánticas de Tailwind (sin valores hex hardcodeados en componentes).
3. **Arquitectura modular (`Next.js` App Router):**
   - Dividir cada pantalla en primitivos reutilizables (`shadcn/ui`), componentes de dominio y hojas `"use client"` mínimas.
   - Reemplazar todo enlace placeholder (`href="#"`) por rutas reales usando `next/link`.
   - Tipar explícitamente `Props` en TypeScript estricto (`strict: true`, cero `any`).
   - Conectar formularios, tablas y acciones a hooks/clientes tipados que consuman la API REST de **NestJS** (sin datos ficticios en producción ni salida Vite/React Router).
4. **Higiene CGE:**
   - Respetar visibilidad por rol (`Administrador General`, `Contabilidad`, `Motorizado`).
   - Sin botones de borrado físico destructivo (`RNF-DAT-03`).
   - Incluir estados de carga (skeletons), vacío y error claros en español operativo.
5. **Verificación:** Validar compilación TypeScript y revisión visual responsive (móvil `375px` para `Motorizado`, escritorio `1280px–1440px` para backoffice).
