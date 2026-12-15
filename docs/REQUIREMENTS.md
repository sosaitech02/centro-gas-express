# CGE — Índice de Requisitos (Requirements Index)

- **Estado del documento:** `APROBADO (Línea base GATE-01 y GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/REQUIREMENTS.md`

---

## Propósito y regla contra duplicación

Con el fin de garantizar una **única fuente de verdad** dentro del repositorio, este archivo actúa exclusivamente como **índice de navegación** hacia los catálogos canónicos de requisitos y las especificaciones funcionales por módulo.

> **Regla documental (`DEC-005`):** No agregar ni duplicar enunciados de requisitos en este archivo. Toda alta o modificación de requisitos debe realizarse directamente en `docs/analysis/` o en el documento especializado del módulo correspondiente.

---

## 1. Catálogos canónicos de requisitos (`docs/analysis/`)

1. **[Requisitos Funcionales (`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`)](./analysis/FUNCTIONAL-REQUIREMENTS.md)**
   - Catálogo numerado de requisitos funcionales del MVP (`RF-ORG`, `RF-USR`, `RF-CFG`, `RF-CLI`, `RF-LOC`, `RF-CAT`, `RF-PED`, `RF-INV`, `RF-COM`, `RF-MOT`, `RF-LIQ`, `RF-CAJ`, `RF-DSH`, `RF-REP`) y de Segunda Fase (`RF-IMP`, `RF-PAG`), etiquetados con `CONFIRMED`, `PROPOSED`, `PENDING` u `OUT OF SCOPE`.
2. **[Requisitos No Funcionales (`docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`)](./analysis/NON-FUNCTIONAL-REQUIREMENTS.md)**
   - Restricciones transversales de aislamiento integral multi-establecimiento, stack modular aprobado (`PROP-001`), RBAC y salvaguarda anti-escalamiento, seguridad de datos de tarjetas y máquina de estados futura (`PROP-003`), prohibición de borrado destructivo, *snapshots* históricos, validación numérica y convención aprobada de exportación (`CSV UTF-8 con BOM` `PROP-002` y `PDF`).

---

## 2. Especificaciones especializadas de módulos e integraciones

| Dominio | Documento especializado | Fase objetivo | Alcance exacto del documento |
| :--- | :--- | :--- | :--- |
| **Reportes y Exportaciones** | [`docs/modules/reports/REPORTING.md`](./modules/reports/REPORTING.md) | **MVP** (`CONFIRMED`) | Catálogo de los 10 dominios de reportes, filtros aplicables, reglas RBAC y criterios de aceptación. |
| **Formatos de Salida** | [`docs/modules/reports/EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md) | **MVP** (`CONFIRMED`) | Convención aprobada CSV (`UTF-8 con BOM`, `,`, `DD/MM/AAAA`, `C$`/`USD`) y estructura PDF tabular con logotipo inicial. |
| **Impresión de Ubicaciones** | [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md) | **Segunda Fase / Post-MVP** (`CONFIRMED`) | Ficha individual imprimible, separación dirección principal vs. referencias, selección manual y pendientes diferidos (`OQ-009`, `OQ-010`). |
| **Pagos Electrónicos (Flujo interno)** | [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md) | **Segunda Fase / Post-MVP** (`CONFIRMED`) | Flujo interno futuro, máquina de estados aprobada (`PROP-003`), reglas de seguridad, conciliación y comprobantes PDF. |
| **Investigación de Pasarelas (Nicaragua)** | [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md) | **Segunda Fase / Investigación** (`PENDING`) | Marco regulatorio BCN, fuentes oficiales verificadas e información preliminar de BAC Credomatic pendiente de validación bancaria. |

---

## 3. Documentos relacionados de control

- Delimitación de alcance por fases y exclusiones: [`SCOPE.md`](./SCOPE.md).
- Plan maestro de implementación: [`IMPLEMENTATION-PLAN.md`](./IMPLEMENTATION-PLAN.md).
- Decisiones confirmadas y propuestas técnicas aprobadas/en validación: [`DECISION-LOG.md`](./DECISION-LOG.md).
- Respuestas del cliente, preguntas abiertas y propuestas `PROP-OQ-006` / `PROP-OQ-004`: [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md).
