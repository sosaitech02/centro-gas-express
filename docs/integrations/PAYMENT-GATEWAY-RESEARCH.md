# CGE — Investigación de Pasarelas y Proveedores de Pago en Nicaragua

- **Estado del documento:** `BORRADOR (Estructura en línea base GATE-01)`
- **Versión:** `0.3.0`
- **Última actualización:** `2026-12-15`
- **Ubicación:** `docs/integrations/PAYMENT-GATEWAY-RESEARCH.md`
- **Clasificación de alcance:** `SEGUNDA FASE / INVESTIGACIÓN PENDIENTE` (`PENDING`) — *Pre-requisito obligatorio para `GATE-07`; no bloquea ni retrasa el desarrollo del MVP (`DEC-011`).*

---

## 1. Propósito, frontera documental y niveles de verificación

**Frontera exacta:** Este documento registra exclusivamente el **marco regulatorio en Nicaragua y la evaluación preliminar de bancos adquirentes y proveedores de servicios de pago (PSP)**; el flujo funcional interno del sistema, la máquina de estados aprobada para el futuro (`PROP-003`), las reglas de seguridad y los comprobantes PDF se especifican únicamente en [`docs/modules/finance/ONLINE-PAYMENTS.md`](../modules/finance/ONLINE-PAYMENTS.md).

### Clasificación estricta de niveles de verificación en este documento
Para evitar que agentes posteriores confundan referencias preliminares con hechos contractuales o técnicos cerrados, toda información aquí contenida distingue explícitamente tres niveles:

1. **`VERIFICADO EN FUENTE OFICIAL PÚBLICA`:** Información respaldada directamente por una URL institucional oficial del BCN o de un banco nicaragüense registrada en la **Sección 2** con su fecha de consulta.
2. **`INFORMACIÓN PRELIMINAR APORTADA POR EL PROYECTO (PENDIENTE DE VALIDACIÓN BANCARIA)`:** Datos comerciales, operativos o de costos referenciales recopilados preliminarmente por el responsable del proyecto, que **aún no cuentan con cotización formal ni manual oficial adjunto** y no deben presentarse como precios vigentes ni garantías técnicas cerradas.
3. **`PENDING (CONFIRMACIÓN DIRECTA CON EL BANCO — SEGUNDA FASE)`:** Aspectos contractuales, tarifarios y manuales técnicos que deberán confirmarse directamente con el proveedor en la Segunda Fase (`OQ-011` a `OQ-015`, sin bloquear el MVP según `DEC-011`).

### Reglas innegociables (`CONFIRMED`)
- **Ningún proveedor ha sido seleccionado** (`GATE-07` permanece `PENDING`).
- **No se afirma que ningún banco ofrezca un webhook específico o una API determinada** mientras no se cuente con su manual técnico oficial vigente para Nicaragua.

---

## 2. Fuentes oficiales públicas consultadas

Todas las URLs oficiales listadas a continuación fueron verificadas el **`2026-12-15`** (sin incluir fragmentos publicitarios ni textos ajenos a la investigación):

