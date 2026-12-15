---
name: cge-reports-export
description: >-
  Guides NestJS/TypeScript reporting and export implementation for Centro Gas
  Express (CGE): MVP tabular reports, CSV (UTF-8 BOM, RFC 4180, injection
  safe), PDF generation with initial CGE logo, and strict RBAC/establishment
  scoping.
---

# CGE Reports — Exportaciones CSV & PDF (NestJS / TypeScript)

> **Fuente de verdad:** consultar `docs/modules/reports/REPORTING.md` (catálogo de reportes, filtros, criterios `CA-REP-01..07`) y `docs/modules/reports/EXPORT-FORMATS.md` (convención `PROP-002` y estructura PDF `DEC-011`). **No duplicar el catálogo ni crear código antes de `GATE-03 = APPROVED`.**

## 1. Arquitectura en NestJS / TypeScript
- Generación **exclusivamente en backend** (TypeScript / Node.js) para garantizar consistencia con los datos filtrados, *snapshots* históricos y control RBAC en servidor.
- **CSV:** streaming o buffer en memoria con librería/serializador compatible RFC 4180:
  - Anteponer **BOM UTF-8 (`0xEF 0xBB 0xBF`)** (`RNF-EXP-02`, `PROP-002`).
  - Separador `,`, fechas `DD/MM/AAAA`, monedas `C$` y `USD`, sin filas decorativas antes del encabezado.
  - **Anti CSV Injection:** neutralizar celdas de texto que inicien con `=`, `+`, `-` o `@`.
  - Teléfonos y códigos tratados sin pérdida de ceros a la izquierda.
- **PDF:** generación tabular en TypeScript (ej. PDFKit / Puppeteer HTML-to-PDF según decisión de `GATE-03`):
  - Tipografía UTF-8 embebida (tildes y `ñ`).
  - Logotipo inicial de CGE, establecimiento, título, filtros aplicados, fecha/hora, usuario, tabla con encabezado repetido y paginación `Página X de Y`.
  - **No inventar** RUC, dirección fiscal ni teléfonos (`DEC-011`).

## 2. Seguridad, aislamiento y casos borde
- Aplicar en el servicio el mismo guard RBAC y filtro de `establishmentId` tanto en consulta JSON como en descarga `CSV`/`PDF` (`401`/`403` sin generar archivo si no tiene permiso).
- Si la consulta devuelve 0 filas, emitir CSV válido (BOM + encabezados) o PDF válido con mensaje explícito de sin registros (nunca `HTTP 500`).
- Registrar auditoría de exportación (`RNF-AUD-01`): usuario, rol, establecimiento, tipo, formato y filtros.
- **Frontera MVP:** El reporte de Ubicaciones es listado tabular estadístico; NO implementar fichas operativas individuales de impresión (Segunda Fase, `GATE-06`).
