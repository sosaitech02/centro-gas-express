import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PERMISSIONS } from '../src/common/constants/permissions';

describe('CGE API Fundación — Health, Auth JWT, RBAC y Revocación (E2E)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health responde 200 con database="up" y cabecera X-Request-Id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
    expect(typeof res.body.timestamp).toBe('string');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('POST /api/v1/auth/login rechaza credenciales inválidas con 401 y formato unificado', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin.sutiaba', password: 'WrongPassword123' })
      .expect(401);

    expect(res.body.statusCode).toBe(401);
    expect(res.body.errorCode).toBe('INVALID_CREDENTIALS');
    expect(typeof res.body.requestId).toBe('string');
    expect(typeof res.body.timestamp).toBe('string');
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

  it('Permite login válido con los 3 roles del seed y devuelve permisos exactos en /auth/me', async () => {
    // 1. GENERAL_ADMIN
    const adminLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username: 'admin.sutiaba', password: 'CgeAdmin2026!' })
      .expect(200);

    expect(adminLogin.body.data.accessToken).toBeDefined();
    expect(adminLogin.body.data.user.role).toBe('GENERAL_ADMIN');
    expect(adminLogin.body.data.establishments[0].code).toBe('CGE-SUTIABA');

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

  it('Rota refresh_token correctamente y lo revoca inmediatamente tras logout', async () => {
    const agent = request.agent(app.getHttpServer());

    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ username: 'contabilidad.sutiaba', password: 'CgeContab2026!' })
      .expect(200);

    const setCookieHeader = loginRes.headers['set-cookie'];
    expect(setCookieHeader).toBeDefined();

    // Refresh rotation succeeds
    const refreshRes = await agent.post('/api/v1/auth/refresh').send({}).expect(200);
    const rotatedAccessToken = refreshRes.body.data.accessToken as string;
    expect(rotatedAccessToken).toBeDefined();

    const rotatedCookie = refreshRes.headers['set-cookie'];
    expect(rotatedCookie).toBeDefined();

    // Logout revokes current refresh token
    await agent
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${rotatedAccessToken}`)
      .send({})
      .expect(200);

    // Attempting to reuse the revoked refresh cookie must fail with 401
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookie)
      .send({})
      .expect(401);

    expect(reuseRes.body.errorCode).toBe('REFRESH_TOKEN_REVOKED');
  });
});
