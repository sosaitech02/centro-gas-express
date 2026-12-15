# CGE — Alcance del Proyecto y Clasificación por Fases (Scope)

- **Estado del documento:** `APROBADO (Línea base GATE-01 y GATE-02)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/SCOPE.md`

---

## 1. Propósito del documento

Definir con precisión qué capacidades forman parte del **MVP (Fase 1)**, cuáles pertenecen a la **Segunda Fase (Post-MVP)**, qué elementos permanecen en **Investigación o Precisión Pendiente** y cuáles quedan **Fuera de Alcance (`OUT OF SCOPE`)**.

El detalle normativo de cada requisito se encuentra únicamente en [`docs/analysis/FUNCTIONAL-REQUIREMENTS.md`](./analysis/FUNCTIONAL-REQUIREMENTS.md) y [`docs/analysis/NON-FUNCTIONAL-REQUIREMENTS.md`](./analysis/NON-FUNCTIONAL-REQUIREMENTS.md).

---

## 2. Alcance del MVP — Fase 1 (Centro Gas Express Sutiaba)

- **`CONFIRMED` (`DEC-001`, `DEC-006`)** — La entrega MVP cubre la operación integral de **una organización** y **un establecimiento inicial (Centro Gas Express Sutiaba)**, sobre una estructura preparada para incorporar futuros establecimientos donde **operaciones, inventarios, clientes, ubicaciones, productos, marcas, presentaciones y precios son independientes por sede**.

### 2.1. Módulos incluidos en el MVP (`CONFIRMED`)

