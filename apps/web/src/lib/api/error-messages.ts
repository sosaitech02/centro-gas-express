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
