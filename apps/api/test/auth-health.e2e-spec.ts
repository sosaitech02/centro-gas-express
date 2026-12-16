import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PERMISSIONS } from '../src/common/constants/permissions';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

describe('CGE API Fundación — Health, Auth JWT, RBAC y Seguridad (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;

  beforeAll(async () => {
    // Permite ejecutar toda la suite E2E desde localhost sin falsos positivos de rate limit
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '50';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) {
      delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    } else {
      process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    }
    await app.close();
  });

  it('GET /api/v1/health responde 200 con database="up" y cabecera X-Request-Id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
    expect(typeof res.body.timestamp).toBe('string');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('POST /api/v1/auth/login rechaza credenciales inválidas con 401, formato unificado y audita LOGIN_FAILED', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin.sutiaba', password: 'WrongPassword123' })
      .expect(401);

    expect(res.body.statusCode).toBe(401);
    expect(res.body.errorCode).toBe('INVALID_CREDENTIALS');
    expect(typeof res.body.requestId).toBe('string');
    expect(typeof res.body.timestamp).toBe('string');

    const auditEntry = await prisma.auditLog.findFirst({
      where: {
        module: 'iam',
        action: 'LOGIN_FAILED',
        requestId: res.body.requestId as string,
      },
    });
    expect(auditEntry).not.toBeNull();
  });

  it('POST /api/v1/auth/login rechaza campos extra no declarados (forbidNonWhitelisted -> 400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        username: 'admin.sutiaba',
        password: 'CgeAdmin2026!',
        injectedRole: 'GENERAL_ADMIN',
      })
      .expect(400);

    expect(res.body.statusCode).toBe(400);
    expect(res.body.errorCode).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/auth/me rechaza con 401 cuando no hay token Bearer', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
  });

  it('Permite login válido con los 3 roles, devuelve permisos exactos y atributos estrictos Set-Cookie', async () => {
    // 1. GENERAL_ADMIN
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin.sutiaba', password: 'CgeAdmin2026!' })
      .expect(200);

    expect(adminLogin.body.data.accessToken).toBeDefined();
    expect(adminLogin.body.data.user.role).toBe('GENERAL_ADMIN');
    expect(adminLogin.body.data.establishments[0].code).toBe('CGE-SUTIABA');

    // Verificar atributos estrictos de la cookie HttpOnly de refresh
    const setCookies = adminLogin.headers['set-cookie'] as unknown as string[] | undefined;
    expect(Array.isArray(setCookies)).toBe(true);
    const refreshCookie = setCookies?.find((c) => c.startsWith('cge_refresh_token='));
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toContain('HttpOnly');
    expect(refreshCookie).toContain('Path=/api/v1/auth');
    expect(refreshCookie).toMatch(/SameSite=Lax/i);

    const adminMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`)
      .expect(200);

    expect(adminMe.body.data.permissions).toContain(PERMISSIONS.REPORTS_CUSTOMERS_EXPORT);
    expect(adminMe.body.data.permissions).toContain(PERMISSIONS.COMMISSIONS_SETTLE);

    // 2. ACCOUNTING
    const accLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'contabilidad.sutiaba', password: 'CgeContab2026!' })
      .expect(200);

    const accMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accLogin.body.data.accessToken}`)
      .expect(200);

    expect(accMe.body.data.user.role).toBe('ACCOUNTING');
    expect(accMe.body.data.permissions).toContain(PERMISSIONS.PURCHASING_ORDERS_CONFIRM);
    expect(accMe.body.data.permissions).toContain(PERMISSIONS.COMMISSIONS_PREPARE_SETTLEMENT);
    expect(accMe.body.data.permissions).not.toContain(PERMISSIONS.REPORTS_CUSTOMERS_EXPORT);
    expect(accMe.body.data.permissions).not.toContain(PERMISSIONS.REPORTS_LOCATIONS_EXPORT);
    expect(accMe.body.data.permissions).not.toContain(PERMISSIONS.COMMISSIONS_SETTLE);

    // 3. DRIVER
    const drvLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'motorizado.sutiaba', password: 'CgeMoto2026!' })
      .expect(200);

    const drvMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${drvLogin.body.data.accessToken}`)
      .expect(200);

    expect(drvMe.body.data.user.role).toBe('DRIVER');
    expect(drvMe.body.data.driverProfile.driverCode).toBe('MOT-001');
    expect(drvMe.body.data.permissions).toContain(PERMISSIONS.DELIVERIES_TRANSITION);
    expect(drvMe.body.data.permissions).not.toContain(PERMISSIONS.CASH_SESSIONS_OPEN);

    // 4. Aislamiento por X-Establishment-Id no autorizado -> 403
    const crossEst = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accLogin.body.data.accessToken}`)
      .set('X-Establishment-Id', '00000000-0000-4000-8000-999999999999')
      .expect(403);

    expect(crossEst.body.errorCode).toBe('ESTABLISHMENT_ACCESS_DENIED');
  });

  it('Revocación instantánea: desactivar un usuario (isActive=false) invalida su Access Token vigente de inmediato', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'motorizado.sutiaba', password: 'CgeMoto2026!' })
      .expect(200);

    const accessToken = loginRes.body.data.accessToken as string;
    const userId = loginRes.body.data.user.id as string;

    // El Access Token recién emitido funciona normalmente
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    try {
      // Simular desactivación por el Administrador General
      await prisma.user.update({
        where: { id: userId },
        data: { isActive: false },
      });

      // El mismo Access Token (aún no expirado) debe fallar en 0 segundos
      const blockedRes = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);

      expect(blockedRes.body.errorCode).toBe('SESSION_REVOKED');
    } finally {
      // Restaurar estado activo del seed
      await prisma.user.update({
        where: { id: userId },
        data: { isActive: true },
      });
    }
  });

  it('Rota refresh_token, detecta reutilización de token revocado, revoca todas las sesiones y registra alerta en audit_logs', async () => {
    // Sesión A
    const loginA = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'contabilidad.sutiaba', password: 'CgeContab2026!' })
      .expect(200);
    const userId = loginA.body.data.user.id as string;
    const cookieA1 = loginA.headers['set-cookie'] as unknown as string[];
    expect(cookieA1).toBeDefined();

    // Sesión B paralela (deberá quedar revocada automáticamente al detectarse reuse en A)
    const loginB = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'contabilidad.sutiaba', password: 'CgeContab2026!' })
      .expect(200);
    const cookieB1 = loginB.headers['set-cookie'] as unknown as string[];
    expect(cookieB1).toBeDefined();

    // Rotación legítima de A1 -> A2 (marca A1 como ROTATED)
    const refreshA = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA1)
      .send({})
      .expect(200);
    const cookieA2 = refreshA.headers['set-cookie'] as unknown as string[];
    expect(cookieA2).toBeDefined();

    // Ataque de reutilización: reenviar cookie A1 ya rotada
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA1)
      .send({})
      .expect(401);

    expect(reuseRes.body.errorCode).toBe('REFRESH_TOKEN_REVOKED');

    // Confirmar que TODAS las sesiones activas del usuario (A2 y B1) fueron revocadas
    const activeRemaining = await prisma.refreshToken.count({
      where: { userId, revokedAt: null },
    });
    expect(activeRemaining).toBe(0);

    // Tanto A2 como B1 deben fallar al intentar refrescar
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieA2)
      .send({})
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieB1)
      .send({})
      .expect(401);

    // Confirmar evento de alerta en audit_logs
    const reuseAudit = await prisma.auditLog.findFirst({
      where: {
        module: 'iam',
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        actorUserId: userId,
        requestId: reuseRes.body.requestId as string,
      },
    });
    expect(reuseAudit).not.toBeNull();
  });

  it('Logout revoca el refresh token actual, invalida el Access Token al instante (0s) y limpia la cookie HttpOnly', async () => {
    const agent = request.agent(app.getHttpServer());

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ username: 'contabilidad.sutiaba', password: 'CgeContab2026!' })
      .expect(200);

    const accessToken = loginRes.body.data.accessToken as string;
    const initialCookie = loginRes.headers['set-cookie'] as unknown as string[];

    const logoutRes = await agent
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({})
      .expect(200);

    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[];
    expect(clearedCookies?.some((c) => c.startsWith('cge_refresh_token=;'))).toBe(true);

    // El mismo Access Token (aún dentro de 15m) queda revocado en 0 segundos gracias a sid -> refresh_tokens
    const postLogoutMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
    expect(postLogoutMe.body.errorCode).toBe('SESSION_REVOKED');

    // Reutilizar la cookie cerrada debe fallar con 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', initialCookie)
      .send({})
      .expect(401);
  });

  it('Refresh simultáneos con la misma cookie se serializan en PostgreSQL (solo 1 rota y el duplicado dispara reuse detection)', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'motorizado.sutiaba', password: 'CgeMoto2026!' })
      .expect(200);

    const userId = loginRes.body.data.user.id as string;
    const sharedCookie = loginRes.headers['set-cookie'] as unknown as string[];

    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', sharedCookie)
        .send({}),
      request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', sharedCookie)
        .send({}),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    // Al dispararse reuse detection por la segunda solicitud concurrente, todas las sesiones quedan revocadas
    const activeLeft = await prisma.refreshToken.count({
      where: { userId, revokedAt: null },
    });
    expect(activeLeft).toBe(0);
  });
});