| Ref. | Institución | Nombre de la página o documento | URL canónica | Fecha de consulta | Qué afirmación respalda | Qué información continúa sin verificar |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `[F1]` | **Banco Central de Nicaragua (BCN)** | Norma de los Proveedores de Tecnología Financiera de Servicios de Pago y Proveedores de Servicios de Activos Virtuales | https://www.bcn.gob.ni/sites/default/files/normas_disposiciones/CD_Norma_Proveedores_PSP_PSAV.pdf | `2026-12-15` | Marco legal nicaragüense que regula adquirentes, agregadores/subadquirentes y exigencia de autorización ante el BCN. | Aplicación específica a contratos particulares de adquirencia bancaria tradicional supervisada por SIBOIF. |
| `[F2]` | **Banco Central de Nicaragua (BCN)** | Lista de Proveedores Autorizados | https://bcn.gob.ni/lista-de-proveedores-autorizados | `2026-12-15` | Existencia del padrón público oficial donde verificar licencias/registros vigentes de PSP no bancarios en Nicaragua. | Verificación puntual del estatus vigente de agregadores regionales al momento futuro de contratar en Fase 2. |
| `[F3]` | **BAC Credomatic Nicaragua** | Ventas Digitales — PYMES (`E-Commerce` y soluciones digitales) | https://www.baccredomatic.com/es-ni/pymes/ventas-digitales | `2026-12-15` | Oferta pública en Nicaragua de `E-Commerce` (pasarela para sitios web/apps) y `Compra-Click`, aceptación de tarjetas de débito/crédito nac./int., protocolo `3D Secure` y reportería. | Tarifario vigente, monedas de liquidación, arquitectura técnica interna (FAC / BAC API Center), API, webhooks y Sandbox. |
| `[F4]` | **BAC Credomatic Nicaragua** | Centro de Ayuda Comercios Afiliados — `Compra Click` (Nicaragua) | https://ayuda.baccredomatic.com/para_empresas_o_negocios/comercios_afiliados/compra-click?country=es-ni | `2026-12-15` | Funcionamiento por enlaces de pago sin sitio web propio, requisito de ser comercio afiliado, cuenta activa en BAC Nicaragua, contrato/adendum y canales oficiales `(505) 1-800-1111` / `pagosenlinea@baccredomatic.ni`. | Costos vigentes de inscripción/mensualidad/comisión y si Compra Click posee API programática y notificaciones automáticas o es solo portal manual. |
| `[F5]` | **Banco LAFISE Bancentro (Nicaragua)** | Adquirencia — `E-Commerce LAFISE` | https://www.lafise.com/blb/banca-personal/adquirencia/ecommerce/ | `2026-12-15` | Oferta pública de pasarela `E-Commerce LAFISE` y `Links de Pago` para débito/crédito, y lista documental pública diferenciada para Persona Natural y Persona Jurídica. | Tarifario, franquicias exactas, monedas `NIO`/`USD`, plazos de liquidación y manuales de API/webhooks/Sandbox. |
| `[F6]` | **BANPRO Grupo Promerica (Nicaragua)** | Banca — Solución `E-commerce` | https://www.banprogrupopromerica.com.ni/banca-de-personas/e-commerce/ | `2026-12-15` | Oferta pública de pasarela de comercio electrónico en Nicaragua procesada sobre tecnología **CyberSource** (Visa) con prevención de fraude y tokenización. | Requisitos detallados de afiliación comercial, costos de implementación/mensualidad/transacción, monedas y manuales de API/webhooks/Sandbox. |

---

## 3. Marco regulatorio aplicable en Nicaragua (BCN)

- **`VERIFICADO EN FUENTE OFICIAL PÚBLICA` (`[F1]`, `[F2]`):** Los Proveedores de Servicios de Pago (adquirentes y agregadores/subadquirentes) que operan en Nicaragua están sujetos a regulación y registro/licencia ante el BCN.
- **Regla de gobernanza para CGE (`CONFIRMED`):** En Segunda Fase, antes de considerar cualquier agregador o pasarela no bancaria, deberá comprobarse su autorización vigente en `[F2]` y su banco liquidador local.

---

## 4. Investigación ampliada de BAC Credomatic Nicaragua (Oficial vs. Preliminar)

A continuación se sistematiza lo investigado sobre **BAC Credomatic Nicaragua**, separando lo publicado oficialmente (`[F3]`, `[F4]`) de la **información preliminar aportada por el responsable del proyecto (`2026-12-15`)** que requiere validación directa con el banco en Segunda Fase:

