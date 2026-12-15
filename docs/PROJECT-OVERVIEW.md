# CGE — Visión General del Proyecto (Project Overview)

- **Estado del documento:** `APROBADO (Línea base GATE-01 y GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/PROJECT-OVERVIEW.md`

---

## 1. Propósito del documento

Este documento establece el contexto de negocio, el modelo organizacional objetivo, la visión arquitectónica de alto nivel y las convenciones documentales obligatorias del sistema integral para **Centro Gas Express (CGE)**.

Actúa como punto de entrada para desarrolladores, analistas y agentes de IA. No duplica el detalle de alcance por fases (ver [`SCOPE.md`](./SCOPE.md)) ni el catálogo normativo de requisitos (ver [`REQUIREMENTS.md`](./REQUIREMENTS.md) y `docs/analysis/`).

---

## 2. Convención obligatoria de estados de certeza

Toda afirmación, requisito o diseño dentro de `docs/` se clasifica explícitamente bajo una de las siguientes cuatro etiquetas:

| Etiqueta | Significado normativo | Regla para agentes posteriores |
| :--- | :--- | :--- |
| **`CONFIRMED`** | Requerimiento confirmado por el cliente o decisión formalmente aprobada. | Puede tomarse como base vinculante de diseño dentro de su fase asignada, respetando las compuertas de [`GATES-REGISTRY.md`](./GATES-REGISTRY.md). |
| **`PROPOSED`** | Propuesta técnica o funcional pendiente de revisión y aprobación formal. | **No convertir en decisión aprobada** hasta contar con confirmación explícita en [`DECISION-LOG.md`](./DECISION-LOG.md). |
| **`PENDING`** | Información que aún debe preguntarse al cliente o verificarse con terceros. | No asumir valores por defecto; consultar [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md). |
| **`OUT OF SCOPE`** | Funcionalidad expresamente excluida de la fase/entrega indicada o prohibida. | No diseñar código, modelos ni integraciones para elementos excluidos de la entrega activa. |

---

## 3. Contexto de negocio y operación

- **`CONFIRMED`** — **Centro Gas Express** requiere un sistema integral para administrar de extremo a extremo su operación comercial, logística, de inventario y administrativa, sin permitir eliminación física destructiva de registros históricos (`DEC-008`).
- **`CONFIRMED`** — Los dominios operativos del **MVP** comprenden los siguientes **13 dominios** (alineados 1:1 con [`SCOPE.md`](./SCOPE.md) §2.1):
  1. Organización y Establecimientos (aislamiento total por sede, `DEC-006`).
  2. Usuarios, roles y permisos RBAC (`Administrador General`, `Contabilidad` y `Motorizado`).
  3. Configuraciones y parámetros administrativos (exclusivo de `Administrador General`, sin valores hardcodeados).
  4. Clientes y domicilios de entrega.
  5. Identificación de ubicaciones y coincidencias de direcciones (`PROP-OQ-006`).
  6. Catálogos de productos, marcas, presentaciones y precios (administración exclusiva de `Administrador General`).
  7. Pedidos y ventas.
  8. Inventario y Kardex (llenos, vacíos por marca/tamaño y estado `DAÑADO / CON FUGA`).
  9. Compras y abastecimiento.
  10. Motorizados y distribución (medición dual de duración: `Asignado → Entregado` y `En camino → Entregado`).
  11. Comisiones y liquidaciones (`10 %` inicial configurable, bolsa única `50/50` editable, `PROP-OQ-004`).
  12. Caja y control administrativo (efectivo `C$`/`USD` y débito presencial `C$`/`USD`, vuelto en `C$`, cierre físico separado; sin crédito comercial ni ACH en MVP).
  13. Dashboard y reportes (exportación tabular en CSV y PDF incorporada al MVP).
