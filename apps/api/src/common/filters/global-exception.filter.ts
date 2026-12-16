import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { AuthenticatedRequest } from '../types/auth.types';

interface StandardErrorBody {
  statusCode: number;
  errorCode: string;
  message: string;
  details: unknown[];
  timestamp: string;
  requestId: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<AuthenticatedRequest>();
    const requestId = request.requestId ?? `req_${randomUUID()}`;
    const timestamp = new Date().toISOString();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorCode = 'INTERNAL_SERVER_ERROR';
    let message = 'Ha ocurrido un error interno en el servidor.';
    let details: unknown[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const raw = exception.getResponse();

      if (typeof raw === 'string') {
        message =
          statusCode === HttpStatus.TOO_MANY_REQUESTS
            ? 'Demasiados intentos en poco tiempo. Espera un momento antes de volver a intentar.'
            : raw;
        errorCode = this.defaultCodeForStatus(statusCode);
      } else if (typeof raw === 'object' && raw !== null) {
        const obj = raw as Record<string, unknown>;
        errorCode =
          typeof obj.errorCode === 'string'
            ? obj.errorCode
            : this.defaultCodeForStatus(statusCode);

        if (Array.isArray(obj.message)) {
          message = 'Error de validación en los datos enviados.';
          details = obj.message;
          errorCode = 'VALIDATION_ERROR';
        } else if (typeof obj.message === 'string') {
          message = obj.message;
        }

        if (Array.isArray(obj.details)) {
          details = obj.details;
        }
      }
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      'type' in exception &&
      (exception as { type?: string }).type === 'entity.too.large'
    ) {
      statusCode = HttpStatus.PAYLOAD_TOO_LARGE;
      errorCode = 'PAYLOAD_TOO_LARGE';
      message = 'El tamaño de la solicitud excede el límite permitido.';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002':
          statusCode = HttpStatus.CONFLICT;
          errorCode = 'CONFLICT';
          message = 'Ya existe un registro con los valores únicos proporcionados.';
          details = exception.meta?.target ? [{ target: exception.meta.target }] : [];
          break;
        case 'P2003':
          statusCode = HttpStatus.BAD_REQUEST;
          errorCode = 'FOREIGN_KEY_VIOLATION';
          message = 'La referencia especificada no existe o pertenece a otro establecimiento.';
          break;
        case 'P2025':
          statusCode = HttpStatus.NOT_FOUND;
          errorCode = 'NOT_FOUND';
          message = 'El recurso solicitado no fue encontrado.';
          break;
        default:
          statusCode = HttpStatus.BAD_REQUEST;
          errorCode = `DATABASE_${exception.code}`;
          message = 'Error de integridad en la operación de base de datos.';
          break;
      }
    } else {
      this.logger.error(
        `Unhandled error [${requestId}]: ${exception instanceof Error ? exception.message : String(exception)}`,
      );
    }

    const body: StandardErrorBody = {
      statusCode,
      errorCode,
      message,
      details,
      timestamp,
      requestId,
    };

    response.setHeader('X-Request-Id', requestId);
    const retryAfterSeconds = (exception as { retryAfterSeconds?: unknown })
      ?.retryAfterSeconds;
    if (typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0) {
      response.setHeader('Retry-After', String(Math.ceil(retryAfterSeconds)));
    }
    response.status(statusCode).json(body);
  }

  private defaultCodeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'BAD_REQUEST';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'UNPROCESSABLE_ENTITY';
      case HttpStatus.PAYLOAD_TOO_LARGE:
        return 'PAYLOAD_TOO_LARGE';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'TOO_MANY_REQUESTS';
      default:
        return 'HTTP_ERROR';
    }
  }
}
