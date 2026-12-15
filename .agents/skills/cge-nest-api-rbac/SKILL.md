---
name: cge-nest-api-rbac
description: >-
  Guides NestJS modular monolith backend patterns for Centro Gas Express (CGE):
  DTO validation, JWT auth, RBAC guards for the 3 official roles with
  anti-escalation, ACID transactions, and audit logging.
---

# CGE Backend — NestJS Modular API & RBAC

> **Fuente de verdad:** consultar `docs/analysis/FUNCTIONAL-REQUIREMENTS.md` (`RF-USR`, `RF-CFG`, `RF-PED`, `RF-INV`, `RF-LIQ`, `RF-CAJ`), `docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md` (`RNF-SEG`, `RNF-DAT`, `RNF-PCI`) y `docs/DECISION-LOG.md` (`DEC-007`..`010`). **No duplicar reglas aquí ni escribir código antes de `GATE-03 = APPROVED`.**

## 1. Estructura modular NestJS
- Un módulo por dominio de negocio con fronteras claras (controllers finos, services de aplicación, acceso a datos vía servicio Prisma).
- `ValidationPipe` global estricto (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
- Rechazar valores numéricos negativos inválidos en DTOs comerciales (`RNF-DAT-05`), manteniendo explícitamente separados los DTOs de ajustes financieros auditados.

## 2. Autenticación, RBAC y seguridad
- **JWT + guards en servidor:** nunca confiar en roles, `establishmentId` ni cálculos enviados desde el cliente (`RNF-SEG-01`, `RNF-SEG-02`).
- **3 roles oficiales exactos (`DEC-008`):** `Administrador General`, `Contabilidad`, `Motorizado`.
- **Anti-escalamiento obligatorio (`RNF-SEG-03`):** verificar en backend que `Contabilidad` solo pueda crear cuentas con rol `Motorizado` y reciba `403 Forbidden` al intentar crear otros roles o editar/desactivar/resetear usuarios.
- **Alcance de `Motorizado`:** filtrar consultas por `motorizadoId` del token autenticado y registrar *timestamps* automáticos en cada transición de estado (`RF-MOT-03`).
- **Configuraciones y catálogos:** proteger escritura exclusivamente para `Administrador General` (`RF-CFG-01`, `RF-CAT-01`).
- **Cero PAN/CVV (`RNF-PCI-01`):** prohibido recibir, loggear o persistir datos sensibles de tarjetas en cobros POS presenciales.

## 3. Transacciones ACID y auditoría
- Envolver en `prisma.$transaction()` las operaciones atómicas que impacten simultáneamente ventas/compras, Kardex, devengo de comisiones, liquidaciones y caja (`RNF-DAT-02`).
- Usar desactivación lógica/anulación en lugar de `DELETE` destructivo (`RNF-DAT-03`).
- Registrar eventos de auditoría (actor, rol, establecimiento, fecha, antes/después) en cambios de Configuraciones, usuarios, fusiones de ubicaciones y ajustes (`RNF-AUD-01`).
