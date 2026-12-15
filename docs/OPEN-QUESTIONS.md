# CGE — Preguntas Abiertas, Respuestas del Cliente y Propuestas Aprobadas

- **Estado del documento:** `APROBADO (MVP en línea base GATE-02 — §4 y §5 permanecen PENDING Segunda Fase)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/OPEN-QUESTIONS.md`

---

## 1. Propósito y reglas de gobernanza

Centralizar el estado real de las consultas de negocio y técnicas del proyecto **Centro Gas Express Sutiaba**, conservando trazabilidad entre las decisiones definitivas del MVP (`OQ-001` a `OQ-008`, todas cerradas en `GATE-02`) y los asuntos diferidos expresamente a **Segunda Fase (Post-MVP)** (`OQ-009` a `OQ-015`).

### Estados utilizados en este registro
- **`CONFIRMED`:** Pregunta respondida y cerrada definitivamente en [`DECISION-LOG.md`](./DECISION-LOG.md).
- **`PENDING` (Fase 2):** Asunto diferido formalmente a Segunda Fase (`GATE-06` o `GATE-07`); no bloquea el MVP.

---

## 2. Operación General, Multi-Establecimiento y Reglas Comerciales (MVP — Cerradas `GATE-02`)

| ID | Estado | Decisión definitiva confirmada (`2026-12-15`) | Fuente / Origen | Impacto en el sistema | Bloquea |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`OQ-001`** | `CONFIRMED` | **Independencia total por establecimiento (`DEC-006`):** Clientes, ubicaciones, productos, marcas, presentaciones y precios **NO se compartirán** entre establecimientos. Cada sede mantiene cartera, catálogos, inventario y operaciones independientes. | Cliente (`2026-12-15`) | Entidades maestras y operativas acotadas por establecimiento (`RF-ORG-03`, `RNF-ARQ-01`). | Ninguno (Cerrada) |
| **`OQ-002`** | `CONFIRMED` | **Modelo operativo de cilindros e inventario (`DEC-007`):** Abastecimiento lleno por proveedor de marca (ej. TropiGas, Z, PetroGas, ESO). **Flujos MVP:** (1) **Intercambio** habitual lleno por vacío y (2) **Venta completa** sin retorno de vacío. El **Kardex** controla cilindros **llenos** y **vacíos** desglosados **por marca y tamaño**, e incluye el estado **`DAÑADO / CON FUGA`** para permitir reemplazo operativo trazable sin duplicar venta ni comisión. Préstamos de envase sin cobro diferidos (o solo movimiento especial auditable si se autoriza). | Cliente y Responsable del proyecto (`2026-12-15`) | Define movimientos de Inventario, Kardex dual lleno/vacío, estado dañado/fuga y compras (`RF-INV-01`..`04`, `RF-COM-01`). | Ninguno (Cerrada) |
| **`OQ-003`** | `CONFIRMED` | **Bordes RBAC y duración de entregas (`DEC-008`):** 3 roles oficiales (`Administrador General`, `Contabilidad`, `Motorizado`) y prohibición global de borrado destructivo (`RNF-DAT-03`).<br>• **`Administrador General`:** acceso general; exclusividad en catálogos maestros, edición/desactivación/reseteo de usuarios, fusión de ubicaciones y **Configuraciones**.<br>• **`Contabilidad`:** crea **únicamente** usuarios con rol **`Motorizado`** (prohibido crear `Administrador General` o `Contabilidad`, `RNF-SEG-03`); no edita/desactiva/resetea usuarios; **crea y edita** clientes y ubicaciones (sin borrado físico); crea/aprueba/asigna pedidos, gestiona caja y consulta/exporta reportes autorizados; no toca catálogos maestros ni Configuraciones.<br>• **`Motorizado`:** ve solo sus pedidos asignados; actualiza `En camino`/`Entregado`; historial propio. **Medición dual de duración:** `Asignado → Entregado` (tiempo total) y `En camino → Entregado` (tiempo en ruta). | Cliente y Responsable del proyecto (`2026-12-15`) | Base normativa definitiva para la matriz RBAC granular de `GATE-03` y métricas de despacho (`RF-USR-01`..`04`, `RF-CFG-01`, `RF-MOT-03`). | Ninguno (Cerrada) |
| **`OQ-004`** | `CONFIRMED` | **Comisiones y liquidación de motorizados (`DEC-009` + `PROP-OQ-004` aprobada en §6.2):** Tasa versionada configurable en Configuraciones (**`10 %` inicial**, nunca hardcodeada) con *snapshot* inmutable. Aplica solo a **productos marcados como comisionables** (inicialmente cilindros de gas). En entregas de 2 motorizados el `10 %` es **bolsa única** bajo modelo de participantes con **`50/50` inicial editable**. Fallidas/canceladas/devueltas = **`0` comisión**. Reemplazo por cilindro dañado no duplica comisión ni aplica descuentos automáticos. Redondeo en `NIO` a 2 decimales (*mitad hacia arriba*) ajustando última línea para cuadre exacto. Liquidación inmutable (correcciones vía nota de ajuste auditada). Distancia `OUT OF SCOPE` MVP. | Cliente y Responsable del proyecto (`2026-12-15`) | Cierra `P-01`..`P-07` y fija el motor de comisiones y liquidaciones (`RF-LIQ-01`..`03`, `RNF-DAT-02`..`05`). | Ninguno (Cerrada) |
| **`OQ-005`** | `CONFIRMED` | **Caja, divisas y exclusión de crédito comercial (`DEC-010`):** Métodos permitidos en MVP: **Efectivo `C$` (`NIO`)**, **Efectivo `USD`** y **Tarjeta de Débito presencial** en `NIO`/`USD` (registro de POS/datáfono externo, cero PAN/CVV). **Crédito comercial (`OUT OF SCOPE` MVP):** no permitido bajo ninguna forma en el MVP. **Transferencias manuales / ACH (`OUT OF SCOPE` MVP):** fuera del alcance activo. Tipo de cambio fijo manual editable en Configuraciones con *snapshot* por cobro. **Vuelto multimoneda:** pagos en `USD` entregan vuelto siempre en `C$`. **Cierre de caja:** desglose físico separado (Efectivo `C$`, Efectivo `USD`, vouchers débito POS) más equivalente consolidado en `C$`. | Cliente y Responsable del proyecto (`2026-12-15`) | Fija modelo de Caja, cierres físicos multimoneda y reporte de Caja y Pagos (`RF-CAJ-01`..`03`, `RF-CFG-02`). | Ninguno (Cerrada) |
| **`OQ-006`** | `CONFIRMED` | **Coincidencia de ubicaciones y domicilios compartidos (`PROP-OQ-006` aprobada en §6.1):** Confirmación manual obligatoria (nunca auto-fusión); barrio/sector normalizado + dirección principal + referencias separadas (conservando texto original); umbrales configurables por `Administrador General`; GPS opcional; teléfono compartido permitido con advertencia; relación N:M cliente–ubicación con rol/alias; fusión exclusiva de `Administrador General` con auditoría y sin borrado destructivo; **diccionario cardinal local de Nicaragua** (*abajo ↔ oeste*, *arriba ↔ este*) solo para mejorar puntaje de sugerencias; aislamiento estricto por establecimiento (`DEC-006`). | Responsable del proyecto (`2026-12-15`) | Fija arquitectura funcional de coincidencias y flujo de captura rápida de pedidos (`RF-LOC-01`..`03`, `RNF-DAT-01`, `RNF-DAT-03`). | Ninguno (Cerrada) |