| # | Módulo / Dominio | Alcance confirmado en MVP | Estado |
| :--- | :--- | :--- | :--- |
| 1 | **Organización y Establecimientos** | Configuración de organización, sede inicial Sutiaba y aislamiento total de registros, cartera de clientes, catálogos e inventario por establecimiento (`DEC-006`). | `CONFIRMED` |
| 2 | **Usuarios, Roles y Permisos (RBAC)** | Tres roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`); `Contabilidad` solo crea `Motorizado` (sin editar/desactivar/resetear ni escalar privilegios) y prohibición global de borrado físico destructivo (`DEC-008`). | `CONFIRMED` |
| 3 | **Configuraciones Administrativas** | Sección exclusiva para `Administrador General`: porcentaje de comisión (inicial `10 %`), reparto multi-motorizado (inicial `50/50`), tipo de cambio manual `USD`/`NIO` y umbrales de similitud de ubicaciones (`DEC-008`..`010`, `PROP-OQ-004`, `PROP-OQ-006`). | `CONFIRMED` |
| 4 | **Clientes y Domicilios** | Cartera propia por establecimiento; `Administrador General` y `Contabilidad` crean y editan clientes/asociaciones sin borrado físico; relación N:M y teléfono compartido con advertencia (`DEC-006`, `DEC-008`, `PROP-OQ-006`). | `CONFIRMED` |
| 5 | **Ubicaciones y Coincidencias** | Barrio/sector normalizado + dirección principal y referencias separadas, confirmación manual obligatoria (nunca auto-fusión), GPS opcional, fusión exclusiva de `Administrador General` y diccionario cardinal (*abajo ↔ oeste*, *arriba ↔ este*) solo en puntaje (`PROP-OQ-006`). | `CONFIRMED` |
| 6 | **Catálogos y Precios** | Administración exclusiva por `Administrador General` de productos (con bandera de comisionable), marcas, presentaciones y precios independientes por establecimiento, con validación contra negativos (`DEC-006`, `DEC-008`, `DEC-009`, `PROP-OQ-004`). | `CONFIRMED` |
| 7 | **Pedidos y Ventas** | Creación, aprobación y asignación de pedidos (`Administrador General` / `Contabilidad`) en modalidad `Intercambio` o `Venta completa`, con *snapshots* históricos (`DEC-007`, `DEC-008`). | `CONFIRMED` |
| 8 | **Inventario y Kardex** | Existencias independientes por establecimiento y Kardex dual (**llenos** y **vacíos** por marca y tamaño) + estado **`DAÑADO / CON FUGA`** para reemplazo sin duplicar venta ni comisión (`DEC-007`). | `CONFIRMED` |
| 9 | **Compras y Abastecimiento** | Registro de abastecimiento de cilindros llenos provistos por marca/proveedor (ej. TropiGas, Z, PetroGas, ESO) e impacto atómico en inventario y Kardex (`DEC-007`). | `CONFIRMED` |
| 10 | **Motorizados y Distribución** | Gestión de motorizados, pedidos asignados, estados (`En camino`, `Entregado`), **medición dual de duración** (`Asignado → Entregado` y `En camino → Entregado`) e historial propio (`DEC-008`). | `CONFIRMED` |
| 11 | **Comisiones y Liquidaciones** | `10 %` inicial configurable sobre productos comisionables, bolsa única con reparto inicial `50/50` editable, `0` en fallidas/canceladas/devueltas, redondeo 2 decimales (*mitad hacia arriba*) con cuadre exacto y liquidación inmutable (`DEC-009`, `PROP-OQ-004`). | `CONFIRMED` |
| 12 | **Caja y Control Administrativo** | Solo **Efectivo `C$`, Efectivo `USD` y Tarjeta de Débito presencial (`C$`/`USD`, POS externo)**. Vuelto de pagos en `USD` siempre en `C$`; cierre físico separado + equivalente consolidado en `C$`. **Sin crédito comercial ni ACH en MVP** (`DEC-010`). | `CONFIRMED` |
| 13 | **Dashboard y Reportes (CSV / PDF)** | Indicadores operativos y exportación de los 10 reportes en **CSV** (`UTF-8 con BOM`, `,`, `DD/MM/AAAA`, `C$`/`USD` — `PROP-002`) y **PDF** (logotipo inicial CGE — `DEC-011`) bajo RBAC obligatorio. | `CONFIRMED` |

---

## 3. Funcionalidades Futuras — Segunda Fase (Post-MVP)

Conforme a `DEC-003`, `DEC-004` y `DEC-011`, las siguientes funcionalidades y sus preguntas asociadas (`OQ-009` a `OQ-015`) se abordarán en una **Segunda Fase** para no retrasar la presentación del MVP, quedando **`OUT OF SCOPE` de la entrega MVP**:

### 3.1. Impresión operativa de ubicaciones (`CONFIRMED` como Segunda Fase / `OUT OF SCOPE` en MVP)
- Impresión individual de ubicación, ficha imprimible con dirección principal + referencias separadas y responsable condicional, impresión de listados filtrados y exportación PDF de ubicaciones seleccionadas manualmente.
- **`PENDING` (Fase 2 — `OQ-009`, `OQ-010`, `GATE-06`):** Soporte de papel/impresora (sin asumir etiquetas térmicas ni hardware especializado) y regla de visualización del responsable.
- Especificación detallada: [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md).

### 3.2. Pagos electrónicos en línea (`CONFIRMED` como Segunda Fase / `OUT OF SCOPE` en MVP)
- Cobro en línea con tarjetas de débito (y evaluación de crédito), referencias de transacción, conciliación bancaria y comprobantes PDF descargables, bajo la arquitectura aprobada de **máquina de estados desacoplada e idempotente (`PROP-003`)**.
- **Diferencia con el MVP (`DEC-010`):** El MVP solo registra administrativamente en Caja cobros presenciales realizados con tarjeta de débito en datáfono externo; no conecta con pasarelas bancarias en línea.
- **Condición bloqueante (`GATE-07`):** Investigación comercial/técnica directa con el banco a nombre del comercio y selección verificada de proveedor en [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md).
- Especificación interna del módulo: [`docs/modules/finance/ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md).

### 3.3. Activación operativa de establecimientos adicionales y modalidades futuras de comisión
- Alta futura de nuevas sucursales/establecimientos independientes sobre la arquitectura multi-establecimiento.
- Estudio futuro de esquemas alternativos de comisión (por ejemplo, cálculo por distancia, expresamente excluido del MVP en `DEC-009`).

