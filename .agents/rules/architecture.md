# Arquitectura y Convenciones — Centro Gas Express (CGE)

> Fuente de verdad: `docs/DECISION-LOG.md` (`PROP-001`, `DEC-001`..`DEC-011`), `docs/PROJECT-OVERVIEW.md` y `docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`.

## Stack Aprobado (`PROP-001`)
- **Estilo:** Monolito modular con frontend y backend separados.
- **Frontend:** Next.js + React + TypeScript (App Router, Server Components por defecto, `"use client"` solo en hojas interactivas).
- **Backend:** NestJS + TypeScript (módulos de dominio desacoplados con DTOs validados y transacciones ACID).
- **Base de datos y ORM:** PostgreSQL + Prisma.
- **Infraestructura:** Docker / Docker Compose.
- **TypeScript estricto:** `strict: true` obligatorio; prohibido `any`, `@ts-ignore` o casts sin validar.

## Portabilidad de PostgreSQL y Regla de Esquema
- **Desarrollo local:** PostgreSQL en `Docker Compose`.
- **Staging / pruebas (opcional):** Supabase **exclusivamente como servidor PostgreSQL estándar**.
  - **Prohibido** acoplarse a `Supabase Auth`, `auth.users`, políticas RLS dependientes de Supabase, Storage SDK o Realtime de Supabase.
- **Destino productivo:** VPS con `Docker Compose`.
- **`prisma/schema.prisma` es la única fuente de verdad del esquema:** si se usa el MCP de Supabase en staging, es **solo para inspección y consultas**; **prohibido ejecutar DDL** (`CREATE`, `ALTER`, `DROP` de tablas/columnas) saltándose Prisma y sus migraciones.

## Separación de Capas del Workspace
- `docs/` — Única fuente de verdad de alcance, decisiones (`DEC-*`, `PROP-*`), requisitos y Gates (`GATE-01`..`07`).
- `.agents/` — Reglas y skills de agentes (nunca importadas por código en tiempo de ejecución).
- Futuro código fuente (solo tras aprobar `GATE-03`): aplicaciones separadas de frontend (`Next.js`) y backend (`NestJS`), más `prisma/` e infraestructura `Docker`.
