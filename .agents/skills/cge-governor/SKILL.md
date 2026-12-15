---
name: cge-governor
description: >-
  Unified orchestrator and workflow governor for Centro Gas Express (CGE).
  Reads docs/PROJECT-STATE.md and docs/GATES-REGISTRY.md first, routes tasks
  across 5 official branches, enforces GATE-01..07 and BLOCKED_BY_GOVERNANCE,
  and applies strict token-saving DO-NOT-BULK-LOAD rules.
---

# CGE Governor — Orquestador y Gobernanza

Único punto de entrada para coordinar tareas, validar Gates (`GATE-01`..`07`) y ahorrar tokens en **Centro Gas Express (`CGE`)**.

## 1. Lectura mínima obligatoria al iniciar
Leer **únicamente** estos dos archivos antes de planificar o explorar:
- `docs/PROJECT-STATE.md`
- `docs/GATES-REGISTRY.md`

Consultar `docs/DECISION-LOG.md`, `docs/SCOPE.md`, `docs/OPEN-QUESTIONS.md` o `docs/analysis/*` **solo** cuando la tarea afecte ese dominio específico.

## 2. Mapa de enrutamiento (5 ramas)
| Rama | Skill primaria | Apoyo bajo demanda |
| :--- | :--- | :--- |
| **1. Gobierno / Docs** | `cge-governor` | `skill-creator` |
| **2. Arquitectura / Datos** | `cge-data-prisma-postgres` | `.agents/rules/architecture.md` |
| **3. Backend / API / RBAC** | `cge-nest-api-rbac` | `cge-reports-export`, `cge-data-prisma-postgres` |
| **4. Frontend / Stitch / Interacción** | `frontend-architect`, `ui-ux-craft` | `generate-design`, `manage-design-system`, `design-md`, `taste-design`, `react-components`, `shadcn-ui`, `mobile-native`, `animate`, `ui-audit` |
| **5. QA / Gates** | `cge-qa-gate` | `ui-audit`, `webapp-testing`, `web-design-guidelines` |

## 3. Reglas de bloqueo (`BLOCKED_BY_GOVERNANCE`)
Detener inmediatamente **sin modificar archivos** y responder `BLOCKED_BY_GOVERNANCE` (citando Gate/regla y ruta de desbloqueo) si una solicitud intenta:
1. Crear código fuente, `prisma/schema.prisma`, migraciones, dependencias o infraestructura antes de que **`GATE-03`** esté `APPROVED` en `docs/GATES-REGISTRY.md`.
2. Incluir elementos `OUT OF SCOPE` del MVP definidos en `.agents/rules/scope-guard.md` y `docs/SCOPE.md`.
3. Inferir aprobaciones de Gates o contradecir decisiones `DEC-*` / `PROP-*` en `docs/DECISION-LOG.md`.
4. Ejecutar DDL directo sobre PostgreSQL/Supabase saltándose Prisma (`.agents/rules/architecture.md`).

## 4. Política estricta de ahorro de tokens (`DO-NOT-BULK-LOAD`)
**PROHIBIDO** leer carpetas completas o volcar archivos extensos en contexto de:
- `modern-web-guidance` — solo buscar y leer la guía puntual requerida en tareas frontend.
- `vercel-react-best-practices` — solo `SKILL.md` o 1 regla específica; nunca `AGENTS.md`.
- `vercel-composition-patterns` — solo `SKILL.md` o 1 regla específica; nunca `AGENTS.md`.
- `skill-creator` — solo al crear o auditar skills.
- `animate/references/*` — solo al afinar pulido de interacción o rendimiento de frames.

## 5. Cierre obligatorio
Reportar brevemente: archivos modificados, evidencia real verificada, estado vigente de Gates afectados y cumplimiento de restricciones.
