---
name: cge-data-prisma-postgres
description: >-
  Guides portable PostgreSQL and Prisma schema design for Centro Gas Express
  (CGE): multi-establishment isolation, soft delete, immutable snapshots,
  Kardex/commission modeling, pg_trgm/unaccent location matching, and strict
  Supabase-as-plain-Postgres portability.
---

# CGE Data — Prisma & PostgreSQL Portátil

> **Fuente de verdad de reglas de negocio:** consultar `docs/DECISION-LOG.md` (`DEC-006`..`010`, `PROP-OQ-004`, `PROP-OQ-006`), `docs/OPEN-QUESTIONS.md` §6 y `docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`. **No duplicar reglas aquí ni generar modelos antes de `GATE-03 = APPROVED`.**

## 1. Portabilidad y disciplina de esquema
- **Entornos:** PostgreSQL en `Docker Compose` (local) → `Supabase` opcional en staging **como PostgreSQL estándar** → `Docker Compose` en VPS (producción).
- **Desacoplamiento estricto:** Prohibido usar `Supabase Auth`, `auth.users`, políticas RLS dependientes de Supabase, Storage SDK o Realtime de Supabase.
- **`prisma/schema.prisma` = única fuente de verdad:** si se usa el MCP de Supabase en staging, es **solo lectura/inspección**; prohibido ejecutar DDL manual (`CREATE`/`ALTER`/`DROP`) fuera de migraciones Prisma.

## 2. Patrones obligatorios de modelado CGE
- **Aislamiento por establecimiento (`DEC-006`):** incluir `establishmentId` e índices compuestos iniciando por `establishmentId` en catálogos maestros, clientes, ubicaciones y tablas operativas/transaccionales.
- **Cero borrado físico (`RNF-DAT-03`):** usar estados lógicos (`isActive` / `status` / `deletedAt` según entidad) y auditoría; restringir `ON DELETE CASCADE` destructivo sobre registros históricos.
- **Snapshots inmutables (`RNF-DAT-04`):** persistir copia del precio unitario, regla/tasa/peso de comisión y tipo de cambio `USD`/`NIO` al crear ventas, devengos y cobros.
- **Precisión numérica (`RNF-DAT-05`):** usar `Decimal` (nunca `Float`) para montos, tasas y tipos de cambio; aplicar `CHECK` constraints donde los negativos no tengan sentido comercial (sin bloquear tablas de ajustes auditados).
- **Ubicaciones y búsqueda (`PROP-OQ-006`):** campos separados para `dirección principal`, `referencias` y texto normalizado; relación `N:M` cliente–ubicación con rol/alias; evaluar `pg_trgm` + `unaccent` para similitud difusa y diccionario cardinal sin mutar el original.
- **Kardex y comisiones (`DEC-007`, `PROP-OQ-004`):** modelar existencias y movimientos inmutables por marca/tamaño/estado (lleno, vacío, dañado/fuga) y participantes de entrega para soportar 1 o 2 motorizados.

## 3. Checklist de revisión
- ¿Aislamiento `establishmentId` completo y sin tablas compartidas entre sedes?
- ¿Cero dependencias de features propietarias de Supabase?
- ¿Todos los históricos protegidos contra `DELETE` y con `Decimal` + *snapshots*?
