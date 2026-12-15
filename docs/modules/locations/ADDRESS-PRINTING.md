# CGE — Impresión Operativa de Ubicaciones (Funcionalidad Futura — Segunda Fase)

- **Estado del documento:** `BORRADOR (Estructura en línea base GATE-01)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/modules/locations/ADDRESS-PRINTING.md`
- **Clasificación de alcance:** `SEGUNDA FASE / POST-MVP` (`CONFIRMED` como requerimiento futuro; **`OUT OF SCOPE` para el MVP**)

---

## 1. Propósito, frontera exacta con el MVP y priorización

Este documento especifica los requerimientos funcionales de **Impresión Operativa de Ubicaciones** previstos para una **segunda fase posterior al MVP**.

> **Distinción obligatoria frente al Reporte de Ubicaciones del MVP (sin contradicción):**
> - **MVP ([`REPORTING.md`](../reports/REPORTING.md)):** Entrega un **listado tabular estadístico de ubicaciones y demanda exportable a CSV/PDF**, orientado a análisis administrativo y control gerencial.
> - **Segunda Fase / Post-MVP (este documento):** Entrega una **ficha individual imprimible de dirección + referencias para uso de recepción/despacho y selección manual de direcciones para impresión en papel**.

- **`CONFIRMED` (`DEC-011`, `2026-12-15`):** Las preguntas abiertas propias de este módulo (`OQ-009` y `OQ-010`) se conservan formalmente para abordarse en la **Segunda Fase**, de modo que no retrasen ni condicionen la entrega y presentación del MVP.

---

## 2. Preparación desde el MVP para evitar retrabajo

Aunque las vistas y motores de impresión operativa de fichas NO se implementan en el MVP, el modelo de ubicaciones del MVP respeta los invariantes necesarios para habilitar esta fase futura sin migraciones destructivas:

- **`CONFIRMED`** (`RF-LOC-01`, `RNF-DAT-01`) — El registro de ubicaciones conserva desde el origen una **separación clara entre la dirección principal y las referencias adicionales**, evitando mezclarlas en un solo campo de texto libre.
- **`CONFIRMED`** (`DEC-006`, `RF-ORG-03`) — Las ubicaciones pertenecen de forma independiente a cada establecimiento (`establishment_id`), sin compartirse entre sedes.
- **`PROPOSED`** (`RF-LOC-03`) — Contemplar en el modelo de ubicación los campos opcionales del responsable/contacto cuando aplique, conforme se defina `OQ-010` en Segunda Fase.

---

## 3. Requerimientos funcionales de la Segunda Fase (`CONFIRMED` como alcance post-MVP)

Cuando se habilite esta fase tras aprobar `GATE-06`, el módulo deberá cubrir:

### 3.1. Impresión individual de una ubicación (`RF-IMP-01`)
- **`CONFIRMED` (Futuro)** — Permitir disparar la impresión directa o vista previa imprimible de una ubicación específica desde su detalle operativo o flujo de atención.

### 3.2. Ficha imprimible con jerarquía entre dirección principal y referencias (`RF-IMP-02`)
- **`CONFIRMED` (Futuro)** — La ficha imprimible deberá presentar visualmente diferenciados:
  1. **Dirección principal:** Barrio/reparto/sector, calle o punto base estructurado (por ejemplo, referencias viales típicas en León / Sutiaba).
  2. **Referencias adicionales:** Señas particulares complementarias (color de vivienda, puntos de referencia cercanos, instrucciones de acceso) en un bloque claramente separado de la dirección principal.
  3. Identificador o código legible de la ubicación / establecimiento cuando corresponda.

### 3.3. Inclusión condicional de información del responsable (`RF-IMP-03`)
- **`CONFIRMED` (Futuro)** — La ficha imprimible incluirá información del responsable de la ubicación **cuando corresponda**.
- **`PENDING` (Fase 2 — `OQ-010`)** — Confirmar en Segunda Fase con el cliente qué criterios determinan cuándo corresponde mostrar al responsable y qué campos exactos deben imprimirse (nombre, teléfono, cargo).

### 3.4. Impresión de listados filtrados (`RF-IMP-04`)
- **`CONFIRMED` (Futuro)** — Permitir filtrar el padrón de ubicaciones del establecimiento y generar una salida optimizada para impresión en papel de dicho conjunto filtrado.

### 3.5. Exportación a PDF de ubicaciones seleccionadas manualmente (`RF-IMP-05`)
- **`CONFIRMED` (Futuro)** — Permitir al operador marcar manualmente ubicaciones específicas dentro de un listado y exportar únicamente las ubicaciones seleccionadas a un documento **PDF** listo para impresión.

---

## 4. Restricciones sobre hardware, soporte físico y seguridad

1. **`PENDING` (Fase 2) — No asumir etiquetas térmicas ni hardware especializado (`RF-IMP-06`, `OQ-009`):**
   - No debe asumirse que el cliente utilizará impresoras térmicas de etiquetas, comandera POS de 58mm/80mm, protocolos ZPL/ESC-POS ni hardware dedicado.
   - El tipo de papel y mecanismo de impresión permanecen pendientes para Segunda Fase (`GATE-06`).
2. **`CONFIRMED` — Respeto de RBAC, no borrado destructivo y aislamiento por establecimiento:**
   - En coherencia con `DEC-006`, `DEC-008`, `RNF-SEG-01` y `RNF-ARQ-01`, solo roles autorizados dentro del establecimiento correspondiente podrán visualizar, imprimir o exportar fichas de ubicaciones.

---

## 5. Criterios de aceptación (para Segunda Fase Post-MVP)

| ID | Criterio de aceptación verificable (Post-MVP, posterior a `GATE-06`) |
| :--- | :--- |
| **`CA-IMP-01`** | El usuario autorizado puede generar e imprimir la ficha individual de una ubicación con un flujo directo y legible en el formato de papel confirmado en `GATE-06`. |
| **`CA-IMP-02`** | Tanto en la ficha individual como en el PDF de ubicaciones seleccionadas, la **dirección principal** y las **referencias adicionales** aparecen en bloques separados sin truncarse ni fusionarse. |
| **`CA-IMP-03`** | Los datos del responsable se muestran únicamente cuando se cumple la regla confirmada en `OQ-010` y se omiten limpiamente cuando no corresponda. |
| **`CA-IMP-04`** | El usuario puede filtrar ubicaciones del establecimiento e imprimir el listado filtrado, o seleccionar manualmente registros puntuales y exportarlos a un archivo PDF imprimible. |
| **`CA-IMP-05`** | Toda acción de impresión o exportación PDF valida permisos RBAC y alcance de establecimiento en el servidor. |
