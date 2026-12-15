# CGE — Pagos Electrónicos en Línea: Flujo Interno, Seguridad y Conciliación (Segunda Fase)

- **Estado del documento:** `BORRADOR (Estructura en línea base GATE-01)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/modules/finance/ONLINE-PAYMENTS.md`
- **Clasificación de alcance:** `SEGUNDA FASE / POST-MVP` (`CONFIRMED` como funcionalidad futura sujeta a investigación previa; **`OUT OF SCOPE` para el MVP**)

---

## 1. Propósito, frontera documental y diferencia frente al MVP

**Frontera entre documentos de pagos:** Este documento especifica exclusivamente el **flujo funcional interno, la máquina de estados aprobada como principio técnico futuro (`PROP-003`), las reglas de seguridad de datos, las referencias de transacción, la conciliación bancaria interna y los comprobantes descargables en PDF** dentro de CGE; la evaluación regulatoria y de bancos/pasarelas en Nicaragua vive exclusivamente en [`docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`](../../integrations/PAYMENT-GATEWAY-RESEARCH.md).

> **Diferencia crítica frente al cobro presencial con tarjeta del MVP (`DEC-010` / `OQ-005`):**
> - **En el MVP (`RF-CAJ-01`, `RF-CAJ-02`):** El sistema registra administrativamente en Caja pagos presenciales con tarjeta de débito en `C$` o `USD` operados en un datáfono/POS externo del establecimiento (sin almacenar PAN/CVV ni conectarse en línea con ningún banco).
> - **En Segunda Fase (este documento):** Se integrará el procesamiento electrónico en línea con un proveedor autorizado en Nicaragua, **únicamente después** de resolver `OQ-011` a `OQ-015` (diferidas expresamente a Segunda Fase según `DEC-011`) y aprobar `GATE-07` en [`docs/GATES-REGISTRY.md`](../../GATES-REGISTRY.md).

---

## 2. Alcance funcional previsto para la Segunda Fase

1. **`CONFIRMED` (Futuro — `RF-PAG-01`):** Aceptación de pagos electrónicos en línea mediante **tarjetas de débito** procesadas por un proveedor autorizado en Nicaragua.
2. **`PENDING` (Fase 2 — `RF-PAG-02`, `OQ-012`):** Evaluación comercial y financiera de aceptar **tarjetas de crédito** como alternativa o complemento, sujeta a estructura de comisiones y políticas de contracargos.
3. **`CONFIRMED` (Futuro — `RF-PAG-03`):** Registro trazable de **referencias de transacción** vinculadas al pedido/venta y al establecimiento correspondiente.
4. **`CONFIRMED` (Futuro — `RF-PAG-05`):** Soporte administrativo para **conciliación bancaria** de transacciones electrónicas (diferenciando liquidaciones de adquirencia de tarjetas frente a transferencias bancarias ACH; ver [`PAYMENT-GATEWAY-RESEARCH.md`](../../integrations/PAYMENT-GATEWAY-RESEARCH.md) §4.5).
5. **`CONFIRMED` (Futuro — `RF-PAG-06`):** Emisión de **comprobantes de pago descargables en PDF** para pagos electrónicos confirmados.

---

## 3. Reglas innegociables de seguridad e integridad financiera (`CONFIRMED`)

Estas reglas rigen cualquier diseño futuro, sin importar qué banco o pasarela resulte seleccionado en `GATE-07`:

1. **`CONFIRMED` / `OUT OF SCOPE` permanente (`RF-PAG-08`, `RNF-PCI-01`) — Prohibición absoluta de almacenar datos sensibles:**
   - CGE **nunca capturará en formularios propios no hospedados/tokenizados ni almacenará** en base de datos, caché, archivos o logs:
     - Números completos de tarjeta (**PAN**).
     - Códigos de verificación (**CVV / CVC / CID**).
     - Fechas de expiración completas asociadas a PAN o credenciales bancarias/PIN del tarjetahabiente.
   - Las llaves privadas, secretos de firma o credenciales de comercio del proveedor nunca se almacenarán en código ni en frontend; residirán exclusivamente en secretos seguros de servidor cuando la Segunda Fase sea aprobada.