describe('CGE API Fundación — Rate Limiting en /auth/login (E2E)', () => {
  let throttledApp: INestApplication;
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;
  const originalThrottleTtl = process.env.AUTH_LOGIN_THROTTLE_TTL_MS;

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '3';
    process.env.AUTH_LOGIN_THROTTLE_TTL_MS = '60000';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    throttledApp = moduleRef.createNestApplication();
    configureApp(throttledApp);
    await throttledApp.init();
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) {
      delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    } else {
      process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;
    }
    if (originalThrottleTtl === undefined) {
      delete process.env.AUTH_LOGIN_THROTTLE_TTL_MS;
    } else {
      process.env.AUTH_LOGIN_THROTTLE_TTL_MS = originalThrottleTtl;
    }
    await throttledApp.close();
  });

  it('Bloquea intentos excesivos de fuerza bruta en POST /api/v1/auth/login con HTTP 429', async () => {
    for (let i = 0; i < 3; i += 1) {
      await request(throttledApp.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ username: 'admin.sutiaba', password: 'WrongPassword123' })
        .expect(401);
    }

    const blocked = await request(throttledApp.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin.sutiaba', password: 'WrongPassword123' })
      .expect(429);

    expect(blocked.body.statusCode).toBe(429);
    expect(blocked.body.errorCode).toBe('TOO_MANY_REQUESTS');
  });
});