---

## 3. Reportes y Exportaciones (MVP — Cerradas `GATE-02`)

| ID | Estado | Decisión definitiva confirmada (`2026-12-15`) | Fuente / Origen | Impacto en el sistema | Bloquea |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`OQ-007`** | `CONFIRMED` | **Estándar CSV aprobado (`PROP-002`):** Codificación **`UTF-8 con BOM`**, separador **coma (`,`)**, formato de fecha **`DD/MM/AAAA`**, monedas **`C$` y `USD`**, escape RFC 4180 y protección contra CSV Injection. | Cliente y Responsable del proyecto (`2026-12-15`) | Estándar definitivo de exportación CSV en [`EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md) (`RF-REP-06`, `RNF-EXP-02`). | Ninguno (Cerrada) |
| **`OQ-008`** | `CONFIRMED` | **Identidad visual inicial de PDF en MVP (`DEC-011`):** El único elemento institucional requerido inicialmente en los PDF del MVP es el **logotipo de Centro Gas Express** (junto con metadatos operativos). El diseño gráfico avanzado y datos fiscales (RUC, dirección, teléfonos, firmas) quedan diferidos sin bloquear el MVP ni inventar datos. *(Entrega del archivo gráfico del logotipo: insumo operativo no bloqueante para `GATE-05`).* | Cliente (`2026-12-15`) | Desbloquea la plantilla PDF del MVP ([`EXPORT-FORMATS.md`](./modules/reports/EXPORT-FORMATS.md), `RF-REP-07`). | Ninguno en `GATE-02` *(activo gráfico para `GATE-05`)* |

---

## 4. Segunda Fase (Post-MVP) — Impresión Operativa de Ubicaciones

> **Directriz de priorización (`2026-12-15`, `DEC-011`):** `OQ-009` y `OQ-010` se conservan íntegras como pendientes de **Segunda Fase**. **No bloquean `GATE-01` a `GATE-05`.**

| ID | Estado | Pregunta pendiente (Segunda Fase) | Fuente | Impacto en el sistema | Bloquea |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`OQ-009`** | `PENDING` (Fase 2) | ¿En qué soporte físico e impresora se realizará la impresión operativa de ubicaciones en el futuro: hojas estándar (Carta/A4), media página, recibo térmico de 58mm/80mm o etiquetas térmicas adhesivas? | Cliente | Determina dimensiones de página CSS/PDF, densidad tipográfica y si se requiere o no integración con hardware especializado. | `GATE-06` (Post-MVP) |
| **`OQ-010`** | `PENDING` (Fase 2) | ¿En qué casos específicos corresponde incluir la **información del responsable** en la ficha imprimible de una ubicación (siempre que exista contacto registrado, clientes corporativos/institucionales o elección manual al imprimir) y qué datos incluye (nombre, teléfono, cargo)? | Cliente | Define las reglas de visibilidad y privacidad en [`ADDRESS-PRINTING.md`](./modules/locations/ADDRESS-PRINTING.md). | `GATE-06` (Post-MVP) |

---

## 5. Segunda Fase (Post-MVP) — Pagos Electrónicos y Pasarelas en Nicaragua

> **Directriz de priorización (`2026-12-15`, `DEC-011`):** `OQ-011` a `OQ-015` se conservan íntegras como asuntos de **Segunda Fase**. **No bloquean `GATE-01` a `GATE-05`.**

| ID | Estado | Pregunta pendiente (Segunda Fase) | Fuente | Impacto en el sistema | Bloquea |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`OQ-011`** | `PENDING` (Fase 2) | ¿Bajo qué figura legal opera comercialmente Centro Gas Express Sutiaba (**Persona Natural** o **Persona Jurídica / Sociedad**) y con qué bancos nicaragüenses posee actualmente cuentas comerciales activas o afiliación POS? | Cliente | Filtra los requisitos legales de afiliación comercial (a nombre del comercio) y prioriza bancos con relación activa. | `GATE-07` (Post-MVP) |
| **`OQ-012`** | `PENDING` (Fase 2) | ¿Se aceptarán en línea únicamente **tarjetas de débito** o también **tarjetas de crédito** (y bajo qué marcas: Visa, Mastercard, otras), considerando las diferencias de tasa de comisión bancaria? | Cliente / Bancos | Define alcance funcional y estructura de costos por transacción en [`ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md). | `GATE-07` (Post-MVP) |
| **`OQ-013`** | `PENDING` (Fase 2) | ¿Cuál es el canal operativo previsto para el pago electrónico futuro: enlace de pago enviado por WhatsApp/mensajería al confirmar pedido telefónico, o checkout directo desde una aplicación/portal web? | Cliente | Determina la evaluación entre alternativas tipo *Compra Click / Link de Pago* vs. *E-commerce integrado* ([`PAYMENT-GATEWAY-RESEARCH.md`](./integrations/PAYMENT-GATEWAY-RESEARCH.md)). | `GATE-07` (Post-MVP) |
| **`OQ-014`** | `PENDING` (Fase 2) | Para cada proveedor evaluado (`BAC E-commerce`, `BAC Compra Click`, `LAFISE E-commerce`, `BANPRO CyberSource` y otros PSP autorizados por el BCN): ¿cuáles son los costos contractuales vigentes (afiliación, mensualidad, cargo fijo y comisión `%`, retenciones), monedas de procesamiento/liquidación (`NIO`/`USD`), proceso de autorización del desarrollador como contacto técnico y manuales oficiales de **API, notificaciones/webhooks autenticados, Sandbox y paso a producción**? | Bancos / PSP en Nicaragua | Condición indispensable para validar información preliminar y seleccionar un proveedor con evidencia oficial verificada. | `GATE-07` (Post-MVP) |
| **`OQ-015`** | `PENDING` (Fase 2) | ¿El comprobante PDF descargable de pago electrónico futuro tendrá carácter de **recibo interno de confirmación de pago** o deberá alinearse con requisitos fiscales específicos de facturación/recibo oficial de caja de la DGI en Nicaragua? | Cliente / Contador | Define campos legales obligatorios, numeración correlativa y leyendas del comprobante PDF en [`ONLINE-PAYMENTS.md`](./modules/finance/ONLINE-PAYMENTS.md). | `GATE-07` (Post-MVP) |

