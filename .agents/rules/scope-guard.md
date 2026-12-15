# Guardia de Alcance y Disciplina de Fases — Centro Gas Express (CGE)

1. **Verdad canónica primero:** Leer `docs/PROJECT-STATE.md` y `docs/GATES-REGISTRY.md` antes de planificar cambios o explorar carpetas. Consultar `docs/SCOPE.md` y `docs/DECISION-LOG.md` solo cuando el tema lo requiera.
2. **Gobernanza por Gates (`GATE-01` a `GATE-07`):** Validar siempre el estado real con evidencia verificable. **Nunca inferir aprobaciones** ni avanzar sobre un Gate en `PENDING`.
3. **Bloqueo previo a `GATE-03`:** **Prohibido** generar código fuente, `prisma/schema.prisma`, migraciones, instalación de dependencias o configuraciones de infraestructura mientras `GATE-03` no esté `APPROVED` en `docs/GATES-REGISTRY.md`.
4. **Exclusiones estrictas del MVP (`OUT OF SCOPE`):**
   - **Crédito comercial** (no permitido bajo ninguna forma en el MVP).
   - **Transferencias bancarias manuales / ACH** y **pagos electrónicos en línea** (Segunda Fase, `GATE-07`; en MVP solo débito presencial vía POS externo sin PAN/CVV).
   - **Impresión operativa de ubicaciones** y hardware térmico (Segunda Fase, `GATE-06`).
   - **Comisiones por distancia** (`DEC-009`).
   - **WhatsApp, n8n y ElevenLabs.**
   - **Borrado físico destructivo (`DELETE`)** de registros operativos o históricos para cualquier rol (`DEC-008`, `RNF-DAT-03`).
5. **Idioma del MVP:** Operación inicial en **español**. No se exige librería de internacionalización ni paridad bilingüe en el MVP, sin bloquear soporte futuro de otros idiomas si el negocio lo aprobara después.
6. **Seguridad y Git:** Prohibido almacenar PAN/CVV/credenciales bancarias (`RNF-PCI-01`), prohibido escalar privilegios desde `Contabilidad` (`RNF-SEG-03`), y prohibido hacer commits/pushes directos a ramas protegidas o sin autorización explícita.
