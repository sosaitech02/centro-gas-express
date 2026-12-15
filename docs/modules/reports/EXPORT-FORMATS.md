# CGE — Especificación de Formatos de Exportación (CSV y PDF)

- **Estado del documento:** `APROBADO (Línea base GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/modules/reports/EXPORT-FORMATS.md`
- **Clasificación de alcance:** `MVP` (`CONFIRMED` en alcance y en convención CSV `PROP-002`/`OQ-007`; identidad institucional inicial PDF desbloqueada vía `OQ-008`/`DEC-011`)

---

## 1. Propósito y frontera documental

Este documento define las reglas técnicas, visuales y de interoperabilidad para la generación de archivos **CSV** y **PDF** del módulo de reportes del **MVP** ([`REPORTING.md`](./REPORTING.md)).

- **Qué cubre este documento:** Codificación de texto, separadores, formato de fechas y monedas, manejo de caracteres del español, estructura de encabezados, formato tabular PDF, nomenclatura de archivos y protección frente a corrupción o inyección de fórmulas.
- **Qué NO cubre este documento:**
  - Qué permisos o filtros corresponden a cada reporte de negocio (ver [`REPORTING.md`](./REPORTING.md)).
  - El diseño de fichas operativas individuales de direcciones para despacho en Segunda Fase (ver [`docs/modules/locations/ADDRESS-PRINTING.md`](../locations/ADDRESS-PRINTING.md)).
  - El diseño de comprobantes individuales de pago electrónico en Segunda Fase (ver [`docs/modules/finance/ONLINE-PAYMENTS.md`](../finance/ONLINE-PAYMENTS.md)).

---

## 2. Principios generales de salida (`CONFIRMED`)

- **`CONFIRMED`** — Todos los reportes del MVP deberán ofrecer formatos de salida **consistentes y legibles** (`RF-REP-05`, `RNF-EXP-01`).
- **`CONFIRMED`** — Los nombres de columnas y etiquetas visibles para usuarios finales deberán presentarse en español claro, evitando exponer identificadores técnicos internos crudos (como UUIDs de base de datos) salvo cuando exista un código operativo legible para negocio.

---

## 3. Especificación técnica aprobada para exportaciones CSV (`CONFIRMED`)

Mediante las respuestas del cliente a `OQ-007` y la aprobación formal de `PROP-002` (`2026-12-15`, [`DECISION-LOG.md`](../../DECISION-LOG.md)), rige la siguiente convención obligatoria:

### 3.1. Codificación, separador y convenciones regionales (`CONFIRMED` — `PROP-002`, `OQ-007`)
- **`CONFIRMED`** — **Codificación:** `UTF-8 con BOM` (secuencia inicial de bytes `0xEF 0xBB 0xBF`).
  - **Motivo técnico:** Garantiza que Microsoft Excel sobre Windows abra directamente vocales tildadas y la letra `ñ` (*Sutiaba*, *dirección*, *comisión*, *año*, *Nicaragua*) sin corrupción ANSI (`Windows-1252`).
- **`CONFIRMED`** — **Separador de campos:** coma (`,`).
- **`CONFIRMED`** — **Formato de fecha:** `DD/MM/AAAA`.
- **`CONFIRMED`** — **Representación de monedas:** `C$` (para córdobas `NIO`) y `USD` (para dólares estadounidenses).
- **`PROPOSED`** — **Tipo MIME HTTP:** `text/csv; charset=utf-8` con encabezado `Content-Disposition: attachment; filename="..."`.

### 3.2. Estructura, escape RFC 4180 y seguridad contra CSV Injection (`CONFIRMED`)
- **`CONFIRMED`** — **Primera fila de encabezados:** Fila única con nombres de columna legibles, sin celdas combinadas ni filas decorativas previas que impidan ordenar o filtrar tablas directamente en Excel o herramientas contables.
- **`CONFIRMED`** — **Escape estándar (RFC 4180):**
  - Todo campo que contenga comas (`,`), comillas dobles (`"`) o saltos de línea se encerrará entre comillas dobles, duplicando comillas internas (`""`).
  - Números telefónicos o códigos con ceros a la izquierda se formatearán de forma segura sin pérdida de dígitos.