---

## 6. Especificaciones Detalladas Aprobadas (`CONFIRMED / APPROVED`)

### 6.1. Especificación aprobada para `OQ-006` — Coincidencia de dirección/ubicación y múltiples clientes por domicilio

| Campo | Valor |
| :--- | :--- |
| **ID de la propuesta** | `PROP-OQ-006` |
| **Pregunta asociada** | `OQ-006` |
| **Estado** | **`CONFIRMED / APPROVED`** (`2026-12-15`, registrada en [`DECISION-LOG.md`](./DECISION-LOG.md)) |
| **Aprobador** | Responsable del proyecto |
| **Impulsa** | `GATE-02` (cerrado) y `GATE-03` / `GATE-04` (insumo de arquitectura y UX/UI) |
| **Requisitos relacionados** | `RF-LOC-01`, `RF-LOC-02`, `RF-LOC-03`, `RF-CLI-01`, `RF-CLI-02`, `RF-PED-01`, `RNF-DAT-01`, `RNF-DAT-03`, `RNF-SEG-01` |

#### 6.1.1. Principios rectores (`CONFIRMED`)
1. **Una ubicación es un punto físico; un cliente es quien pide.** Entidades distintas (`RNF-DAT-01`).
2. **Dirección principal y referencias adicionales permanecen en campos separados** (`RF-LOC-01`, `RNF-DAT-01`), nunca concatenados de forma irreversible.
3. **Confirmación manual obligatoria:** el sistema sugiere candidatos por puntaje y **nunca fusiona automáticamente**.
4. **Reutilizar antes de crear** para no fragmentar el historial de demanda.
5. **Normalizar sin destruir el original:** conservar siempre el texto dictado por el cliente y una versión normalizada paralela para búsqueda.
6. **Toda decisión de coincidencia y fusión es auditable** (quién, cuándo y sobre qué candidatos).
7. **RBAC y aislamiento estricto por establecimiento** (`DEC-006`, `RNF-SEG-01`).