2. **`CONFIRMED` (`RF-PAG-04`, `PROP-003`, `RNF-PCI-02`) — Confirmación exclusiva mediante respuesta autenticada del proveedor:**
   - Ningún pedido o transacción podrá marcarse como confirmado/pagado basándose únicamente en redirecciones del navegador del usuario (`return_url` / query params en cliente) ni en capturas no verificadas dentro del flujo automatizado.
   - La transición a pago confirmado requerirá obligatoriamente verificar en backend la respuesta o notificación autenticada oficial del proveedor seleccionado.
3. **`CONFIRMED` (`DEC-008`, `RNF-DAT-03`) — Prohibición de borrado destructivo:**
   - Ningún intento, notificación ni transacción de pago podrá eliminarse físicamente; toda anulación o reverso conservará trazabilidad histórica.

---

## 4. Máquina de estados para pagos electrónicos futuros (`CONFIRMED` como principio técnico futuro — `PROP-003`)

El `2026-12-15` se aprobó formalmente **`PROP-003`** en [`DECISION-LOG.md`](../../DECISION-LOG.md) como **principio técnico obligatorio para la Segunda Fase** (sin incorporar pagos en línea al MVP ni autorizar implementación antes de `GATE-07`):

### 4.1. Principios arquitectónicos aprobados (`CONFIRMED` — `PROP-003`, `RNF-PCI-03`)
1. **Desacoplamiento:** El subsistema de intentos/transacciones electrónicas estará desacoplado de los módulos principales de Pedidos y Caja mediante contratos internos claros.
2. **Idempotencia:** Todo procesamiento de callbacks, notificaciones o consultas de estado será idempotente para evitar duplicar cobros, movimientos financieros o comprobantes ante reintentos de red.
3. **Transiciones controladas:** La máquina de estados validará estrictamente qué transiciones son legales desde cada estado.
4. **Trazabilidad de eventos y confirmaciones:** Cada evento recibido del proveedor y cada cambio de estado quedará registrado con marca de tiempo y evidencia de verificación.
5. **No confirmación por navegador:** Ninguna redirección del cliente en navegador puede mover por sí sola una transacción al estado `CONFIRMED`.

### 4.2. Catálogo específico de estados (`PROPOSED`, ajustable al manual oficial del proveedor en `GATE-07`)

| Estado propuesto | Significado interno | Regla de transición controlada |
| :--- | :--- | :--- |
| `INITIATED` | Intento de cobro creado internamente asociado a un pedido y establecimiento. | Creación inicial autorizada. |
| `PENDING_PROVIDER` | Solicitud/enlace emitido; en espera de procesamiento del tarjetahabiente y confirmación del proveedor. | No acredita cobro definitivo ni habilita comprobante PDF. |
| `CONFIRMED` | **Pago verificado exitosamente** mediante respuesta autenticada del proveedor. | **Único estado** que confirma el cobro electrónico, impacta el registro financiero y habilita el comprobante PDF. |
| `REJECTED` | Transacción denegada por emisor, antifraude (ej. 3D Secure) o pasarela según respuesta autenticada. | Permite nuevo intento o cambio a método presencial conservando historial del rechazo. |
| `EXPIRED` | Intento o enlace vencido sin confirmación dentro de la ventana de vigencia configurada. | Cierre controlado sin cobro. |
| `CANCELLED` | Intento anulado antes de procesarse el pago en el proveedor. | Solo permitido si no existe confirmación previa autenticada. |

> **Reversos, anulaciones o contracargos (`PENDING` — Fase 2):** Las transiciones posteriores para anulaciones (*void*), reembolsos (*refund*) o contracargos se definirán al revisar los manuales oficiales del proveedor elegido (`OQ-014`).