- **`CONFIRMED`** — Existen además dos iniciativas clasificadas formalmente para una **Segunda Fase (Post-MVP)** con el fin de no retrasar la entrega del MVP (`DEC-003`, `DEC-004`, `DEC-011`):
  - Impresión operativa de ubicaciones y fichas de dirección/referencias (ver [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md)).
  - Pagos electrónicos en línea con tarjetas, sujetos a investigación y validación directa con proveedores autorizados en Nicaragua (ver [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md) y [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md)).

---

## 4. Modelo organizacional y aislamiento total multi-establecimiento

- **`CONFIRMED`** — **Despliegue inicial (`DEC-001`):** La primera implementación estará destinada a **una organización** y **un establecimiento**: **Centro Gas Express Sutiaba**.
- **`CONFIRMED`** — **Independencia total entre establecimientos (`DEC-006` / `OQ-001` cerrada):** La arquitectura estará preparada desde el inicio para incorporar nuevos establecimientos posteriormente, garantizando que cada establecimiento mantenga **operaciones, inventarios y catálogos propios e independientes** (clientes, ubicaciones, productos, marcas, presentaciones y precios **no se compartirán** entre establecimientos).

---

## 5. Visión tecnológica aprobada

- **`CONFIRMED / APPROVED` (`PROP-001`, `2026-12-15`)** — **Estilo arquitectónico:** Monolito modular, con frontend y backend separados.
- **`CONFIRMED / APPROVED` (`PROP-001`, `2026-12-15`)** — **Stack tecnológico aprobado:**
  - **Frontend:** Next.js, React y TypeScript.
  - **Backend:** NestJS y TypeScript.
  - **Base de datos relacional:** PostgreSQL.
  - **ORM y acceso a datos:** Prisma.
  - **Infraestructura de desarrollo y despliegue:** Docker.

> **Nota de gobernanza (`GATE-03`):** La aprobación formal de `PROP-001` confirma la selección tecnológica y el enfoque arquitectónico general. **No constituye autorización para iniciar codificación** ni implica aprobación automática de los demás entregables de arquitectura (modelo relacional de datos, contratos de módulos/API, matriz RBAC granular y seguridad), los cuales permanecen sujetos a `GATE-03` en [`GATES-REGISTRY.md`](./GATES-REGISTRY.md).

---

## 6. Estructura documental activa y regla contra archivos placeholder

Para mantener `docs/` como una fuente de verdad limpia y libre de ruido, solo existen documentos con contenido verificable correspondientes a la etapa actual:

```text
docs/
├── PROJECT-OVERVIEW.md
├── SCOPE.md
├── REQUIREMENTS.md                          # Índice breve hacia docs/analysis/
├── IMPLEMENTATION-PLAN.md
├── DECISION-LOG.md
├── GATES-REGISTRY.md
├── OPEN-QUESTIONS.md
├── PROJECT-STATE.md
├── analysis/
│   ├── FUNCTIONAL-REQUIREMENTS.md           # Fuente única de requisitos funcionales
│   └── NON-FUNCTIONAL-REQUIREMENTS.md       # Fuente única de requisitos no funcionales
├── modules/
│   ├── locations/
│   │   └── ADDRESS-PRINTING.md              # Segunda Fase (post-MVP)
│   ├── finance/
│   │   └── ONLINE-PAYMENTS.md               # Segunda Fase (flujo interno y PROP-003)
│   └── reports/
│       ├── REPORTING.md                     # Alcance MVP (catálogo de reportes y RBAC)
│       └── EXPORT-FORMATS.md                # Alcance MVP (CSV UTF-8 BOM aprobado y PDF)
└── integrations/
    └── PAYMENT-GATEWAY-RESEARCH.md          # Segunda Fase (investigación de pasarelas en Nicaragua)
```

- **`CONFIRMED` (`DEC-005`)** — **Prohibición de carpetas fantasma:** No deben crearse carpetas ni plantillas vacías para fases futuras (`architecture/`, `ux-ui/`, `testing/`, `infrastructure/`) hasta que se abra formalmente la fase correspondiente.