#### 6.1.2. Modelo conceptual aprobado (diseño físico sujeto a `GATE-03`)
| Entidad conceptual | Rol | Atributos mínimos |
| :--- | :--- | :--- |
| **Cliente** | Persona o cuenta que solicita pedidos (aislado por establecimiento) | Identificación operativa, nombre, estado, `establishment_id` |
| **Teléfono de cliente** | Señal primaria de identificación | Número normalizado (8 dígitos `NI`), tipo, marca de principal |
| **Ubicación** | Punto físico de entrega (aislado por establecimiento) | Dirección principal, referencias adicionales, barrio/sector, coordenadas GPS opcionales, estado, `establishment_id` |
| **Barrio / Sector** | Catálogo normalizado de zonas | Nombre, municipio (León), alias/sinónimos |
| **Cliente–Ubicación** | Relación **N:M** | Rol en el domicilio, alias operativo, marca de principal, estado |
| **Contacto de recepción** | Persona que recibe (opcional) | Nombre, teléfono, cargo (**detalle de impresión diferido a Fase 2 en `OQ-010`**) |

#### 6.1.3. Normalización y diccionario local de Nicaragua (`CONFIRMED`)
| Campo | Regla aprobada de normalización (exclusiva para índice/puntaje de búsqueda) |
| :--- | :--- |
| **Teléfono** | Eliminar espacios, guiones y paréntesis; quitar prefijo `+505`/`505`; conservar 8 dígitos; comparación exacta. |
| **Dirección principal** | Minúsculas; quitar tildes y signos; colapsar espacios; expandir abreviaturas (`c`/`cdra` → `cuadra`, `km` → `kilometro`, `fte` → `frente`, `esq` → `esquina`). |
| **Diccionario cardinal de Nicaragua** | Aplicar equivalencias locales **`abajo ↔ oeste`** y **`arriba ↔ este`** **exclusivamente para mejorar el puntaje de sugerencias en búsqueda**, sin sobrescribir jamás el texto original ni disparar auto-fusión. |
| **Referencias adicionales** | Misma normalización que la dirección principal, tratadas como tokens independientes. |
| **Barrio/Sector** | Resolver contra el catálogo normalizado; alias/sinónimos apuntan al mismo registro canónico. |

