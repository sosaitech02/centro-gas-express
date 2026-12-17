import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_2B_SCREENSHOT_DIR ?? '';
const API_BASE_URL = process.env.E2E_API_URL ?? 'http://localhost:3011/api/v1';
const RUN = Date.now().toString(36).toUpperCase();

/**
 * Prepara existencias en bodega y carga en custodia de MOT-001 exclusivamente vía API real
 * sobre la base E2E aislada (`cge_sutiaba_e2e`), respetando cero saldos negativos de Ola 3A.
 */
async function ensureMoto001StockAndCustody(
  request: APIRequestContext,
  sku: string,
  quantity: number,
): Promise<void> {
  const loginRes = await request.post(`${API_BASE_URL}/auth/login`, {
    data: { username: 'admin.sutiaba', password: 'CgeAdmin2026!' },
  });
  expect(loginRes.status(), 'Login admin para fixture de custodia E2E').toBe(200);
  const adminToken = (await loginRes.json()).data.accessToken as string;
  const authHeaders = { Authorization: `Bearer ${adminToken}` };

  const balancesRes = await request.get(`${API_BASE_URL}/inventory/balances`, {
    headers: authHeaders,
  });
  expect(balancesRes.status()).toBe(200);
  const balancesJson = (await balancesRes.json()) as {
    data: Array<{ productId: string; sku: string }>;
  };
  const product = balancesJson.data.find((p) => p.sku === sku);
  expect(product, `Producto ${sku} no encontrado en catálogo E2E`).toBeDefined();

  const driversRes = await request.get(`${API_BASE_URL}/drivers?isActive=true`, {
    headers: authHeaders,
  });
  expect(driversRes.status()).toBe(200);
  const driversJson = (await driversRes.json()) as {
    data: Array<{ id: string; driverCode: string }>;
  };
  const moto001 = driversJson.data.find((d) => d.driverCode === 'MOT-001');
  expect(moto001, 'Motorizado MOT-001 no encontrado en E2E').toBeDefined();

  const adjustRes = await request.post(`${API_BASE_URL}/inventory/adjustments`, {
    headers: { ...authHeaders, 'Idempotency-Key': randomUUID() },
    data: {
      productId: product!.productId,
      stockCondition: 'FULL',
      quantityDelta: quantity,
      reason: `Carga inicial E2E para prueba de entrega ${sku}`,
    },
  });
  expect(adjustRes.status(), 'Ajuste de ingreso bodega para E2E').toBe(201);

  const loadRes = await request.post(
    `${API_BASE_URL}/inventory/driver-custody/load`,
    {
      headers: { ...authHeaders, 'Idempotency-Key': randomUUID() },
      data: {
        driverId: moto001!.id,
        items: [{ productId: product!.productId, quantity }],
        notes: `Carga de ruta E2E ${sku}`,
        confirmCapacityOverride: true,
      },
    },
  );
  expect(loadRes.status(), 'Carga de custodia MOT-001 para E2E').toBe(201);
}

const FORBIDDEN_JARGON =
  /\b(PROP-[A-Z0-9-]+|OQ-\d+|DEC-\d+|RF-\d+|RNF-\d+|N:M|MERGED|EXCHANGE|FULL_SALE|tracksEmptyReturn|consumesMotoCapacity|CASH_NIO|CASH_USD|DEBIT_POS_NIO|DEBIT_POS_USD|expectedTenderAmount|expectedChangeNio)\b/;

async function maybeScreenshot(
  page: Page,
  filename: string,
  fullPage = false,
): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage });
}