---

## 4. Frontera exacta: Reporte de Ubicaciones (MVP) vs. Impresión de Ubicaciones (Segunda Fase)

| Dimensión | Reporte PDF / CSV de Ubicaciones (**MVP**) | Impresión Operativa de Ubicaciones (**Segunda Fase / Post-MVP**) |
| :--- | :--- | :--- |
| **Definición canónica** | **Listado tabular estadístico de ubicaciones y demanda exportable a CSV/PDF.** | **Ficha individual imprimible de dirección + referencias para uso de recepción/despacho y selección manual de direcciones para impresión en papel.** |
| **Propósito principal** | Análisis administrativo, auditoría de cobertura, conteo de pedidos/demanda por zona y control gerencial. | Apoyo físico en mostrador, recepción de pedidos, despacho y entrega en calle por motorizados. |
| **Modo de selección** | Consulta agregada o tabular mediante filtros de reporte (fechas, establecimiento, dimensiones aplicables). | Acción puntual sobre una ubicación individual o selección manual (`checkboxes`) de registros específicos para imprimir fichas/lotes en papel. |
| **Diseño visual** | Tabla estándar de reportería con logotipo institucional inicial y metadatos de consulta (`DEC-011`). | Formato de ficha operativa legible en papel con jerarquía visual diferenciada entre **dirección principal**, **referencias adicionales** y **responsable**. |
| **Documento rector** | [`docs/modules/reports/REPORTING.md`](./modules/reports/REPORTING.md) y [`EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md) | [`docs/modules/locations/ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md) |

---

## 5. Asuntos e Investigación Pendiente (`PENDING`)

1. **`CONFIRMED` (MVP — `GATE-02` cerrado):** Todas las preguntas del MVP (`OQ-001` a `OQ-008`) y las especificaciones `PROP-OQ-004` y `PROP-OQ-006` han quedado formalmente cerradas y aprobadas en [`OPEN-QUESTIONS.md`](./OPEN-QUESTIONS.md) y [`DECISION-LOG.md`](./DECISION-LOG.md).
2. **`PENDING` (Segunda Fase — `GATE-06` y `GATE-07`, no bloquean MVP):** Definiciones de impresión operativa (`OQ-009`, `OQ-010`) y validación bancaria directa en Nicaragua de afiliación a nombre del comercio, costos contractuales vigentes y manuales oficiales de API/notificaciones/Sandbox (`OQ-011`..`OQ-015`). Ver [`PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md).

---

## 6. Exclusiones Expresas (`OUT OF SCOPE`)

1. **`OUT OF SCOPE` (Permanente — Seguridad):** Almacenar en sistemas, bases de datos o logs de CGE números completos de tarjetas (PAN), códigos CVV/CVC o credenciales bancarias (`RNF-PCI-01`).
2. **`OUT OF SCOPE` (Permanente — Integridad):** Eliminación física destructiva de registros operativos o históricos (`DEC-008`, `RNF-DAT-03`) y confirmación de pagos en línea únicamente por redirecciones de navegador (`DEC-004`, `PROP-003`, `RNF-PCI-02`).
3. **`OUT OF SCOPE` (MVP):** **Crédito comercial** (no permitido bajo ninguna forma en el MVP), **transferencias bancarias manuales / ACH**, e integración en línea con pasarelas de pago bancarias (`DEC-004`, `DEC-010`).
4. **`OUT OF SCOPE` (MVP):** Fichas operativas individuales imprimibles de ubicaciones, selección manual para impresión en papel y soporte de impresoras térmicas (`DEC-003`).
5. **`OUT OF SCOPE` (MVP):** Cálculo de comisiones por distancia u otras modalidades distintas al porcentaje configurable (`DEC-009`).
6. **`OUT OF SCOPE` (Corrida documental actual):** Modificación o generación de código fuente, esquemas Prisma, migraciones, infraestructura, interfaces de usuario o carpetas placeholder para fases aún no abiertas.