#### 6.1.4. Orden de señales y umbrales configurables (`CONFIRMED`)
1. **Teléfono normalizado** → identifica cliente(s) en el establecimiento y precarga ubicaciones/historial.
2. **Barrio/Sector** → acota el universo de candidatos.
3. **Coincidencia difusa de dirección + referencias** (aplicando diccionario cardinal).
4. **Historial del cliente** → prioriza las últimas ubicaciones usadas.
5. **Coordenadas GPS (opcionales)** → distancia como refuerzo cuando existan.

*Los pesos y umbrales (ej. referencia inicial `≥ 0.85` probable · `0.60–0.84` sugerida) serán **configurables desde el módulo de Configuraciones** por el `Administrador General`.*

#### 6.1.5. Niveles de coincidencia y acción del sistema (`CONFIRMED`)
| Nivel | Condición | Acción |
| :--- | :--- | :--- |
| **`EXACTA`** | Teléfono coincide y/o dirección normalizada idéntica en el mismo barrio | Ofrecer reutilizar la ubicación; advertir si se intenta duplicar. |
| **`PROBABLE`** | Similitud `≥` umbral alto configurado | Resaltar candidato y **exigir confirmación explícita** del operador. |
| **`SUGERIDA`** | Similitud en rango medio configurado | Mostrar como opción secundaria en la lista. |
| **`POSIBLE_DUPLICADO`** | Al crear, similitud `≥` umbral alto configurado | Advertir antes de guardar; permitir continuar solo con confirmación. |
| **`SIN_COINCIDENCIA`** | Ningún candidato supera el umbral | Permitir crear ubicación nueva. |

#### 6.1.6. Gestión de varios clientes en un mismo domicilio y decisiones cerradas (`CONFIRMED`)
1. Relación **N:M** entre cliente y ubicación con **rol** (ej. titular, familiar, encargado, inquilino) y **alias operativo**; el pedido siempre guarda explícitamente `cliente` y `ubicación`.
2. Teléfono compartido entre varios clientes: **permitido con advertencia**.
3. Fusión de ubicaciones duplicadas: **exclusiva del `Administrador General`**, con vínculo de trazabilidad y auditoría, sin borrado destructivo (`RNF-DAT-03`).
4. Catálogo normalizado de barrios/sectores + texto libre de referencia; coordenadas GPS opcionales.