### 4.3. Datos mínimos de referencia de transacción (`CONFIRMED` objetivo / campos `PROPOSED`)
Para cumplir con `RF-PAG-03` y `RNF-DAT-04` sin violar `RNF-PCI-01`, cada transacción conservará únicamente metadatos no sensibles:
- Identificador interno único de transacción CGE y `establishment_id`.
- Identificador del pedido/venta asociado.
- Proveedor/pasarela utilizada.
- **Referencia única de transacción del proveedor** y código de autorización bancaria (cuando el proveedor lo retorne).
- Moneda (`NIO` / `C$` o `USD`, más *snapshot* de tipo de cambio aplicable según `RNF-DAT-04`) y monto autorizado (validado contra negativos inválidos, `RNF-DAT-05`).
- Tipo de instrumento (`DEBIT` / `CREDIT`) y franquicia/últimos 4 dígitos enmascarados (`****1234`) **solo si el proveedor los incluye en su respuesta autenticada**.
- Marcas de tiempo de creación y de confirmación autenticada, más huella de verificación.

---

## 5. Conciliación bancaria (`RF-PAG-05`)

- **`CONFIRMED` (Futuro):** El sistema deberá facilitar la conciliación entre los pagos electrónicos confirmados en CGE y las liquidaciones del banco adquirente.
- **`PROPOSED`:** Manejar un estado de conciliación separado del estado del cobro (`UNRECONCILED`, `RECONCILED`, `DISCREPANCY`), registrando lote/liquidación bancaria, fecha de depósito, monto bruto, comisión bancaria, retenciones aplicables y monto neto acreditado.
- **`PENDING` (Fase 2 — `OQ-014`):** Confirmar formato exacto del reporte de liquidación del proveedor seleccionado.

---

## 6. Comprobantes de pago descargables en PDF (`RF-PAG-06`)

- **`CONFIRMED` (Futuro):** Una vez que el pago alcance el estado `CONFIRMED`, el sistema permitirá generar y descargar un **comprobante de pago en PDF** con formato legible y consistente.
- **`PROPOSED` — Contenido mínimo del comprobante PDF:**
  - Logotipo e identificación de **Centro Gas Express** y del establecimiento receptor.
  - Número correlativo de comprobante interno, fecha (`DD/MM/AAAA`) y hora de confirmación.
  - Datos básicos del cliente y referencia del pedido asociado.
  - Monto y moneda pagada (`C$` o `USD`), método electrónico utilizado (sin datos sensibles de tarjeta) y **referencia de transacción del proveedor**.
  - Estado explícito: `PAGO CONFIRMADO`.
- **`PENDING` (Fase 2 — `OQ-015`):** Confirmar en Segunda Fase si este PDF operará solo como constancia administrativa interna o si requerirá formalidades fiscales específicas ante la DGI.

---

## 7. Criterios de aceptación (para Segunda Fase Post-MVP)

| ID | Criterio de aceptación verificable (Post-MVP, posterior a `GATE-07`) |
| :--- | :--- |
| **`CA-PAG-01`** | Ningún formulario, base de datos ni log de CGE recibe o almacena PAN completo, CVV o credenciales bancarias (`RNF-PCI-01`). |
| **`CA-PAG-02`** | Un pago electrónico solo cambia a `CONFIRMED` tras validar satisfactoriamente la respuesta autenticada del proveedor; redirecciones de navegador o notificaciones sin autenticar no confirman pagos (`PROP-003`, `RNF-PCI-02`). |
| **`CA-PAG-03`** | Reintentos duplicados de una notificación del proveedor son procesados de manera idempotente por la máquina de estados desacoplada sin duplicar pagos, asientos ni comprobantes (`PROP-003`, `RNF-PCI-03`). |
| **`CA-PAG-04`** | Cada transacción confirmada almacena su referencia de proveedor y *snapshot* monetario, permitiendo rastrearla en conciliación bancaria por establecimiento y bajo RBAC. |
| **`CA-PAG-05`** | Solo las transacciones en estado `CONFIRMED` permiten descargar el comprobante PDF de pago, incluyendo la referencia de transacción y respetando RBAC. |