### 4.1. Afiliación comercial y titularidad del trámite
- **`VERIFICADO EN FUENTE OFICIAL PÚBLICA` (`[F4]`):** Para operar con soluciones como `Compra Click` en Nicaragua se exige ser comercio afiliado a BAC Credomatic, mantener cuenta bancaria activa en BAC Nicaragua y suscribir el contrato de afiliación y adendum respectivo.
- **`INFORMACIÓN PRELIMINAR APORTADA POR EL PROYECTO` (sujeta a validación bancaria):**
  - **Titularidad obligatoria del comercio:** La afiliación comercial debe tramitarla directamente la empresa o titular propietario del negocio (**a nombre del comercio**, nunca a nombre del desarrollador independiente).
  - **Autorización de contacto técnico:** Una vez iniciado o aprobado el trámite comercial, el cliente debe autorizar formalmente al desarrollador como **contacto técnico** ante el banco cuando corresponda para recibir documentación e interactuar con soporte de integración.
  - **Documentación referencial recopilada:** Se mencionan cuenta activa en BAC Nicaragua, RUC, documentación de constitución de sociedad, identificación del representante legal y formularios de afiliación según la figura jurídica del comercio.
- **`PENDING` (Confirmar con BAC en Fase 2 — `OQ-011`, `OQ-014`):** No asumir que todos los requisitos documentales o financieros aplican de igual manera a **Personas Naturales** y a **Personas Jurídicas**; verificar lista exacta de requisitos con un ejecutivo de adquirencia de BAC Nicaragua.

### 4.2. Productos de BAC evaluados y referencias preliminares de costos
- **`BAC Compra Click` (Enlaces de pago):**
  - *Verificado en `[F3]`, `[F4]`:* Orientado a generar enlaces de pago para cobro remoto por mensajería/redes con tarjetas de débito y crédito bajo 3D Secure.
  - *Información preliminar aportada por el proyecto (**NO cotización vigente**):* Se recopilaron referencias aproximadas de **inscripción de `USD 20`** y **mantenimiento mensual de `USD 10`**, adicionales a la comisión por transacción.
  - *Restricción obligatoria (`PENDING`):* **No asumir que estos precios estén vigentes ni que representen el costo contractual final.** Además, debe confirmarse si `Compra Click` permite automatización servidor-a-servidor o solo generación manual en portal bancario.
- **`BAC E-commerce` (Integración en aplicación o sistema):**
  - *Verificado en `[F3]`:* Orientado a integrar cobros con tarjetas de débito y crédito nacionales/internacionales en sitios web o aplicaciones con 3D Secure.
  - *Información preliminar aportada por el proyecto (**NO cotización vigente**):* Se recopilaron referencias aproximadas de **activación de `USD 75`**, **mensualidad de `USD 35`** y **`USD 0.10` por transacción**, además de la comisión porcentual correspondiente.
  - *Restricción obligatoria (`PENDING`):* **No presentar estos importes como cotización vigente.** Confirmar directamente con BAC costos contractuales, tasas diferenciadas para débito vs. crédito, retenciones, monedas (`NIO`/`USD`), modalidades técnicas y condiciones comerciales.

### 4.3. Autorización técnica, componentes y mecanismos de integración (`PENDING`)
Los siguientes puntos recopilados preliminarmente por el proyecto quedan registrados estrictamente como **aspectos por confirmar con documentación oficial de BAC**:
1. Procedimiento formal de autorización del desarrollador como contacto técnico del comercio.
2. Entrega oficial de manuales vigentes de integración para Nicaragua.
3. Esquema de emisión, rotación y resguardo de credenciales y llaves de seguridad.
4. Disponibilidad real, alcance y condiciones de acceso al entorno **Sandbox** de pruebas.
5. Especificación exacta de **API**, mecanismos de notificación asíncrona y validación criptográfica/autenticación de respuestas (indispensables para cumplir `RF-PAG-04` y `PROP-003`).
6. Requisitos de certificación técnica y pruebas homologadas previas al paso a producción.
7. Confirmación de la plataforma subyacente empleada actualmente por BAC Nicaragua según el producto contratado (por ejemplo, posible uso de **BAC API Center**, **First Atlantic Commerce — FAC** u otros componentes regionales).