#### 6.1.7. Criterios de aceptación aprobados (`CONFIRMED`)
| ID | Criterio de aceptación verificable |
| :--- | :--- |
| **`CA-LOC-01`** | La búsqueda por teléfono normalizado devuelve el/los clientes asociados (advirtiendo si es compartido) y sus ubicaciones dentro del establecimiento activo. |
| **`CA-LOC-02`** | La búsqueda por barrio/sector + referencia (aplicando *abajo ↔ oeste*, *arriba ↔ este* solo en puntaje) devuelve candidatos ordenados sin alterar el texto original. |
| **`CA-LOC-03`** | Una coincidencia `PROBABLE` exige confirmación explícita y nunca fusiona de forma automática. |
| **`CA-LOC-04`** | Al crear una ubicación con similitud alta se emite una advertencia de `POSIBLE_DUPLICADO`. |
| **`CA-LOC-05`** | Una ubicación puede asociarse a múltiples clientes con rol y alias, y el pedido conserva `cliente` y `ubicación` explícitos. |
| **`CA-LOC-06`** | La dirección principal y las referencias adicionales se almacenan en campos separados (`RNF-DAT-01`). |
| **`CA-LOC-07`** | La fusión de ubicaciones es exclusiva del `Administrador General`, conserva trazabilidad y auditoría, y no ejecuta borrado destructivo (`RNF-DAT-03`). |
| **`CA-LOC-08`** | Crear, editar o fusionar ubicaciones y consultar teléfonos exige permisos RBAC y aislamiento por establecimiento (`DEC-006`). |

---

### 6.2. Especificación aprobada para `OQ-004` — Reglas de comisión, reparto multi-motorizado y liquidación

| Campo | Valor |
| :--- | :--- |
| **ID de la propuesta** | `PROP-OQ-004` |
| **Pregunta asociada** | `OQ-004` |
| **Estado** | **`CONFIRMED / APPROVED`** (`2026-12-15`, registrada en [`DECISION-LOG.md`](./DECISION-LOG.md)) |
| **Aprobador** | Responsable del proyecto |
| **Impulsa** | `GATE-02` (cerrado) y `GATE-03` (insumo de arquitectura de comisiones y liquidaciones) |
| **Requisitos relacionados** | `RF-CFG-01`, `RF-CFG-02`, `RF-LIQ-01`, `RF-LIQ-02`, `RF-LIQ-03`, `RF-MOT-02`, `RF-REP-02`, `RNF-DAT-02`, `RNF-DAT-03`, `RNF-DAT-04`, `RNF-DAT-05`, `RNF-AUD-01` |

#### 6.2.1. Parámetro versionado, base y snapshot (`CONFIRMED`)
- **Tasa configurable y versionada:** Valor inicial **`10 %` (`0.10`)**, nunca hardcodeada, administrada exclusivamente por `Administrador General` en Configuraciones con vigencia (`effective_from` / `effective_to`) y alcance por establecimiento.
- **Snapshot inmutable:** Al devengarse cada comisión, se congela regla vigente, tasa aplicada, base comisionable, política de reparto y peso del participante (`RNF-DAT-04`).
- **Exclusión MVP:** Cálculos por distancia u otras modalidades quedan `OUT OF SCOPE` del MVP.

#### 6.2.2. Modelo agnóstico de participantes para 1 o 2 motorizados (`CONFIRMED`)
- Relación de **participación de entrega**: `motorizado_id + rol [PRINCIPAL | APOYO | SUPLENTE] + peso_participacion`.
- **Fórmula:** `Bolsa = tasa_vigente × base_comisionable`; `Comisión del participante = Bolsa × peso_participacion`.
- **Bolsa única y reparto inicial:** El `10 %` opera como **bolsa única** a distribuir entre participantes (no duplicada por persona). Para 1 motorizado el peso es `100 %`; para 2 motorizados el reparto inicial es **`50/50`**, editable desde Configuraciones (soportando pesos ponderados como `70/30` u otras políticas sin modificar el esquema).