async function loginAs(
  page: Page,
  username: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Usuario o correo electrónico').fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

async function assertNoHorizontalOverflow(
  page: Page,
  label: string,
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Overflow horizontal en ${label}: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

async function assertNoTechnicalJargon(page: Page, label: string): Promise<void> {
  const visibleText = await page.evaluate(() => document.body.innerText);
  const match = visibleText.match(FORBIDDEN_JARGON);
  expect(
    match,
    `Jerga técnica visible en ${label}: "${match?.[0] ?? ''}"`,
  ).toBeNull();
}

test.describe('Ola 2B — SCR-04..06 Recepción/Despacho y SCR-18..20 App Móvil Motorizado', () => {
  test.describe.configure({ mode: 'serial' });

  const customerNoPhoneName = `Sofia Mendoza ${RUN}`;
  const primaryAddressBase = `Del Mercado de Sutiaba ${RUN}, 2 cuadras al sur`;
  const additionalRefsBase = `Casa rosada con portón blanco ${RUN}`;
  const duplicateAddressVariant = `Del Mercado de Sutiaba ${RUN}, 2 cdra al sur`;

  let assignedOrderNumber = '';

  test('1. ACCOUNTING en SCR-04 (/orders/new): productos al segundo 0, sin teléfono, asignación en 1 paso y vistas SCR-05/06', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Sidebar debe tener Recepción Rápida y Pedidos y Despacho navegables y sin badge "Ola 2"
    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(
      sidebar.getByRole('link', { name: /Recepción Rápida/ }).getByText('Ola 2'),
    ).toHaveCount(0);
    await expect(
      sidebar.getByRole('link', { name: /Pedidos y Despacho/ }).getByText('Ola 2'),
    ).toHaveCount(0);

    await sidebar.getByRole('link', { name: /Recepción Rápida/ }).click();
    await expect(page).toHaveURL(/\/orders\/new$/);
    await expect(
      page.getByRole('heading', { name: 'Recepción rápida de pedidos' }),
    ).toBeVisible();

    // Verificar ausencia de jerga técnica
    await assertNoTechnicalJargon(page, 'SCR-04 inicial');

    // Verificar filtro de marcas de cilindros y chip real de ESO 100 lb (nunca "Genérica")
    const brandBar = page.getByTestId('brand-filter-bar');
    for (const brandName of ['TropiGas', 'PetroGas', 'Gas Z', 'ESO']) {
      await expect(
        brandBar.getByTestId(`brand-filter-${brandName}`),
      ).toBeVisible();
    }
    const esoCard = page.getByTestId('product-option-GAS-ESO-100');
    await expect(esoCard).toBeVisible();
    await expect(esoCard).toContainText('ESO');
    await expect(esoCard).not.toContainText('Genérica');

    // Verificar regla de negocio: en accesorio (Válvula), Intercambio está deshabilitado
    const accessoryBtn = page.getByTestId('product-option-ACC-GEN-VALV');
    await expect(accessoryBtn).toBeVisible();
    await accessoryBtn.click();
    await expect(page.getByTestId('mode-option-EXCHANGE')).toBeDisabled();
    await expect(page.getByTestId('mode-option-STANDARD')).toBeEnabled();

    // Seleccionar Cilindro TropiGas 25 lb (Intercambio) y agregar a la canasta desde segundo 0
    await page.getByTestId('product-option-GAS-TG-25').click();
    await expect(page.getByTestId('mode-option-EXCHANGE')).toBeEnabled();
    await page.getByTestId('mode-option-EXCHANGE').click();
    await page.getByTestId('add-item-btn').click();

    await expect(page.getByTestId('quick-order-total')).toContainText('C$ 500.00');
    await expect(page.getByTestId('moto-capacity-meter')).toContainText('1 cilindro');

    // Capturar SCR-04 en 1440 y 768 antes de enviar
    await assertNoHorizontalOverflow(page, 'SCR-04 1440x900');
    await maybeScreenshot(page, '01-scr04-desktop-1440.png');

    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'SCR-04 768x1024');
    await maybeScreenshot(page, '02-scr04-tablet-768.png');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);

    // Capturar cliente nuevo SIN teléfono + dirección principal y referencias separadas
    await page.getByLabel(/Nombre completo/).fill(customerNoPhoneName);
    await expect(page.getByLabel(/Teléfono/)).toHaveValue('');
    await page.getByLabel(/Dirección principal/).fill(primaryAddressBase);
    await page.getByLabel(/Referencias adicionales/).fill(additionalRefsBase);

    // Seleccionar motorizado MOT-001 -> botón cambia a "Registrar y asignar"
    await page.getByTestId('driver-card-MOT-001').click();
    const submitBtn = page.getByTestId('submit-quick-order-btn');
    await expect(submitBtn).toHaveText(/Registrar y asignar/);
    await submitBtn.click();

    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();

    const orderNumberText = await page
      .getByTestId('created-order-number')
      .innerText();
    assignedOrderNumber = orderNumberText.trim();
    expect(assignedOrderNumber).toMatch(/^ORD-/);

    // Ir a SCR-06 (Detalle del pedido) y verificar snapshots separados
    await page.getByRole('link', { name: 'Ver detalle del pedido' }).click();
    await expect(page).toHaveURL(/\/orders\/[^/]+$/);
    await expect(
      page.getByRole('heading', { name: assignedOrderNumber }),
    ).toBeVisible();
    await expect(page.getByTestId('detail-primary-address')).toContainText(
      primaryAddressBase,
    );
    await expect(page.getByTestId('detail-additional-references')).toContainText(
      additionalRefsBase,
    );

    // Verificar orden causal determinista del historial de estados (empate de changedAt en misma transacción)
    const historyItems = page.locator(
      '[data-testid="order-status-history-list"] > li',
    );
    await expect(historyItems).toHaveCount(3);
    await expect(historyItems.nth(0)).toContainText('Pedido registrado');
    await expect(historyItems.nth(1)).toContainText(
      'Pendiente de aprobación → Aprobado',
    );
    await expect(historyItems.nth(2)).toContainText('Aprobado → Asignado');

    await assertNoTechnicalJargon(page, 'SCR-06 detalle');
    await assertNoHorizontalOverflow(page, 'SCR-06 1440x900');
    await maybeScreenshot(page, '04-scr06-detail-1440.png');

    // Ir a SCR-05 (Tablero de Pedidos y Despacho) y confirmar aparición en tabla
    await sidebar.getByRole('link', { name: /Pedidos y Despacho/ }).click();
    await expect(page).toHaveURL(/\/orders$/);
    await expect(
      page.getByTestId(`order-row-${assignedOrderNumber}`),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-05 tablero');
    await assertNoHorizontalOverflow(page, 'SCR-05 1440x900');
    await maybeScreenshot(page, '03-scr05-dispatch-1440.png');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. DRIVER móvil 375x812: SCR-18 bandeja -> SCR-19 Iniciar recorrido / Confirmar entrega -> SCR-20 historial y bloqueo RBAC', async ({
    page,
    request,
  }) => {
    // Asegura existencia y custodia real de 1 cilindro TropiGas 25 lb para MOT-001 (Ola 3A)
    await ensureMoto001StockAndCustody(request, 'GAS-TG-25', 1);

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // SCR-18: bandeja activa con tarjeta táctil y sin tablas anchas
    await expect(
      page.getByRole('heading', { name: 'Mis Pedidos Asignados' }),
    ).toBeVisible();
    const deliveryCard = page.getByTestId(
      `driver-delivery-card-${assignedOrderNumber}`,
    );
    await expect(deliveryCard).toBeVisible();
    await expect(page.locator('table')).toHaveCount(0);
    await assertNoTechnicalJargon(page, 'SCR-18 bandeja motorizado');
    await assertNoHorizontalOverflow(page, 'SCR-18 375x812');
    await maybeScreenshot(page, '05-scr18-driver-active-375.png');

    // SCR-19: abrir entrega, verificar dirección y referencias separadas y botones >= 44px
    await page.getByTestId(`open-delivery-${assignedOrderNumber}`).click();
    await expect(page).toHaveURL(/\/driver\/deliveries\/[^/]+$/);
    await expect(page.getByTestId('driver-primary-address-card')).toContainText(
      primaryAddressBase,
    );
    await expect(
      page.getByTestId('driver-additional-references-card'),
    ).toContainText(additionalRefsBase);

    const startBtn = page.getByTestId('driver-start-transit-btn');
    await expect(startBtn).toBeVisible();
    const startBox = await startBtn.boundingBox();
    expect(startBox).not.toBeNull();
    expect(startBox!.height).toBeGreaterThanOrEqual(48);

    await assertNoTechnicalJargon(page, 'SCR-19 detalle motorizado');
    await assertNoHorizontalOverflow(page, 'SCR-19 375x812');
    await maybeScreenshot(page, '06-scr19-driver-detail-375.png');

    // Transición 1: Iniciar recorrido (ASSIGNED -> IN_TRANSIT)
    await startBtn.click();
    await expect(
      page.getByTestId('driver-confirm-delivery-btn'),
    ).toBeVisible();

    // Transición 2: Confirmar entrega (simular scroll al botón inferior y abrir ModalDialog blindado)
    const confirmBtn = page.getByTestId('driver-confirm-delivery-btn');
    await confirmBtn.scrollIntoViewIfNeeded();
    await confirmBtn.click();
    const confirmDialog = page.locator('dialog[open]');
    await expect(confirmDialog).toBeVisible();

    // Verificar que clic fuera del modal (backdrop) NO cierra el modal
    await page.mouse.click(5, 5);
    await expect(confirmDialog).toBeVisible();

    await page.getByTestId('modal-confirm-delivered-btn').click();
    const successBanner = page.getByTestId('driver-delivery-success-banner');
    await expect(successBanner).toBeVisible();
    await expect(successBanner).toContainText(
      'Entrega confirmada correctamente.',
    );

    // Verificar que el banner verde inicia estrictamente debajo del header fijo (sin recorte)
    const headerBox = await page
      .getByTestId('driver-mobile-header')
      .boundingBox();
    const bannerBox = await successBanner.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(bannerBox).not.toBeNull();
    expect(
      bannerBox!.y,
      `Banner recortado bajo header fijo: banner.y=${bannerBox!.y}, header.bottom=${headerBox!.y + headerBox!.height}`,
    ).toBeGreaterThanOrEqual(headerBox!.y + headerBox!.height);
    await maybeScreenshot(page, '08-scr19-driver-delivered-banner-375.png');

    await expect(page.getByText('Entrega completada')).toBeVisible();
    await expect(
      page.getByTestId('driver-delivered-duration-total'),
    ).toBeVisible();
    await expect(
      page.getByTestId('driver-delivered-duration-transit'),
    ).toBeVisible();

    // SCR-20: Mi Historial y Conteos vía pestaña inferior
    await page.getByTestId('driver-tab-history').click();
    await expect(page).toHaveURL(/\/driver\/history$/);
    await expect(
      page.getByRole('heading', { name: 'Mi Historial y Conteos' }),
    ).toBeVisible();
    await expect(
      page.getByTestId(`driver-history-item-${assignedOrderNumber}`),
    ).toBeVisible();
    const completedCount = Number.parseInt(
      await page.getByTestId('driver-history-completed-count').innerText(),
      10,
    );
    const cylindersCount = Number.parseInt(
      await page.getByTestId('driver-history-cylinders-count').innerText(),
      10,
    );
    expect(completedCount).toBeGreaterThanOrEqual(1);
    expect(cylindersCount).toBeGreaterThanOrEqual(1);
    await expect(page.getByText('Desde asignación hasta entrega').first()).toBeVisible();
    await expect(
      page.getByText('Desde inicio de recorrido hasta entrega').first(),
    ).toBeVisible();

    await assertNoTechnicalJargon(page, 'SCR-20 historial motorizado');
    await assertNoHorizontalOverflow(page, 'SCR-20 375x812');
    await maybeScreenshot(page, '07-scr20-driver-history-375.png');

    // Bloqueo RBAC: DRIVER no puede acceder a /orders/new, /orders, /customers ni /locations
    for (const restrictedPath of [
      '/orders/new',
      '/orders',
      '/customers',
      '/locations',
    ]) {
      await page.goto(restrictedPath);
      await expect(page).toHaveURL(/\/driver$/);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. GENERAL_ADMIN: sugerencia asistida, 409 duplicado con confirmación manual, aprobar, cancelar con modal blindado y 6 viewports', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      // Se prueba intencionalmente 409 POSSIBLE_DUPLICATE en creación en línea
      if (msg.type() === 'error' && !msg.text().includes('409 (Conflict)')) {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/orders/new');
    await expect(
      page.getByRole('heading', { name: 'Recepción rápida de pedidos' }),
    ).toBeVisible();

    // Agregar Gas Z 25 lb (Intercambio)
    await page.getByTestId('product-option-GAS-GZ-25').click();
    await page.getByTestId('add-item-btn').click();

    // Escribir nombre de cliente existente -> sugerencias asistidas en vivo -> 1 clic "Usar cliente"
    await page.getByLabel(/Nombre completo/).fill(customerNoPhoneName);
    const suggestions = page.getByTestId('live-suggestions-panel');
    await expect(suggestions).toBeVisible({ timeout: 5000 });
    await suggestions.getByRole('button', { name: 'Usar cliente' }).first().click();
    await expect(page.getByTestId('selected-customer-banner')).toContainText(
      customerNoPhoneName,
    );

    // Escribir dirección equivalente cardinal para probar alerta 409 POSSIBLE_DUPLICATE + confirmación manual
    await page.getByLabel(/Dirección principal/).fill(duplicateAddressVariant);
    await page.getByLabel(/Referencias adicionales/).fill('Portón gris contiguo');

    // Sin motorizado seleccionado -> botón dice "Registrar pedido"
    const submitBtn = page.getByTestId('submit-quick-order-btn');
    await expect(submitBtn).toHaveText(/Registrar pedido/);
    await submitBtn.click();

    // Debe aparecer la alerta interactiva de posible duplicado
    const dupAlert = page.getByTestId('duplicate-location-alert');
    await expect(dupAlert).toBeVisible();
    await dupAlert.getByRole('checkbox').check();
    await submitBtn.click();

    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();
    const pendingOrderNumber = (
      await page.getByTestId('created-order-number').innerText()
    ).trim();
    expect(pendingOrderNumber).toMatch(/^ORD-/);

    // Ir a SCR-05 -> aprobar pedido pendiente -> cancelar con modal blindado
    await page.goto('/orders');
    const pendingRow = page.getByTestId(`order-row-${pendingOrderNumber}`);
    await expect(pendingRow).toBeVisible();

    await page.getByTestId(`approve-order-${pendingOrderNumber}`).click();
    await expect(pendingRow).toContainText('Aprobado');

    // Abrir modal de cancelación (blindado: backdrop NO cierra y avisa cambios sin guardar)
    await page.getByTestId(`cancel-order-${pendingOrderNumber}`).click();
    const cancelDialog = page.locator('dialog[open]');
    await expect(cancelDialog).toBeVisible();
    await cancelDialog
      .getByLabel(/Motivo de cancelación/)
      .fill('El cliente solicitó cancelar antes del envío');

    // Clic en backdrop NO cierra el modal
    await page.mouse.click(10, 10);
    await expect(cancelDialog).toBeVisible();

    await cancelDialog.getByTestId('confirm-cancel-order-btn').click();
    await expect(cancelDialog).toHaveCount(0);
    await expect(pendingRow).toContainText('Cancelado');

    // Verificación responsive de cero overflow en los 6 viewports aprobados
    const viewports = [
      { width: 1440, height: 900, label: '1440x900' },
      { width: 1366, height: 768, label: '1366x768' },
      { width: 1024, height: 768, label: '1024x768' },
      { width: 768, height: 1024, label: '768x1024' },
      { width: 390, height: 844, label: '390x844' },
      { width: 375, height: 812, label: '375x812' },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      await assertNoHorizontalOverflow(page, `SCR-05 ${vp.label}`);
    }

    await page.goto('/orders/new');
    await expect(
      page.getByRole('heading', { name: 'Recepción rápida de pedidos' }),
    ).toBeVisible();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(120);
      await assertNoHorizontalOverflow(page, `SCR-04 ${vp.label}`);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4. DEC-014 flujo completo: Efectivo C$ con billete C$ 1,000, Efectivo USD ($20 -> cambio C$), Tarjeta POS y vista móvil SCR-18/19 (375x812)', async ({
    page,
    request,
  }) => {
    // Asegura existencia y custodia real de 1 cilindro TropiGas 25 lb para MOT-001 (Ola 3A)
    await ensureMoto001StockAndCustody(request, 'GAS-TG-25', 1);

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // 1) SCR-04: Efectivo C$ con billete C$ 1,000 para cilindro TropiGas 25 lb (C$ 500.00 -> cambio C$ 500.00)
    await page.goto('/orders/new');
    await expect(
      page.getByRole('heading', { name: 'Recepción rápida de pedidos' }),
    ).toBeVisible();

    await page.getByTestId('product-option-GAS-TG-25').click();
    await page.getByTestId('add-item-btn').click();
    await expect(page.getByTestId('quick-order-total')).toContainText('C$ 500.00');

    await page.getByLabel(/Nombre completo/).fill(`Roberto Castillo ${RUN}`);
    await page
      .getByLabel(/Dirección principal/)
      .fill(`De la Esquina de los Bancos ${RUN}, 1 cuadra al norte`);
    await page
      .getByLabel(/Referencias adicionales/)
      .fill('Portón amarillo frente a taller');

    // Seleccionar Efectivo C$ y presionar botón rápido C$ 1,000
    await page.getByTestId('expected-payment-opt-CASH_NIO').click();
    await page.getByTestId('quick-tender-1000').click();
    await expect(page.getByTestId('expected-change-preview')).toContainText(
      'Llevar cambio: C$ 500.00',
    );
    await assertNoTechnicalJargon(page, 'SCR-04 DEC-014 Efectivo C$');
    await assertNoHorizontalOverflow(page, 'SCR-04 DEC-014 1440x900');

    // Captura de SCR-04 mostrando el bloque de pago previsto y cálculo de cambio
    await page.getByTestId('expected-payment-section').scrollIntoViewIfNeeded();
    await maybeScreenshot(page, '09-dec014-scr04-cash-change-1440.png');

    // Seleccionar MOT-001 y registrar y asignar
    await page.getByTestId('driver-card-MOT-001').click();
    await page.getByTestId('submit-quick-order-btn').click();
    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();
    await expect(page.getByText(/Llevar cambio:\s*C\$ 500\.00/)).toBeVisible();

    const cashNioOrderNumber = (
      await page.getByTestId('created-order-number').innerText()
    ).trim();

    // Verificar en SCR-06 (Detalle del pedido)
    await page.getByRole('link', { name: 'Ver detalle del pedido' }).click();
    await expect(page).toHaveURL(/\/orders\/[^/]+$/);
    const detailPayCard = page.getByTestId('detail-expected-payment-card');
    await expect(detailPayCard).toBeVisible();
    await expect(detailPayCard).toContainText('Efectivo C$');
    await expect(detailPayCard).toContainText('C$ 1,000.00');
    await expect(page.getByTestId('detail-expected-change')).toContainText(
      'C$ 500.00',
    );
    await assertNoTechnicalJargon(page, 'SCR-06 DEC-014');
    await detailPayCard.scrollIntoViewIfNeeded();
    await maybeScreenshot(page, '10-dec014-scr06-detail-1440.png');

    // Verificar en SCR-05 (Tablero de Pedidos y Despacho)
    await page.goto('/orders');
    const cashRow = page.getByTestId(`order-row-${cashNioOrderNumber}`);
    await expect(cashRow).toBeVisible();
    await expect(cashRow).toContainText('Cambio: C$ 500.00');

    // 2) SCR-04: Efectivo USD ($20 -> TC 36.6200 = C$ 732.40 -> cambio C$ 232.40)
    await page.goto('/orders/new');
    await page.getByTestId('product-option-GAS-TG-25').click();
    await page.getByTestId('add-item-btn').click();
    await page.getByLabel(/Nombre completo/).fill(`Lucia Herrera ${RUN}`);
    await page
      .getByLabel(/Dirección principal/)
      .fill(`Del Parque San Felipe ${RUN}, 2 cuadras al este`);
    await page.getByTestId('expected-payment-opt-CASH_USD').click();
    await page.getByTestId('quick-tender-usd-20').click();
    await expect(page.getByTestId('expected-change-preview')).toContainText(
      'C$ 732.40',
    );
    await expect(page.getByTestId('expected-change-preview')).toContainText(
      'Llevar cambio: C$ 232.40',
    );
    await page.getByTestId('submit-quick-order-btn').click();
    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Ver detalle del pedido' }).click();
    await expect(page.getByTestId('detail-expected-payment-card')).toContainText(
      '$20.00 USD',
    );
    await expect(page.getByTestId('detail-expected-payment-card')).toContainText(
      'C$ 36.6200',
    );
    await expect(page.getByTestId('detail-expected-change')).toContainText(
      'C$ 232.40',
    );

    // 3) SCR-04: Tarjeta POS C$ -> Llevar datáfono POS (sin campo de billete)
    await page.goto('/orders/new');
    await page.getByTestId('product-option-GAS-TG-25').click();
    await page.getByTestId('add-item-btn').click();
    await page.getByLabel(/Nombre completo/).fill(`Daniela Perez ${RUN}`);
    await page
      .getByLabel(/Dirección principal/)
      .fill(`De la Catedral de Leon ${RUN}, 3 cuadras al oeste`);
    await page.getByTestId('expected-payment-opt-DEBIT_POS_NIO').click();
    await expect(page.getByTestId('expected-payment-pos-notice')).toContainText(
      'Llevar datáfono POS',
    );
    await expect(page.locator('#quick-expected-tender')).toHaveCount(0);
    await page.getByTestId('submit-quick-order-btn').click();
    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();
    const posOrderNumber = (
      await page.getByTestId('created-order-number').innerText()
    ).trim();

    await page.goto('/orders');
    await expect(page.getByTestId(`order-row-${posOrderNumber}`)).toContainText(
      'Llevar POS',
    );

    // 4) DRIVER móvil 375x812: SCR-18 y SCR-19 muestran Cambio a entregar: C$ 500.00 sin overflow ni recorte
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 375, height: 812 });
    await page
      .getByLabel('Usuario o correo electrónico')
      .fill('motorizado.sutiaba');
    await page.getByLabel('Contraseña', { exact: true }).fill('CgeMoto2026!');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page).toHaveURL(/\/driver$/);

    await expect(
      page.getByTestId(`driver-card-payment-hint-${cashNioOrderNumber}`),
    ).toContainText('Cambio: C$ 500.00');
    await assertNoHorizontalOverflow(page, 'SCR-18 DEC-014 375x812');

    await page.getByTestId(`open-delivery-${cashNioOrderNumber}`).click();
    await expect(page).toHaveURL(/\/driver\/deliveries\/[^/]+$/);

    const driverPayCard = page.getByTestId('driver-expected-payment-card');
    await expect(driverPayCard).toBeVisible();
    await expect(driverPayCard).toContainText('C$ 500.00');
    await expect(driverPayCard).toContainText('C$ 1,000.00');
    await expect(page.getByTestId('driver-expected-change-box')).toContainText(
      'Cambio a entregar: C$ 500.00',
    );
    await assertNoTechnicalJargon(page, 'SCR-19 DEC-014 375x812');
    await assertNoHorizontalOverflow(page, 'SCR-19 DEC-014 375x812');
    await page.getByTestId('driver-start-transit-btn').scrollIntoViewIfNeeded();
    await maybeScreenshot(page, '11-dec014-scr19-driver-change-375.png', false);

    // Transición completa y verificación de banner sin recorte bajo header fijo
    await page.getByTestId('driver-start-transit-btn').click();
    const confirmBtn = page.getByTestId('driver-confirm-delivery-btn');
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.scrollIntoViewIfNeeded();
    await confirmBtn.click();
    await page.getByTestId('modal-confirm-delivered-btn').click();

    const successBanner = page.getByTestId('driver-delivery-success-banner');
    await expect(successBanner).toContainText(
      'Entrega confirmada correctamente.',
    );
    const headerBox = await page
      .getByTestId('driver-mobile-header')
      .boundingBox();
    const bannerBox = await successBanner.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(bannerBox).not.toBeNull();
    expect(bannerBox!.y).toBeGreaterThanOrEqual(
      headerBox!.y + headerBox!.height,
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
