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
    case 'INVALID_DATE_RANGE':
      return 'La fecha inicial no puede ser posterior a la fecha final.';
    case 'INVALID_DATE_FORMAT':
      return 'Verifica el formato de las fechas seleccionadas.';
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