#### 6.2.3. Ciclo de vida transaccional, redondeo y liquidaciones (`CONFIRMED`)
- **Estados:** `DEVENGADA → PENDIENTE → LIQUIDADA` (más ramas `AJUSTADA` y `ANULADA`, sin borrado físico destructivo `RNF-DAT-03`).
- **Devengo atómico:** Ocurre exclusivamente al confirmarse la entrega dentro de la transacción ACID en PostgreSQL (`RNF-DAT-02`).
- **Liquidación inmutable:** Correcciones posteriores solo mediante **nota de ajuste de comisión** auditada (único caso documentado de ajuste compensatorio negativo si aplica, `RNF-DAT-05`).
- **Redondeo:** En `NIO` (`C$`) a **2 decimales (*mitad hacia arriba*)**, ajustando la última línea del reparto para que la suma exacta de participantes sea igual a la bolsa (cero diferencias por centavos).

#### 6.2.4. Entidades conceptuales mínimas (`CONFIRMED` a nivel conceptual; diseño físico en `GATE-03`)
`Regla de comisión`, `Participación de entrega`, `Comisión`, `Liquidación` y `Ajuste de comisión`.

#### 6.2.5. Criterios de aceptación aprobados (`CONFIRMED`)
| ID | Criterio de aceptación verificable |
| :--- | :--- |
| **`CA-LIQ-01`** | Solo el `Administrador General` puede modificar el porcentaje de comisión y reparto en Configuraciones, rechazándose tasas negativas o fuera de rango válido (`RNF-DAT-05`). |
| **`CA-LIQ-02`** | Al actualizar el porcentaje en Configuraciones, todas las comisiones devengadas previamente conservan intactos su porcentaje histórico, monto y reportes (`RNF-DAT-04`). |
| **`CA-LIQ-03`** | Para una venta estándar de producto comisionable (ej. cilindro `C$500`, tasa `10 %`, 1 motorizado), se devengan `C$50.00` atómicamente al confirmar la entrega. |
| **`CA-LIQ-04`** | Con 2 motorizados bajo bolsa única (`50/50` inicial editable), la suma redondeada a 2 decimales (*mitad hacia arriba*) cuadra exactamente con la bolsa total sin diferencias por centavos. |
| **`CA-LIQ-05`** | Una comisión `LIQUIDADA` no puede editarse ni eliminarse físicamente; toda corrección exige una nota de ajuste auditada (`RNF-DAT-03`, `RNF-AUD-01`). |
| **`CA-LIQ-06`** | El reporte de Comisiones en CSV y PDF refleja montos devengados, pendientes, liquidados y ajustes bajo filtros y RBAC. |

#### 6.2.6. Matriz de cierre de `P-01` a `P-07` (`CONFIRMED`, `2026-12-15`)
| Código | Estado | Regla definitiva aprobada |
| :--- | :--- | :--- |
| **`P-01`** | `CONFIRMED` | Aplica únicamente a **productos marcados como comisionables** (bandera configurable por `Administrador General`; inicialmente marcada para cilindros de gas). |
| **`P-02`** | `CONFIRMED` | En entregas con dos motorizados, el `10 %` opera como **bolsa única** a repartir. |
| **`P-03`** | `CONFIRMED` | Reparto inicial editable **`50/50`** en Configuraciones (soportando pesos ponderados como `70/30` sin cambios de esquema). |
| **`P-04`** | `CONFIRMED` | Entregas fallidas, canceladas o devueltas generan **`0` comisión**. |
| **`P-05`** | `CONFIRMED` | El reemplazo por cilindro dañado o con fuga **no duplica comisión** ni aplica descuentos automáticos no documentados. |
| **`P-06`** | `CONFIRMED` | Redondeo en `NIO` a **2 decimales (*mitad hacia arriba*)**, ajustando la última línea del reparto para cuadre exacto de la bolsa. |
| **`P-07`** | `CONFIRMED` | Si un pedido se reasigna antes de entregarse, la comisión corresponde a los **participantes efectivos registrados en la entrega confirmada**. |
