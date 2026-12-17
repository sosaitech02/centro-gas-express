import { ApiClientError } from './types';

/**
 * Traduce errores del cliente HTTP y códigos de la API a mensajes claros,
 * profesionales y naturales para el personal de Centro Gas Express.
 * Nunca expone nombres técnicos, códigos HTTP ni detalles internos.
 */
export function getHumanErrorMessage(
  err: unknown,
  fallback = 'No fue posible completar la operación. Intenta nuevamente.',
): string {
  if (!(err instanceof ApiClientError)) {
    return fallback;
  }

  switch (err.errorCode) {
    case 'NETWORK_ERROR':
      return 'No fue posible actualizar la información. Verifica tu conexión e intenta nuevamente.';
    case 'TIMEOUT_ERROR':
      return 'La consulta tardó más de lo esperado. Intenta nuevamente.';
    case 'TOO_MANY_REQUESTS':
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        return `Has realizado varias solicitudes en poco tiempo. Espera ${err.retryAfterSeconds} segundos antes de intentarlo nuevamente.`;
      }
      return 'Has realizado varias solicitudes en poco tiempo. Espera un momento antes de intentarlo nuevamente.';
    case 'SESSION_REVOKED':
    case 'REFRESH_TOKEN_REVOKED':
    case 'INVALID_REFRESH_TOKEN':
    case 'REFRESH_TOKEN_MISSING':
    case 'UNAUTHORIZED':
      return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
    case 'INVALID_CREDENTIALS':
      return 'Usuario o contraseña incorrectos. Verifica tus datos.';
    case 'ACCOUNT_INACTIVE':
      return 'Tu cuenta se encuentra desactivada. Contacta al Administrador General.';
    case 'PASSWORD_CHANGE_REQUIRED':
      return 'Debes actualizar tu contraseña antes de continuar.';
    case 'PRIVILEGE_ESCALATION_BLOCKED':
      return 'Contabilidad solo está autorizada para registrar cuentas de Motorizado.';
    case 'INSUFFICIENT_PERMISSIONS':
    case 'INSUFFICIENT_ROLE':
    case 'ESTABLISHMENT_ACCESS_DENIED':
    case 'ESTABLISHMENT_CONTEXT_REQUIRED':
    case 'FORBIDDEN':
      return 'No tienes autorización para realizar esta acción.';
    case 'LAST_GENERAL_ADMIN_PROTECTED':
      return 'No puedes desactivar ni cambiar el rol del último administrador activo.';
    case 'SELF_DEACTIVATION_FORBIDDEN':
      return 'No puedes desactivar tu propia cuenta.';
    case 'SELF_ROLE_DEMOTION_FORBIDDEN':
      return 'No puedes cambiar tu propio rol de Administrador General.';
    case 'USER_ALREADY_INACTIVE':
      return 'Esta cuenta ya se encuentra desactivada.';
    case 'USER_NOT_FOUND':
    case 'NOT_FOUND':
      return 'No encontramos el registro solicitado.';
    case 'CONFLICT':
      return 'Este nombre de usuario, correo electrónico o código de motorizado ya está registrado.';
    case 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD':
      return 'Detectamos un conflicto con una operación previa. Cierra el formulario e inténtalo de nuevo.';
    case 'EMPTY_UPDATE_PAYLOAD':
      return 'Realiza al menos un cambio antes de guardar.';
    case 'CATEGORY_CODE_TAKEN':
      return 'Ya existe una categoría con ese código en el establecimiento.';
    case 'BRAND_CODE_TAKEN':
      return 'Ya existe una marca con ese código en el establecimiento.';
    case 'SIZE_LABEL_TAKEN':
      return 'Ya existe un tamaño con esa etiqueta en el establecimiento.';
    case 'PRODUCT_SKU_TAKEN':
      return 'Ya existe un producto con ese SKU en el establecimiento.';
    case 'EXCHANGE_REQUIRES_EMPTY_RETURN':
      return 'La modalidad Intercambio requiere que el producto rastree el retorno del envase vacío.';
    case 'INVALID_COMMISSION_WEIGHTS':
      return 'Los pesos de reparto deben ser mayores que 0 y sumar exactamente 100 %.';
    case 'INVALID_COMMISSION_RATE':
      return 'La tasa de comisión debe ser un porcentaje válido entre 0 % y 100 %.';
    case 'INVALID_EXCHANGE_RATE':
      return 'El tipo de cambio debe ser mayor que 0.';
    case 'INVALID_LOCATION_THRESHOLDS':
      return 'Verifica los umbrales: 0 < sugerida < probable ≤ 1.0000.';
    case 'COMMISSION_RULE_CONFLICT':
    case 'EXCHANGE_RATE_CONFLICT':
    case 'PRODUCT_PRICE_CONFLICT':
    case 'CONCURRENCY_CONFLICT':
      return 'Otra vigencia fue registrada simultáneamente. Recarga e intenta de nuevo.';
    case 'INVALID_DATE_RANGE':
      return 'La fecha inicial no puede ser posterior a la fecha final.';
    case 'INVALID_DATE_FORMAT':
      return 'Verifica el formato de las fechas seleccionadas.';
    case 'INVALID_PHONE_FORMAT':
      return 'Ingresa un teléfono nicaragüense válido de 8 dígitos (puede incluir espacios, guiones o +505).';
    case 'DUPLICATE_CUSTOMER_PHONE':
      return 'El mismo teléfono aparece duplicado en este cliente.';
    case 'MULTIPLE_PRIMARY_PHONES':
      return 'Marca únicamente un teléfono como principal.';
    case 'DUPLICATE_CUSTOMER_LOCATION':
      return 'No puedes asociar la misma ubicación dos veces al mismo cliente.';
    case 'MULTIPLE_PRIMARY_LOCATIONS':
      return 'Marca únicamente una ubicación como principal.';
    case 'INVALID_LOCATION_REFERENCE':
      return 'Una de las ubicaciones seleccionadas no está activa o no pertenece al establecimiento.';
    case 'CUSTOMER_ALREADY_INACTIVE':
      return 'Este cliente ya se encuentra desactivado.';
    case 'CUSTOMER_NOT_FOUND':
      return 'No encontramos el cliente solicitado en este establecimiento.';
    case 'NEIGHBORHOOD_ALREADY_EXISTS':
      return 'Ya existe un barrio con ese nombre o equivalente en este establecimiento.';
    case 'NEIGHBORHOOD_NOT_FOUND':
      return 'El barrio seleccionado no existe o está inactivo.';
    case 'INVALID_COORDINATES':
      return 'Verifica las coordenadas GPS: latitud (-90 a 90) y longitud (-180 a 180) deben ingresarse juntas.';
    case 'POSSIBLE_DUPLICATE':
      return 'Se detectaron ubicaciones muy similares. Revisa los candidatos o confirma explícitamente si deseas crear una nueva.';
    case 'LOCATION_ALREADY_MERGED':
      return 'Esta ubicación ya fue fusionada y no puede modificarse ni volver a fusionarse.';
    case 'TARGET_LOCATION_INACTIVE':
      return 'La ubicación destino debe estar activa para recibir la fusión.';
    case 'SAME_LOCATION_MERGE':
      return 'Debes elegir dos ubicaciones distintas (origen y destino).';
    case 'FORBIDDEN_STATUS_CHANGE':
      return 'Solo el Administrador General puede cambiar el estado operativo de una ubicación.';
    case 'EMPTY_MATCH_SEARCH':
      return 'Ingresa al menos un teléfono, dirección principal o referencia para buscar coincidencias.';
    case 'DRIVER_CAPACITY_EXCEEDED':
      return 'La cantidad de cilindros supera la capacidad disponible del motorizado seleccionado. Asigna un segundo motorizado o confirma el despacho.';
    case 'DAMAGED_REPLACEMENT_PENDING_OLA_3':
      return 'Los reemplazos por cilindro dañado o con fuga estarán disponibles al habilitar el módulo de inventario.';
    case 'ORDER_NOT_FOUND':
      return 'No encontramos el pedido solicitado en este establecimiento.';
    case 'ORDER_NOT_ASSIGNABLE':
      return 'El pedido debe estar aprobado (o pendiente de reintento) para poder asignar un motorizado.';
    case 'ORDER_NOT_EDITABLE':
      return 'Solo se pueden modificar pedidos que aún estén pendientes de aprobación.';
    case 'ORDER_ALREADY_DELIVERED':
      return 'Este pedido ya fue entregado y no puede cancelarse.';
    case 'ORDER_ALREADY_CANCELLED':
      return 'Este pedido ya se encuentra cancelado.';
    case 'ORDER_ALREADY_HAS_ACTIVE_DELIVERY':
      return 'Este pedido ya tiene un motorizado asignado. Usa la opción Reasignar si deseas cambiarlo.';
    case 'ORDER_INVALID_STATUS_FOR_APPROVAL':
      return 'Este pedido ya fue aprobado o no se encuentra pendiente de aprobación.';
    case 'ORDER_ACCESS_DENIED':
    case 'DELIVERY_ACCESS_DENIED':
      return 'Solo puedes consultar o actualizar las entregas que tienes asignadas.';
    case 'DELIVERY_NOT_FOUND':
      return 'No encontramos la entrega solicitada.';
    case 'DELIVERY_NOT_REASSIGNABLE':
      return 'Solo se pueden reasignar entregas que aún no han sido completadas ni canceladas.';
    case 'INVALID_DELIVERY_TRANSITION':
      return 'Esta acción no corresponde al estado actual de la entrega. Actualiza la pantalla para ver el estado vigente.';
    case 'FAILURE_REASON_REQUIRED':
      return 'Describe el motivo de la incidencia (al menos 5 caracteres) antes de confirmar.';
    case 'DRIVER_NOT_FOUND':
      return 'El motorizado seleccionado no existe en este establecimiento.';
    case 'DRIVER_INACTIVE':
      return 'El motorizado seleccionado está inactivo y no puede recibir asignaciones.';
    case 'DRIVER_PROFILE_NOT_FOUND':
      return 'Tu cuenta no tiene un perfil de motorizado asignado en este establecimiento.';
    case 'PRODUCT_NOT_FOUND_OR_INACTIVE':
      return 'Uno de los productos seleccionados no está disponible en este establecimiento.';
    case 'PRODUCT_PRICE_NOT_CONFIGURED':
      return 'Uno de los productos seleccionados aún no tiene un precio vigente para esa modalidad.';
    case 'INVALID_PARTICIPANT_WEIGHTS':
      return 'Verifica el reparto entre motorizados: los porcentajes deben ser mayores que 0 y sumar 100 %.';
    case 'DUPLICATE_DELIVERY_DRIVER':
      return 'Selecciona dos motorizados distintos para la entrega compartida.';
    case 'INVALID_PARTICIPANT_COUNT':
      return 'Selecciona 1 o 2 motorizados para la entrega.';
    case 'LOCATION_NOT_ACTIVE':
      return 'La ubicación seleccionada ya fue fusionada o está inactiva. Selecciona una dirección activa.';
    case 'IDEMPOTENCY_IN_PROGRESS':
      return 'Esta solicitud ya se está procesando. Espera unos segundos y verifica el resultado.';
    case 'IDEMPOTENCY_CONCURRENCY_CONFLICT':
      return 'Se detectó una operación simultánea. Actualiza la información e intenta de nuevo.';
    case 'EXPECTED_TENDER_INSUFFICIENT':
      return 'El monto con el que paga el cliente es menor al total del pedido. Verifica la cantidad ingresada.';
    case 'TENDER_AMOUNT_NOT_APPLICABLE_FOR_POS':
      return 'El monto de billete solo aplica para pagos en efectivo, no para pagos con tarjeta.';
    case 'EXPECTED_PAYMENT_METHOD_REQUIRED':
      return 'Selecciona primero la forma de pago prevista antes de indicar el monto con el que paga el cliente.';
    case 'ACTIVE_EXCHANGE_RATE_REQUIRED':
      return 'No hay un tipo de cambio vigente configurado para calcular el cambio en córdobas. Consulta con el Administrador General.';
    case 'INVALID_EXPECTED_TENDER_AMOUNT':
      return 'Ingresa un monto válido mayor a cero con hasta 2 decimales.';
    case 'INSUFFICIENT_INVENTORY':
      return 'No hay existencias suficientes en bodega para completar esta operación. Verifica el saldo disponible en Inventario y Kardex.';
    case 'INSUFFICIENT_CUSTODY':
      return 'No hay suficientes unidades registradas en la custodia del motorizado para completar esta operación. Solicita a oficina registrar la carga en Custodia Motorizados.';
    case 'INVALID_STOCK_CONDITION_FOR_PRODUCT':
      return 'La condición seleccionada no aplica para este tipo de producto. Los cilindros usan Llenos, Vacíos o Dañados / Con fuga; agua y accesorios usan Estándar.';
    case 'INVALID_LOAD_CONDITION':
      return 'Solo se pueden cargar a custodia unidades disponibles para entrega (Llenos en cilindros o Estándar en accesorios).';
    case 'INVALID_QUANTITY_DELTA':
      return 'La cantidad del ajuste debe ser un número entero distinto de cero.';
    case 'PRODUCT_NOT_FOUND':
      return 'El producto seleccionado no existe en este establecimiento.';
    case 'PRODUCT_INACTIVE':
      return 'El producto seleccionado está inactivo y no admite esta operación.';
    case 'SUPPLIER_ALREADY_EXISTS':
      return 'Ya existe un proveedor registrado con ese nombre en este establecimiento.';
    case 'SUPPLIER_NOT_FOUND':
      return 'No encontramos el proveedor seleccionado en este establecimiento.';
    case 'SUPPLIER_INACTIVE':
      return 'El proveedor seleccionado está inactivo. Actívalo o selecciona otro proveedor activo.';
    case 'PURCHASE_NOT_FOUND':
      return 'No encontramos la compra solicitada en este establecimiento.';
    case 'PURCHASE_ALREADY_CONFIRMED':
      return 'Esta compra ya fue confirmada e ingresada al inventario.';
    case 'PURCHASE_ALREADY_VOIDED':
      return 'Esta compra ya se encuentra anulada.';
    case 'PURCHASE_CONFIRMED_CANNOT_BE_CANCELLED':
      return 'Una compra confirmada ya impactó el inventario y no puede anularse. Si requieres corregir existencias, solicita un ajuste al Administrador General.';
    case 'EMPTIES_RETURN_NOT_APPLICABLE':
      return 'La entrega de envases vacíos al proveedor solo aplica para cilindros de gas.';
    case 'DUPLICATE_PRODUCT_IN_PURCHASE':
    case 'DUPLICATE_PRODUCT_IN_BATCH':
    case 'DUPLICATE_ITEM_IN_BATCH':
      return 'No repitas el mismo producto en dos líneas distintas; consolida la cantidad en una sola fila.';
    case 'DAMAGED_REPLACEMENT_REQUIRES_DELIVERED_ORDER':
      return 'Solo se puede registrar una reposición por fuga o daño sobre un pedido que ya fue entregado.';
    case 'ORDER_HAS_NO_ELIGIBLE_CYLINDERS':
      return 'Este pedido no contiene cilindros elegibles para reposición por fuga o daño.';
    case 'REPLACEMENT_REASON_REQUIRED':
      return 'Describe el motivo de la reposición por fuga o daño (mínimo 5 caracteres).';
    case 'INVALID_REPLACEMENT_ITEM':
      return 'Verifica el cilindro y la cantidad seleccionada para reposición; no puede superar lo entregado en el pedido original.';
    case 'REPLACEMENT_ITEMS_ONLY_FOR_DAMAGED_REPLACEMENT':
      return 'La selección de cilindros a reponer solo aplica para despachos de reposición por fuga o daño.';
    case 'CUSTODY_ACCESS_DENIED':
      return 'Solo puedes consultar tu propia custodia de cilindros.';
    case 'ACTIVE_COMMISSION_RULE_NOT_FOUND':
      return 'No hay una regla de comisión vigente configurada para este establecimiento. Consulta con el Administrador General.';
    case 'COMMISSION_ACCESS_DENIED':
      return 'Solo puedes consultar tus propias comisiones y liquidaciones confirmadas.';
    case 'NO_ELIGIBLE_COMMISSION_ENTRIES':
      return 'No existen comisiones pendientes de liquidar para este motorizado en el período seleccionado.';
    case 'COMMISSION_ENTRIES_NOT_ELIGIBLE':
      return 'Una o más comisiones seleccionadas ya pertenecen a otra liquidación o no corresponden a este motorizado.';
    case 'COMMISSION_ADJUSTMENTS_NOT_ELIGIBLE':
      return 'Uno o más ajustes seleccionados ya fueron incluidos en otra liquidación.';
    case 'SETTLEMENT_NET_PAYABLE_NEGATIVE':
      return 'El monto neto a pagar de la liquidación no puede ser menor a C$ 0.00.';
    case 'SETTLEMENT_CONFIRMATION_REQUIRED':
      return 'Debes confirmar explícitamente la aprobación definitiva de la liquidación.';
    case 'COMMISSION_SETTLEMENT_NOT_FOUND':
      return 'No encontramos la liquidación solicitada en este establecimiento.';
    case 'COMMISSION_SETTLEMENT_ALREADY_SETTLED':
      return 'Esta liquidación ya fue aprobada y cerrada de forma definitiva.';
    case 'COMMISSION_SETTLEMENT_VOIDED':
      return 'Esta pre-liquidación se encuentra anulada y no admite cambios.';
    case 'COMMISSION_SETTLEMENT_EMPTY':
      return 'La pre-liquidación no contiene comisiones vinculadas para aprobar.';
    case 'COMMISSION_ENTRY_ALREADY_FINALIZED':
      return 'Una o más comisiones del corte ya se encuentran liquidadas o anuladas.';
    case 'COMMISSION_SETTLEMENT_IMMUTABLE':
      return 'Una liquidación aprobada es definitiva y no puede anularse. Si necesitas una corrección, registra una nota de ajuste.';
    case 'COMMISSION_SETTLEMENT_ALREADY_VOIDED':
      return 'Esta pre-liquidación ya se encuentra anulada.';
    case 'COMMISSION_ENTRY_NOT_FOUND':
      return 'No encontramos la comisión seleccionada en este establecimiento.';
    case 'COMMISSION_ENTRY_DRIVER_MISMATCH':
      return 'La comisión seleccionada no pertenece al motorizado indicado.';
    case 'COMMISSION_SETTLEMENT_DRIVER_MISMATCH':
      return 'La liquidación seleccionada no pertenece al motorizado indicado.';
    case 'INVALID_ADJUSTMENT_AMOUNT':
      return 'Ingresa un monto de ajuste distinto de cero con hasta 2 decimales (puede ser positivo o negativo).';
    case 'CASH_REGISTER_NOT_FOUND':
      return 'No encontramos la caja seleccionada en este establecimiento.';
    case 'CASH_REGISTER_INACTIVE':
      return 'La caja seleccionada se encuentra inactiva y no permite abrir sesión.';
    case 'CASH_SESSION_ALREADY_OPEN':
      return 'Ya existe una sesión de caja abierta. Ciérrala antes de abrir una nueva.';
    case 'CASH_SESSION_NOT_OPEN':
      return 'No hay una sesión de caja abierta para completar esta operación. Abre una sesión primero.';
    case 'CASH_SESSION_NOT_FOUND':
      return 'No encontramos la sesión de caja solicitada.';
    case 'CASH_SESSION_ALREADY_CLOSED':
      return 'Esta sesión de caja ya fue cerrada de forma definitiva y no admite nuevos movimientos ni anulaciones.';
    case 'ORDER_ALREADY_PAID':
      return 'Este pedido ya tiene un cobro registrado en caja.';
    case 'ORDER_NOT_ELIGIBLE_FOR_PAYMENT':
      return 'Solo se pueden cobrar pedidos que ya hayan sido entregados al cliente.';
    case 'PAYMENT_AMOUNT_INSUFFICIENT':
      return 'El monto recibido es menor al total del pedido. Verifica la cantidad ingresada.';
    case 'PAYMENT_METHOD_CURRENCY_MISMATCH':
      return 'La moneda seleccionada no coincide con el método de pago elegido.';
    case 'POS_PAYMENT_AMOUNT_MISMATCH':
      return 'El monto del comprobante de tarjeta no coincide con el total del pedido.';
    case 'POS_REFERENCE_NOT_APPLICABLE':
      return 'La referencia del comprobante solo aplica para pagos con tarjeta en terminal POS.';
    case 'INVALID_POS_REFERENCE_PAN_DETECTED':
      return 'No ingreses números de tarjeta ni códigos de seguridad. Registra únicamente el número de autorización o comprobante.';
    case 'INVALID_PAYMENT_AMOUNT':
    case 'INVALID_ORDER_TOTAL':
      return 'Ingresa un monto de cobro válido mayor a cero con hasta 2 decimales.';
    case 'PAYMENT_NOT_FOUND':
      return 'No encontramos el cobro solicitado en este establecimiento.';
    case 'PAYMENT_ALREADY_VOIDED':
      return 'Este cobro ya se encuentra anulado.';
    case 'INVALID_CASH_MOVEMENT_TYPE':
      return 'Los cobros de pedidos deben registrarse desde el flujo de Registrar cobro.';
    case 'INVALID_CASH_MOVEMENT_DIRECTION':
      return 'El sentido del movimiento (entrada o salida) no corresponde al tipo seleccionado.';
    case 'INVALID_CASH_MOVEMENT_AMOUNT':
      return 'Ingresa un monto de movimiento mayor a cero con hasta 2 decimales.';
    case 'INSUFFICIENT_CASH_IN_SESSION':
      return 'No hay saldo suficiente en efectivo en esta sesión de caja para registrar la salida solicitada.';
    case 'EMPTY_DRIVER_CASH_SETTLEMENT':
      return 'Ingresa al menos un monto mayor a cero en efectivo o comprobantes recibidos del motorizado.';
    case 'PAYMENTS_NOT_ELIGIBLE_FOR_DRIVER_SETTLEMENT':
      return 'Uno o más cobros seleccionados ya fueron rendidos o no pertenecen a la sesión activa.';
    case 'DRIVER_CASH_SETTLEMENT_NOT_FOUND':
    case 'DRIVER_CASH_SETTLEMENT_SESSION_MISMATCH':
      return 'La rendición del motorizado seleccionada no corresponde a la sesión de caja activa.';
    case 'INVALID_OPENING_CASH':
    case 'INVALID_COUNTED_AMOUNT':
    case 'INVALID_DRIVER_SETTLEMENT_AMOUNT':
      return 'Ingresa montos válidos iguales o mayores a cero con hasta 2 decimales.';
    case 'VALIDATION_ERROR':
      return 'Revisa los campos del formulario; algunos datos no tienen el formato correcto.';
    default:
      break;
  }

  if (err.statusCode === 429) {
    return 'Has realizado varias solicitudes en poco tiempo. Espera un momento antes de intentarlo nuevamente.';
  }
  if (err.statusCode === 401) {
    return 'Tu sesión ha expirado. Inicia sesión nuevamente.';
  }
  if (err.statusCode === 403) {
    return 'No tienes autorización para realizar esta acción.';
  }
  if (err.statusCode === 409) {
    return 'No fue posible guardar porque existe un conflicto con la información actual.';
  }
  if (err.statusCode >= 500) {
    return 'El servicio no pudo procesar la solicitud en este momento. Intenta nuevamente.';
  }

  return fallback;
}

export function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.message === 'The operation was aborted.')
  );
}
