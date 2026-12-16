import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { LocationStatus, PhoneType, Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

function isolatedDatabaseName(): string {
  const raw = process.env.DATABASE_URL ?? '';
  try {
    return new URL(raw.replace(/^postgresql:/, 'http:')).pathname.replace(/^\//, '');
  } catch {
    return '';
  }
}

const TEST_DB = isolatedDatabaseName();
if (!/(_test|_e2e)$/.test(TEST_DB)) {
  throw new Error(
    `customers-locations.e2e-spec requiere una base aislada (_test|_e2e); DATABASE_URL apunta a '${TEST_DB || 'desconocida'}'.`,
  );
}

describe('Ola 2A — Clientes, Teléfonos, Barrios y Ubicaciones PROP-OQ-006 (PostgreSQL real)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sutiabaId = '';
  let organizationId = '';
  let adminUserId = '';
  let adminToken = '';
  let accountingToken = '';
  let driverToken = '';
  const originalThrottleLimit = process.env.AUTH_LOGIN_THROTTLE_LIMIT;
  const RUN = Date.now().toString(36).toUpperCase();
  const PHONE_SUFFIX = String(Date.now()).slice(-4);
  const SHARED_PHONE_DIGITS = `8810${PHONE_SUFFIX}`;
  const ALT_PHONE_DIGITS = `8820${PHONE_SUFFIX}`;
  const SECOND_PHONE_DIGITS = `8830${PHONE_SUFFIX}`;

  let tempEstablishmentId = '';
  let foreignNeighborhoodId = '';
  let foreignLocationId = '';
  let foreignCustomerId = '';

  let sutiabaNeighborhoodId = '';
  let createdNeighborhoodId = '';
  let locBaseId = '';
  let locDuplicateId = '';
  let locTargetId = '';
  let locInactiveId = '';
  let customerAId = '';
  let customerBId = '';

  const createdNeighborhoodIds: string[] = [];
  const createdLocationIds: string[] = [];
  const createdCustomerIds: string[] = [];
  const createdIdempotencyKeys: string[] = [];

  async function loginForToken(username: string, password: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ username, password })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  function asAdmin(method: 'get' | 'post' | 'patch', url: string) {
    return request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${adminToken}`);
  }

  function asAccounting(method: 'get' | 'post' | 'patch', url: string) {
    return request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${accountingToken}`);
  }

  function asDriver(method: 'get' | 'post' | 'patch', url: string) {
    return request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${driverToken}`);
  }

  beforeAll(async () => {
    process.env.AUTH_LOGIN_THROTTLE_LIMIT = '400';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const sutiaba = await prisma.establishment.findUniqueOrThrow({
      where: { code: 'CGE-SUTIABA' },
      select: { id: true, organizationId: true },
    });
    sutiabaId = sutiaba.id;
    organizationId = sutiaba.organizationId;

    const adminUser = await prisma.user.findUniqueOrThrow({
      where: { username: 'admin.sutiaba' },
      select: { id: true },
    });
    adminUserId = adminUser.id;

    const sutiabaNb = await prisma.neighborhood.findFirstOrThrow({
      where: { establishmentId: sutiabaId, normalizedName: 'sutiaba' },
      select: { id: true },
    });
    sutiabaNeighborhoodId = sutiabaNb.id;

    adminToken = await loginForToken('admin.sutiaba', 'CgeAdmin2026!');
    accountingToken = await loginForToken('contabilidad.sutiaba', 'CgeContab2026!');
    driverToken = await loginForToken('motorizado.sutiaba', 'CgeMoto2026!');

    // Sede temporal ajena para probar aislamiento multi-establecimiento (DEC-006)
    const foreignEst = await prisma.establishment.create({
      data: {
        organizationId,
        code: `TMP2A${RUN}`,
        name: `Sede Ajena Ola 2A ${RUN}`,
        slug: `tmp2a-${RUN.toLowerCase()}`,
      },
      select: { id: true },
    });
    tempEstablishmentId = foreignEst.id;

    const fNb = await prisma.neighborhood.create({
      data: {
        establishmentId: tempEstablishmentId,
        name: `Barrio Ajeno ${RUN}`,
        normalizedName: `barrio ajeno ${RUN.toLowerCase()}`,
        municipality: 'León',
        aliases: ['Alias Ajeno'],
      },
      select: { id: true },
    });
    foreignNeighborhoodId = fNb.id;

    const fLoc = await prisma.location.create({
      data: {
        establishmentId: tempEstablishmentId,
        locationCode: `LOC-F-${RUN}`,
        neighborhoodId: foreignNeighborhoodId,
        primaryAddress: `De la Iglesia San Juan ${RUN} 2 cuadras al oeste`,
        additionalReferences: 'Portón azul ajeno',
        normalizedPrimaryAddress: `de la iglesia san juan ${RUN.toLowerCase()} 2 cuadra oeste`,
        normalizedReferences: 'porton azul ajeno',
        searchTextCanonical: `barrio ajeno ${RUN.toLowerCase()} de la iglesia san juan ${RUN.toLowerCase()} 2 cuadra oeste porton azul ajeno`,
        status: LocationStatus.ACTIVE,
      },
      select: { id: true },
    });
    foreignLocationId = fLoc.id;

    const fCust = await prisma.customer.create({
      data: {
        establishmentId: tempEstablishmentId,
        customerCode: `CLI-F-${RUN}`,
        fullName: `Cliente Ajeno ${RUN}`,
        createdByUserId: adminUserId,
      },
      select: { id: true },
    });
    foreignCustomerId = fCust.id;
  });

  afterAll(async () => {
    if (originalThrottleLimit === undefined) delete process.env.AUTH_LOGIN_THROTTLE_LIMIT;
    else process.env.AUTH_LOGIN_THROTTLE_LIMIT = originalThrottleLimit;

    if (prisma) {
      // Restaurar umbrales originales del seed por si el test de umbrales falló en medio
      await prisma.establishmentSetting.updateMany({
        where: { establishmentId: sutiabaId },
        data: {
          locationProbableThreshold: new Prisma.Decimal('0.8500'),
          locationSuggestedThreshold: new Prisma.Decimal('0.6000'),
        },
      });

      if (createdIdempotencyKeys.length > 0) {
        await prisma.idempotencyKey.deleteMany({
          where: { idempotencyKey: { in: createdIdempotencyKeys } },
        });
      }

      const entityIds = [
        ...createdCustomerIds,
        ...createdLocationIds,
        ...createdNeighborhoodIds,
      ].filter(Boolean);
      if (entityIds.length > 0) {
        await prisma.auditLog.deleteMany({
          where: { entityId: { in: entityIds } },
        });
      }

      const allCustomerIds = [...createdCustomerIds, foreignCustomerId].filter(Boolean);
      if (allCustomerIds.length > 0) {
        await prisma.customerLocation.deleteMany({
          where: { customerId: { in: allCustomerIds } },
        });
        await prisma.customerPhone.deleteMany({
          where: { customerId: { in: allCustomerIds } },
        });
        await prisma.customer.deleteMany({
          where: { id: { in: allCustomerIds } },
        });
      }

      const allLocationIds = [...createdLocationIds, foreignLocationId].filter(Boolean);
      if (allLocationIds.length > 0) {
        // Romper self-FK antes de borrar ubicaciones de prueba
        await prisma.location.updateMany({
          where: { id: { in: allLocationIds } },
          data: { mergedIntoLocationId: null },
        });
        await prisma.location.deleteMany({
          where: { id: { in: allLocationIds } },
        });
      }

      const allNeighborhoodIds = [...createdNeighborhoodIds, foreignNeighborhoodId].filter(Boolean);
      if (allNeighborhoodIds.length > 0) {
        await prisma.neighborhood.deleteMany({
          where: { id: { in: allNeighborhoodIds } },
        });
      }

      if (tempEstablishmentId) {
        await prisma.establishment.deleteMany({
          where: { id: tempEstablishmentId },
        });
      }
    }

    await app.close();
  });

  it('1. RBAC barrios: lectura ADMIN/ACCOUNTING, bloqueo DRIVER, escritura exclusiva ADMIN e idempotencia', async () => {
    const adminList = await asAdmin('get', '/api/v1/neighborhoods?search=Subtiava').expect(200);
    expect(adminList.body.data.some((n: { normalizedName: string }) => n.normalizedName === 'sutiaba')).toBe(true);

    await asAccounting('get', '/api/v1/neighborhoods').expect(200);
    await asDriver('get', '/api/v1/neighborhoods').expect(403);

    // ACCOUNTING no puede crear ni editar barrios
    await asAccounting('post', '/api/v1/neighborhoods')
      .send({ name: `No Autorizado ${RUN}` })
      .expect(403);
    await asAccounting('patch', `/api/v1/neighborhoods/${sutiabaNeighborhoodId}`)
      .send({ aliases: ['Intento'] })
      .expect(403);

    // ADMIN crea barrio con idempotencia DEC-013
    const idemKey = `nb-create-${RUN}`;
    createdIdempotencyKeys.push(idemKey);

    const created = await asAdmin('post', '/api/v1/neighborhoods')
      .set('Idempotency-Key', idemKey)
      .send({
        name: `Reparto Zaragoza ${RUN}`,
        municipality: 'León',
        aliases: ['Zaragoza Norte', 'Zgz'],
      })
      .expect(201);
    createdNeighborhoodId = created.body.data.id;
    createdNeighborhoodIds.push(createdNeighborhoodId);
    expect(created.body.data.normalizedName).toBe(`reparto zaragoza ${RUN.toLowerCase()}`);

    // Replay idempotente
    const replay = await asAdmin('post', '/api/v1/neighborhoods')
      .set('Idempotency-Key', idemKey)
      .send({
        name: `Reparto Zaragoza ${RUN}`,
        municipality: 'León',
        aliases: ['Zaragoza Norte', 'Zgz'],
      })
      .expect(200);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(createdNeighborhoodId);

    // Duplicado semántico sin acento -> 409
    await asAdmin('post', '/api/v1/neighborhoods')
      .send({ name: `reparto záraGóza ${RUN}` })
      .expect(409);

    // Actualización y aislamiento ante barrio ajeno (404)
    const updated = await asAdmin('patch', `/api/v1/neighborhoods/${createdNeighborhoodId}`)
      .send({ aliases: ['Zaragoza', 'Barrio Zaragoza'] })
      .expect(200);
    expect(updated.body.data.aliases).toEqual(['Zaragoza', 'Barrio Zaragoza']);

    await asAdmin('patch', `/api/v1/neighborhoods/${foreignNeighborhoodId}`)
      .send({ municipality: 'Chinandega' })
      .expect(404);
  });

  it('2. Ubicaciones: alta separada (dirección + referencias), idempotencia, detección POSIBLE_DUPLICADO y confirmación manual', async () => {
    await asDriver('get', '/api/v1/locations').expect(403);
    await asDriver('post', '/api/v1/locations')
      .send({ primaryAddress: 'De la iglesia 1 cuadra al sur' })
      .expect(403);

    // Coordenada incompleta -> 400
    await asAccounting('post', '/api/v1/locations')
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `Frente a la escuela ${RUN}`,
        latitude: '12.437900',
      })
      .expect(400);

    // Alta ubicación base por ACCOUNTING con Idempotency-Key
    const idemLoc = `loc-base-${RUN}`;
    createdIdempotencyKeys.push(idemLoc);

    const basePayload = {
      neighborhoodId: sutiabaNeighborhoodId,
      primaryAddress: `De la Iglesia San Juan ${RUN} 2 cuadras al oeste`,
      additionalReferences: 'Portón azul, frente a pulpería La Bendición',
      latitude: '12.435100',
      longitude: '-86.889200',
      contactName: 'Doña Rosa',
      contactPhone: '+505 8899-1122',
      contactRole: 'Encargada',
    };

    const created = await asAccounting('post', '/api/v1/locations')
      .set('Idempotency-Key', idemLoc)
      .send(basePayload)
      .expect(201);
    locBaseId = created.body.data.id;
    createdLocationIds.push(locBaseId);

    // Texto original conservado intacto y separado; campos normalizados generados
    expect(created.body.data.primaryAddress).toBe(basePayload.primaryAddress);
    expect(created.body.data.additionalReferences).toBe(basePayload.additionalReferences);
    expect(created.body.data.normalizedPrimaryAddress).toContain('2 cuadra oeste');
    expect(created.body.data.normalizedReferences).toBe('porton azul frente a pulperia la bendicion');
    expect(created.body.data.contactPhone).toBe('88991122');

    // Replay idempotente
    const replay = await asAccounting('post', '/api/v1/locations')
      .set('Idempotency-Key', idemLoc)
      .send(basePayload)
      .expect(200);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.body.data.id).toBe(locBaseId);

    // Misma clave con payload distinto -> 409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD
    const conflict = await asAccounting('post', '/api/v1/locations')
      .set('Idempotency-Key', idemLoc)
      .send({ ...basePayload, additionalReferences: 'Portón rojo' })
      .expect(409);
    expect(conflict.body.errorCode).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD');

    // Intento de crear duplicado con equivalente cardinal ("2 cdra abajo") sin confirmación -> 409 POSSIBLE_DUPLICATE
    const dupRes = await asAccounting('post', '/api/v1/locations')
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `De la Iglesia San Juan ${RUN} 2 cdra abajo`,
        additionalReferences: 'Portón azul',
      })
      .expect(409);
    expect(dupRes.body.errorCode).toBe('POSSIBLE_DUPLICATE');
    expect(dupRes.body.details[0].matchLevel).toBe('POSIBLE_DUPLICADO');
    expect(dupRes.body.details[0].candidates[0].locationId).toBe(locBaseId);

    // Confirmación explícita permite crear sin auto-fusionar y registra LOCATION_MATCH_DECISION
    const confirmedDup = await asAccounting('post', '/api/v1/locations')
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `De la Iglesia San Juan ${RUN} 2 cdra abajo`,
        additionalReferences: 'Casa contigua portón café',
        confirmCreateDespiteDuplicate: true,
      })
      .expect(201);
    locDuplicateId = confirmedDup.body.data.id;
    createdLocationIds.push(locDuplicateId);

    const decisionLog = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityId: locDuplicateId,
        action: 'LOCATION_MATCH_DECISION',
      },
    });
    expect(decisionLog).not.toBeNull();
  });

  it('3. Match-search PROP-OQ-006: diccionario cardinal, pg_trgm, umbrales dinámicos y aislamiento por sede', async () => {
    // Búsqueda usando "abajo" encuentra ubicación guardada con "oeste", sin devolver la sede ajena
    const match = await asAccounting('post', '/api/v1/locations/match-search')
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `De la iglesia San Juan ${RUN} 2 cdra abajo`,
        additionalReferences: 'porton azul',
      })
      .expect(200);

    expect(match.body.data.thresholdsApplied).toEqual({
      probable: '0.8500',
      suggested: '0.6000',
    });
    expect(match.body.data.overallMatchLevel).toBe('EXACTA');
    const returnedIds = match.body.data.candidates.map((c: { locationId: string }) => c.locationId);
    expect(returnedIds).toContain(locBaseId);
    expect(returnedIds).not.toContain(foreignLocationId);

    // Verificar que match-search respeta cambios dinámicos en establishment_settings
    await asAdmin('patch', '/api/v1/settings/general')
      .send({
        locationProbableThreshold: '0.9200',
        locationSuggestedThreshold: '0.7000',
      })
      .expect(200);

    const matchCustom = await asAccounting('post', '/api/v1/locations/match-search')
      .send({
        neighborhoodId: sutiabaNeighborhoodId,
        primaryAddress: `De la iglesia San Juan ${RUN} 2 cuadras oeste`,
      })
      .expect(200);
    expect(matchCustom.body.data.thresholdsApplied).toEqual({
      probable: '0.9200',
      suggested: '0.7000',
    });

    // Restaurar umbrales estándar del establecimiento
    await asAdmin('patch', '/api/v1/settings/general')
      .send({
        locationProbableThreshold: '0.8500',
        locationSuggestedThreshold: '0.6000',
      })
      .expect(200);

    // Búsqueda vacía -> 400
    await asAccounting('post', '/api/v1/locations/match-search').send({}).expect(400);
  });

  it('4. Clientes: múltiples teléfonos, teléfono compartido con advertencia, relación N:M, edición y RBAC', async () => {
    await asDriver('get', '/api/v1/customers').expect(403);
    await asDriver('post', '/api/v1/customers')
      .send({ fullName: 'Bloqueado' })
      .expect(403);

    // Teléfono inválido -> 400
    await asAccounting('post', '/api/v1/customers')
      .send({
        fullName: `Cliente Tel Inválido ${RUN}`,
        phones: [{ rawPhone: '12345' }],
      })
      .expect(400);

    // Crear ubicación destino adicional distinta para probar relación N:M y posterior fusión
    const targetRes = await asAdmin('post', '/api/v1/locations')
      .send({
        neighborhoodId: createdNeighborhoodId,
        primaryAddress: `Del Parque Central Zaragoza ${RUN} 3 cuadras arriba`,
        additionalReferences: 'Casa esquinera verde con verjas',
      })
      .expect(201);
    locTargetId = targetRes.body.data.id;
    createdLocationIds.push(locTargetId);

    // Crear Cliente A por ACCOUNTING con 2 teléfonos y asociación a locBaseId (principal)
    const idemCust = `cust-a-${RUN}`;
    createdIdempotencyKeys.push(idemCust);

    const custARes = await asAccounting('post', '/api/v1/customers')
      .set('Idempotency-Key', idemCust)
      .send({
        fullName: `Ana María Reyes ${RUN}`,
        notes: 'Prefiere entrega antes de las 5 pm',
        phones: [
          { rawPhone: `+505 ${SHARED_PHONE_DIGITS.slice(0, 4)}-${SHARED_PHONE_DIGITS.slice(4)}`, phoneType: PhoneType.MOBILE, isPrimary: true },
          { rawPhone: `${ALT_PHONE_DIGITS.slice(0, 4)} ${ALT_PHONE_DIGITS.slice(4)}`, phoneType: PhoneType.LANDLINE, isPrimary: false },
        ],
        locations: [
          {
            locationId: locBaseId,
            roleInLocation: 'TITULAR',
            operationalAlias: 'Casa Principal',
            isPrimary: true,
          },
        ],
      })
      .expect(201);
    customerAId = custARes.body.data.id;
    createdCustomerIds.push(customerAId);
    expect(custARes.body.data.sharedPhoneWarning).toBe(false);
    expect(custARes.body.data.phones.map((p: { normalizedPhone: string }) => p.normalizedPhone)).toEqual([
      SHARED_PHONE_DIGITS,
      ALT_PHONE_DIGITS,
    ]);
    expect(custARes.body.data.locations).toHaveLength(1);

    // Replay idempotente de alta de cliente
    const custAReplay = await asAccounting('post', '/api/v1/customers')
      .set('Idempotency-Key', idemCust)
      .send({
        fullName: `Ana María Reyes ${RUN}`,
        notes: 'Prefiere entrega antes de las 5 pm',
        phones: [
          { rawPhone: `+505 ${SHARED_PHONE_DIGITS.slice(0, 4)}-${SHARED_PHONE_DIGITS.slice(4)}`, phoneType: PhoneType.MOBILE, isPrimary: true },
          { rawPhone: `${ALT_PHONE_DIGITS.slice(0, 4)} ${ALT_PHONE_DIGITS.slice(4)}`, phoneType: PhoneType.LANDLINE, isPrimary: false },
        ],
        locations: [
          {
            locationId: locBaseId,
            roleInLocation: 'TITULAR',
            operationalAlias: 'Casa Principal',
            isPrimary: true,
          },
        ],
      })
      .expect(200);
    expect(custAReplay.headers['idempotency-replayed']).toBe('true');
    expect(custAReplay.body.data.id).toBe(customerAId);

    // Crear Cliente B compartiendo el mismo teléfono (advertencia SIN bloquear) y vinculado a locDuplicateId (principal) y locTargetId (secundaria)
    const custBRes = await asAccounting('post', '/api/v1/customers')
      .send({
        fullName: `Pedro Reyes Familiar ${RUN}`,
        phones: [
          { rawPhone: SHARED_PHONE_DIGITS, phoneType: PhoneType.MOBILE, isPrimary: true },
          { rawPhone: SECOND_PHONE_DIGITS, phoneType: PhoneType.MOBILE, isPrimary: false },
        ],
        locations: [
          {
            locationId: locDuplicateId,
            roleInLocation: 'FAMILIAR',
            operationalAlias: 'Casa Mamá',
            isPrimary: true,
          },
          {
            locationId: locTargetId,
            roleInLocation: 'ENCARGADO',
            operationalAlias: 'Taller',
            isPrimary: false,
          },
        ],
      })
      .expect(201);
    customerBId = custBRes.body.data.id;
    createdCustomerIds.push(customerBId);
    expect(custBRes.body.data.sharedPhoneWarning).toBe(true);
    expect(custBRes.body.data.sharedPhoneMatches[0].normalizedPhone).toBe(SHARED_PHONE_DIGITS);
    expect(custBRes.body.data.sharedPhoneMatches[0].otherCustomers[0].customerId).toBe(customerAId);

    // Match-search por teléfono compartido detecta ambos clientes y sus ubicaciones
    const phoneMatch = await asAccounting('post', '/api/v1/locations/match-search')
      .send({ phone: `+505 ${SHARED_PHONE_DIGITS.slice(0, 4)}-${SHARED_PHONE_DIGITS.slice(4)}` })
      .expect(200);
    expect(phoneMatch.body.data.sharedPhoneWarning).toBe(true);
    expect(phoneMatch.body.data.matchedCustomers).toHaveLength(2);
    const phoneLocs = phoneMatch.body.data.candidates.map((c: { locationId: string }) => c.locationId);
    expect(phoneLocs).toEqual(expect.arrayContaining([locBaseId, locDuplicateId, locTargetId]));

    // Búsqueda en GET /customers por teléfono formateado
    const listByPhone = await asAccounting(
      'get',
      `/api/v1/customers?search=${encodeURIComponent(`+505 ${SHARED_PHONE_DIGITS.slice(0, 4)}-${SHARED_PHONE_DIGITS.slice(4)}`)}`,
    ).expect(200);
    expect(listByPhone.body.meta.total).toBe(2);

    // Aislamiento: GET /customers/:foreignId -> 404
    await asAdmin('get', `/api/v1/customers/${foreignCustomerId}`).expect(404);

    // Edición por ACCOUNTING: actualizar Cliente A (agregar locDuplicateId sin borrar físicamente teléfonos previos)
    const updatedA = await asAccounting('patch', `/api/v1/customers/${customerAId}`)
      .send({
        notes: 'Actualizado por Contabilidad',
        locations: [
          {
            locationId: locDuplicateId,
            roleInLocation: 'TITULAR',
            operationalAlias: 'Casa Principal Editada',
            isPrimary: true,
          },
        ],
      })
      .expect(200);
    expect(updatedA.body.data.locations).toHaveLength(1);
    expect(updatedA.body.data.locations[0].locationId).toBe(locDuplicateId);

    // Verificar en BD que el vínculo previo con locBaseId se desactivó lógicamente (sin DELETE físico)
    const softUnlinked = await prisma.customerLocation.findUnique({
      where: {
        establishmentId_customerId_locationId: {
          establishmentId: sutiabaId,
          customerId: customerAId,
          locationId: locBaseId,
        },
      },
    });
    expect(softUnlinked).not.toBeNull();
    expect(softUnlinked?.isActive).toBe(false);
    expect(softUnlinked?.isPrimary).toBe(false);

    // ACCOUNTING no puede desactivar clientes (403); GENERAL_ADMIN sí
    await asAccounting('patch', `/api/v1/customers/${customerAId}/deactivate`).expect(403);
  });

  it('5. Fusión controlada de ubicaciones: RBAC, validaciones, traslado/deduplicación N:M, idempotencia y auditoría', async () => {
    // Crear ubicación inactiva para probar rechazo TARGET_LOCATION_INACTIVE
    const inactRes = await asAdmin('post', '/api/v1/locations')
      .send({
        neighborhoodId: createdNeighborhoodId,
        primaryAddress: `Esquina del Estadio ${RUN} 1 cuadra al norte`,
      })
      .expect(201);
    locInactiveId = inactRes.body.data.id;
    createdLocationIds.push(locInactiveId);

    // ACCOUNTING no puede desactivar ubicaciones (403)
    await asAccounting('patch', `/api/v1/locations/${locInactiveId}`)
      .send({ status: 'INACTIVE' })
      .expect(403);
    // ADMIN sí puede desactivar lógicamente
    await asAdmin('patch', `/api/v1/locations/${locInactiveId}`)
      .send({ status: 'INACTIVE' })
      .expect(200);

    // ACCOUNTING y DRIVER no pueden fusionar (403)
    await asAccounting('post', '/api/v1/locations/merge')
      .send({
        sourceLocationId: locDuplicateId,
        targetLocationId: locTargetId,
        reason: 'Intento no autorizado',
      })
      .expect(403);
    await asDriver('post', '/api/v1/locations/merge')
      .send({
        sourceLocationId: locDuplicateId,
        targetLocationId: locTargetId,
        reason: 'Intento no autorizado',
      })
      .expect(403);

    // Origen === Destino -> 400 SAME_LOCATION_MERGE
    const sameRes = await asAdmin('post', '/api/v1/locations/merge')
      .send({
        sourceLocationId: locDuplicateId,
        targetLocationId: locDuplicateId,
        reason: 'Mismo origen y destino',
      })
      .expect(400);
    expect(sameRes.body.errorCode).toBe('SAME_LOCATION_MERGE');

    // Ubicación de otro establecimiento -> 404 LOCATION_NOT_FOUND
    await asAdmin('post', '/api/v1/locations/merge')
      .send({
        sourceLocationId: locDuplicateId,
        targetLocationId: foreignLocationId,
        reason: 'Destino ajeno',
      })
      .expect(404);

    // Destino inactivo -> 409 TARGET_LOCATION_INACTIVE
    const inactMerge = await asAdmin('post', '/api/v1/locations/merge')
      .send({
        sourceLocationId: locDuplicateId,
        targetLocationId: locInactiveId,
        reason: 'Destino inactivo',
      })
      .expect(409);
    expect(inactMerge.body.errorCode).toBe('TARGET_LOCATION_INACTIVE');

    // Fusión válida de locDuplicateId -> locTargetId por GENERAL_ADMIN con Idempotency-Key
    // Estado previo:
    // - customerA vinculado solo a locDuplicateId (isPrimary: true) -> debe trasladarse a locTargetId
    // - customerB vinculado a locDuplicateId (isPrimary: true) Y locTargetId (isPrimary: false) -> debe deduplicarse conservando isPrimary: true en locTargetId sin violar índice único
    const idemMerge = `loc-merge-${RUN}`;
    createdIdempotencyKeys.push(idemMerge);

    const mergePayload = {
      sourceLocationId: locDuplicateId,
      targetLocationId: locTargetId,
      reason: 'Consolidación de domicilio duplicado verificado con cliente',
    };

    const merged = await asAdmin('post', '/api/v1/locations/merge')
      .set('Idempotency-Key', idemMerge)
      .send(mergePayload)
      .expect(200);

    expect(merged.body.data.sourceLocation.status).toBe('MERGED');
    expect(merged.body.data.sourceLocation.mergedIntoLocationId).toBe(locTargetId);
    expect(merged.body.data.sourceLocation.mergedByUser.username).toBe('admin.sutiaba');
    expect(merged.body.data.transferredLinksCount).toBe(1);
    expect(merged.body.data.deduplicatedLinksCount).toBe(1);

    // Verificar vínculos finales de ambos clientes en targetLocation
    const targetDetail = await asAdmin('get', `/api/v1/locations/${locTargetId}`).expect(200);
    const linkedCustomerIds = targetDetail.body.data.associatedCustomers.map(
      (c: { customerId: string }) => c.customerId,
    );
    expect(linkedCustomerIds).toEqual(expect.arrayContaining([customerAId, customerBId]));
    expect(linkedCustomerIds).toHaveLength(2);

    // Verificar que customerB conservó isPrimary=true en locTargetId y su vínculo viejo en locDuplicateId quedó inactivo (sin borrado físico)
    const custBLinks = await prisma.customerLocation.findMany({
      where: { establishmentId: sutiabaId, customerId: customerBId },
    });
    const activeB = custBLinks.filter((l) => l.isActive);
    expect(activeB).toHaveLength(1);
    expect(activeB[0].locationId).toBe(locTargetId);
    expect(activeB[0].isPrimary).toBe(true);
    expect(custBLinks.some((l) => l.locationId === locDuplicateId && !l.isActive)).toBe(true);

    // Replay idempotente devuelve 200 + Idempotency-Replayed: true
    const mergeReplay = await asAdmin('post', '/api/v1/locations/merge')
      .set('Idempotency-Key', idemMerge)
      .send(mergePayload)
      .expect(200);
    expect(mergeReplay.headers['idempotency-replayed']).toBe('true');
    expect(mergeReplay.body.data.sourceLocation.status).toBe('MERGED');

    // Reintento con nueva clave sobre ubicación ya fusionada -> 409 LOCATION_ALREADY_MERGED
    const doubleMerge = await asAdmin('post', '/api/v1/locations/merge')
      .send(mergePayload)
      .expect(409);
    expect(doubleMerge.body.errorCode).toBe('LOCATION_ALREADY_MERGED');

    // Edición de ubicación ya fusionada -> 409 LOCATION_ALREADY_MERGED
    await asAdmin('patch', `/api/v1/locations/${locDuplicateId}`)
      .send({ additionalReferences: 'Intento post fusión' })
      .expect(409);

    // Verificar auditoría LOCATION_MERGED
    const mergeAudit = await prisma.auditLog.findFirst({
      where: {
        establishmentId: sutiabaId,
        entityId: locDuplicateId,
        action: 'LOCATION_MERGED',
      },
    });
    expect(mergeAudit).not.toBeNull();
    expect(mergeAudit?.beforeData).not.toBeNull();
    expect(mergeAudit?.afterData).not.toBeNull();

    // Desactivación lógica de cliente por GENERAL_ADMIN + rechazo si ya está inactivo (409)
    const deactRes = await asAdmin('patch', `/api/v1/customers/${customerAId}/deactivate`).expect(200);
    expect(deactRes.body.data.isActive).toBe(false);
    expect(deactRes.body.data.deactivatedAt).not.toBeNull();
    await asAdmin('patch', `/api/v1/customers/${customerAId}/deactivate`).expect(409);
  });
});
