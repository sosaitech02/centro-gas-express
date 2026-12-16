import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

export function configureApp(app: INestApplication): void {
  const expressApp = app as NestExpressApplication;

  app.use(helmet());
  app.use(cookieParser());
  // Límites de payload para mitigar abusos de memoria en solicitudes JSON/formularios.
  // Se usa la API nativa de NestJS: registra los parsers como `jsonParser`/`urlencodedParser`
  // antes de `app.init()`, por lo que `registerParserMiddleware` omite los parsers por defecto
  // y el límite de 256kb queda efectivo (no requiere `bodyParser: false` en NestFactory).
  expressApp.useBodyParser('json', { limit: '256kb' });
  expressApp.useBodyParser('urlencoded', { extended: true, limit: '256kb' });

  const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
  app.enableCors({
    origin: webOrigin.split(',').map((s) => s.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Establishment-Id',
      'Idempotency-Key',
      'X-Request-Id',
    ],
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );
}