> **Advertencia técnica (`CONFIRMED`):** No se afirma que BAC ofrezca un webhook específico ni una API determinada mientras no exista documentación técnica oficial entregada por el banco que lo demuestre.

### 4.4. Seguridad y requisitos preliminares de producción (`INFORMACIÓN PRELIMINAR` / `PENDING`)
Se registran como requisitos preliminares habituales en procesos de certificación bancaria —**sin convertirlos en requisitos cerrados hasta verificar los manuales oficiales del producto que se elija**—:
- Dominio público con **HTTPS** activo y certificado **SSL** válido.
- Compatibilidad estricta con las versiones vigentes de **TLS** exigidas por el proveedor/procesador.
- Publicación visible de políticas comerciales del comercio (privacidad, términos, cancelación y devolución/reembolso).
- Cumplimiento de lineamientos de presentación de marcas de tarjetas y sellos/elementos de seguridad del proveedor (ej. flujos 3D Secure).
- Ejecución y aprobación de validación técnica previa a habilitar credenciales de producción.

### 4.5. Diferencia crítica entre pagos con tarjeta y transferencias bancarias (ACH)
- **`CONFIRMED` (Distinción conceptual y arquitectónica obligatoria):**
  1. Una **pasarela de tarjetas** (o solución de enlaces como Compra Click) procesa pagos con **tarjetas de débito o crédito** a través de redes adquirentes y liquida los fondos resultantes en la cuenta del comercio según los plazos y deducciones del contrato de afiliación.
  2. Dicho mecanismo **no equivale** a una transferencia electrónica interbancaria **ACH** de banco a banco ni a una transferencia directa entre cuentas en banca en línea.
  3. Automatizar la verificación o conciliación de transferencias bancarias directas (ACH o internas) requeriría investigar por separado servicios empresariales/corporativos del banco, existencia de APIs de tesorería, requisitos de elegibilidad y costos asociados.
  4. **No debe asumirse** que BAC (ni otro banco local) ofrezca un enlace o API ACH abierta para este giro o tamaño de comercio.

---

## 5. Resumen de otros proveedores evaluados en Nicaragua

### 5.1. Banco LAFISE Bancentro Nicaragua — `E-Commerce LAFISE` y `Links de Pago`
- **`VERIFICADO EN FUENTE OFICIAL PÚBLICA` (`[F5]`):** Ofrece pasarela web y enlaces de pago para tarjetas de débito y crédito, publicando requisitos documentales diferenciados para Persona Natural (solicitud, cédula, RUC, matrícula municipal vigente) y Persona Jurídica (solicitud, escritura de constitución, poder general de administración, certificación de junta directiva, cédulas y RUC).
- **`PENDING` (Fase 2):** Costos de afiliación/mensualidad/transacción, monedas `NIO`/`USD`, plazos de liquidación y manuales oficiales de API, notificaciones autenticadas y Sandbox.

### 5.2. BANPRO Grupo Promerica Nicaragua — `E-commerce BANPRO`
- **`VERIFICADO EN FUENTE OFICIAL PÚBLICA` (`[F6]`):** Ofrece pasarela de pagos en línea para comercios en Nicaragua respaldada tecnológicamente por **CyberSource** (Visa), con herramientas antifraude y tokenización.
- **`PENDING` (Fase 2):** Requisitos formales de afiliación según figura jurídica, estructura completa de costos, monedas de procesamiento/liquidación y confirmación del esquema técnico CyberSource habilitado en Nicaragua (API/Secure Acceptance, notificaciones firmadas y Sandbox).

