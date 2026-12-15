---
name: cge-qa-gate
description: >-
  Structured QA and Gate audit workflow for Centro Gas Express (CGE): emits
  PASS/FAIL verdicts, validates docs/ integrity (links and canonical IDs),
  checks MVP scope compliance, and defines Jest/Playwright test strategy per
  official role.
---

# CGE QA & Gate Audit

Unifica el antiguo checklist de `pre-deploy` adaptado a **Centro Gas Express (`CGE`)** para auditar Gates (`GATE-01`..`07`), integridad documental y calidad pre-entrega.

## 1. Auditoría documental y de alcance
- Verificar **enlaces relativos Markdown** (`0` rotos) e **IDs canónicos** (`RF-*`, `RNF-*`, `DEC-*`, `PROP-*`, `OQ-*`, `CA-*`, `GATE-*`: `0` huérfanos).
- Comprobar que no existan elementos `OUT OF SCOPE` del MVP (`.agents/rules/scope-guard.md`), ni promesas de funcionalidades de Segunda Fase (`GATE-06`/`07`).
- Verificar que no se hayan inferido aprobaciones ni adelantado trabajo sobre un Gate en `PENDING` (`docs/GATES-REGISTRY.md`).

## 2. Estrategia técnica de pruebas (tras `GATE-03` y código activo)
- **Compilación y calidad:** ejecutar `typecheck`, `lint`, `build` y `git status` en frontend y backend (reportar salidas reales; nunca omitir errores).
- **Pruebas backend (`Jest`):**
  - Transacciones ACID de inventario/Kardex (intercambio, venta completa, dañado/fuga).
  - Cálculo de comisiones (`10 %` configurable, bolsa única `50/50`, redondeo *mitad hacia arriba*, `0` en fallidas/canceladas, liquidación inmutable).
  - Caja multimoneda (vuelto de `USD` en `C$`, *snapshot* de tipo de cambio, cierre físico separado, rechazo de crédito comercial y negativos inválidos).
  - Exportaciones CSV (`UTF-8 BOM`, `,`, `DD/MM/AAAA`, anti CSV Injection) y PDF.
- **Matriz de seguridad RBAC (pruebas por los 3 roles):**
  - `Administrador General`, `Contabilidad` (bloqueo `403` al crear roles ≠ `Motorizado`, editar usuarios, catálogos o Configuraciones) y `Motorizado` (acceso solo a pedidos propios).
  - Aislamiento estricto por `establishmentId` (`DEC-006`).
- **E2E / UI (`Playwright` vía `webapp-testing`):** flujos críticos de backoffice (`1280px–1440px`) y flujo móvil del motorizado (`375px`).

## 3. Veredicto obligatorio
Entregar tabla `Criterio | Veredicto (PASS / FAIL / WARN) | Evidencia exacta`. Bloquear aprobación de Gate o merge si existe cualquier `FAIL`.