- **`CONFIRMED`** — **Prevención de inyección de fórmulas (CSV Injection):**
  - Todo campo textual ingresado por usuarios (nombres, direcciones, referencias, observaciones) que inicie con `=`, `+`, `-` o `@` deberá neutralizarse al exportar a CSV (por ejemplo, anteponiendo apóstrofe o prefijo seguro) para impedir la ejecución accidental de fórmulas en hojas de cálculo.

---

## 4. Especificación para exportaciones PDF (Reportes Tabulares MVP)

### 4.1. Identidad institucional mínima y estructura (`CONFIRMED` / diseño detallado diferido)

Conforme a la respuesta del cliente en `OQ-008` (`DEC-011`, `2026-12-15`):
- **`CONFIRMED` — Elemento institucional inicial del MVP:** El encabezado de los reportes PDF del MVP incorporará como identidad institucional el **logotipo de Centro Gas Express** junto con los metadatos operativos del reporte.
- **`CONFIRMED` — No bloqueo por datos fiscales o diseño detallado:** La ausencia inicial de RUC, dirección fiscal, teléfonos institucionales, bloques de firma o maquetación gráfica avanzada **no bloquea** el desarrollo modular del MVP; dichos elementos quedan diferidos a una etapa posterior (`PENDING` entrega del archivo gráfico del logotipo oficial en `OQ-008`). **Queda prohibido inventar RUC, teléfonos o datos legales.**

Cada documento PDF tabular del MVP mantendrá cuatro bloques consistentes:

1. **Encabezado del reporte (`CONFIRMED` en contenido mínimo):**
   - **Logotipo de Centro Gas Express**, nombre de la organización y del establecimiento filtrado (ej. **Centro Gas Express Sutiaba**).
   - Título exacto del reporte (ej. *Reporte de Kardex*, *Reporte de Ventas*, *Reporte Estadístico de Ubicaciones*).
   - Resumen explícito de los filtros aplicados (rango de fechas `DD/MM/AAAA` y dimensiones activas).
   - Fecha/hora exacta de generación y usuario que emitió la exportación.
2. **Cuerpo tabular (`CONFIRMED`):**
   - Tabla con encabezados repetidos automáticamente al iniciar cada nueva página.
   - Tipografía con soporte completo de caracteres en español (UTF-8 embebido), alineación izquierda para textos, centrada para fechas/estados cortos y derecha para cantidades/montos numéricos (`C$` / `USD`).
   - Orientación vertical (*Portrait*) o apaisada (*Landscape*) definida de manera consistente según la densidad de columnas del reporte para evitar truncamiento ilegible.
3. **Bloque de resumen / totales (`PROPOSED`):**
   - Totales de cierre al final del listado cuando el dominio lo amerite (ej. total de ventas, conteo de pedidos, total de comisiones, resumen de caja por divisa `C$` / `USD`).
4. **Pie de página (`PROPOSED`):**
   - Numeración paginada con total (`Página X de Y`) e identificador del sistema/establecimiento.

---

## 5. Nomenclatura de archivos y casos borde (`PROPOSED`)

- **`PROPOSED`** — **Patrón de nombre de archivo descargado:**
  - `cge_<slug-establecimiento>_<slug-reporte>_<YYYYMMDD-HHmm>.<csv|pdf>`
  - Ejemplo: `cge_sutiaba_ventas_20261215-1030.csv` / `cge_sutiaba_kardex_20261215-1030.pdf`.
- **`PROPOSED`** — **Comportamiento sin registros:**
  - Si la consulta filtrada devuelve 0 filas y el usuario solicita exportar:
    - En **CSV**: archivo válido con `UTF-8 con BOM` conteniendo únicamente la fila de encabezados separados por coma.
    - En **PDF**: documento válido con logotipo/encabezado de filtros aplicados y leyenda explícita *"Sin registros para los criterios seleccionados"*.
