import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { Observable, tap } from 'rxjs';
import type { AuthenticatedRequest } from '../types/auth.types';

const SAFE_REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HttpRequest');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<AuthenticatedRequest>();
    const response = http.getResponse<Response>();

    const incoming = request.header('x-request-id')?.trim();
    const requestId =
      incoming && SAFE_REQUEST_ID_PATTERN.test(incoming)
        ? incoming
        : `req_${randomUUID()}`;

    request.requestId = requestId;
    response.setHeader('X-Request-Id', requestId);

    const startedAt = Date.now();
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined;

    return next.handle().pipe(
      tap({
        next: () => {
          if (isTestEnv) return;
          this.logStructured(request, response.statusCode, startedAt);
        },
        error: (err: { getStatus?: () => number; status?: number }) => {
          if (isTestEnv) return;
          const statusCode =
            typeof err?.getStatus === 'function'
              ? err.getStatus()
              : typeof err?.status === 'number'
                ? err.status
                : 500;
          this.logStructured(request, statusCode, startedAt);
        },
      }),
    );
  }

  private logStructured(
    request: AuthenticatedRequest,
    statusCode: number,
    startedAt: number,
  ): void {
    // Log estructurado sin cuerpos, encabezados de autorización, cookies ni secretos
    const entry = {
      requestId: request.requestId,
      method: request.method,
      path: request.originalUrl?.split('?')[0] ?? request.url,
      statusCode,
      durationMs: Date.now() - startedAt,
      actorUserId: request.user?.id ?? null,
      actorRole: request.user?.role ?? null,
      establishmentId: request.establishmentId ?? null,
    };
    this.logger.log(JSON.stringify(entry));
  }
}