### 5.3. Otros bancos locales y agregadores regionales (`PENDING` — Fase 2)
- **Otros bancos adquirentes (ej. Ficohsa, BDF) y pasarelas regionales (ej. PixelPay, Tilopay):** Permanecen como alternativas potenciales en `PENDING`, sujetas en Segunda Fase a comprobar primero autorización vigente en la lista oficial del BCN (`[F2]`), banco liquidador en Nicaragua, costos de intermediación y soporte de notificaciones autenticadas servidor-a-servidor.

---

## 6. Matriz comparativa consolidada (Estado al `2026-12-15`)

| Criterio | BAC E-commerce | BAC Compra Click | LAFISE E-commerce | BANPRO E-commerce | Otros PSP / Agregadores |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Modalidad pública verificada** | Pasarela web/app (`[F3]`) | Enlaces de pago (`[F4]`) | Pasarela web y Links (`[F5]`) | Pasarela sobre CyberSource (`[F6]`) | `PENDING` |
| **Afiliación comercial** | Preliminar: trámite directo por el comercio + cuenta BAC + contacto técnico autorizado; detalle oficial `PENDING` | Oficial `[F4]`: comercio afiliado + cuenta BAC + contrato/adendum | Oficial `[F5]`: requisitos publicados para P. Natural y P. Jurídica | `PENDING` confirmación comercial | `PENDING` (exige validar licencia BCN `[F2]`) |
| **Costos referenciales** | **Preliminar no verificado:** ~USD 75 activación, ~USD 35/mes, ~USD 0.10/tx + comisión (`PENDING` cotización vigente) | **Preliminar no verificado:** ~USD 20 inscripción, ~USD 10/mes + comisión (`PENDING` cotización vigente) | `PENDING` cotización formal | `PENDING` cotización formal | `PENDING` cotización formal |
| **Monedas (`NIO` / `USD`)** | `PENDING` confirmación oficial | `PENDING` confirmación oficial | `PENDING` confirmación oficial | `PENDING` confirmación oficial | `PENDING` confirmación oficial |
| **API / Webhooks / Sandbox** | `PENDING` manual oficial (evaluar FAC / BAC API Center) | `PENDING` verificar si existe API/webhook o es solo manual | `PENDING` manual oficial | `PENDING` manual oficial CyberSource NI | `PENDING` manual oficial |
| **Equivalencia con ACH** | **No equivale a ACH** (procesa tarjetas) | **No equivale a ACH** (procesa tarjetas) | **No equivale a ACH** (procesa tarjetas) | **No equivale a ACH** (procesa tarjetas) | **No equivale a ACH** |
| **Estado de selección** | **NO SELECCIONADO** (`PENDING`) | **NO SELECCIONADO** (`PENDING`) | **NO SELECCIONADO** (`PENDING`) | **NO SELECCIONADO** (`PENDING`) | **NO SELECCIONADO** (`PENDING`) |

---

## 7. Hoja de ruta para Segunda Fase y desbloqueo de `GATE-07`

Conforme a `DEC-011` (`2026-12-15`), **esta investigación no bloquea el desarrollo ni la presentación del MVP**. Cuando se abra formalmente la Segunda Fase, el cierre de `GATE-07` exigirá:

1. Resolver internamente con el cliente `OQ-011`, `OQ-012`, `OQ-013` y `OQ-015` en [`OPEN-QUESTIONS.md`](../OPEN-QUESTIONS.md).
2. Gestionar desde el comercio la consulta formal ante los bancos preseleccionados para validar por escrito tarifas vigentes, requisitos según figura jurídica, designación de contacto técnico y entrega de manuales oficiales (API, notificaciones autenticadas compatibles con `PROP-003` y acceso a Sandbox).
3. Verificar registro vigente ante el BCN (`[F2]`) en caso de evaluar cualquier PSP no bancario.
4. Documentar la evidencia oficial verificada y obtener aprobación explícita del cliente en `GATE-07` antes de escribir cualquier línea de integración bancaria.
