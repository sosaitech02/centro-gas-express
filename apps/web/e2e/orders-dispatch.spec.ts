import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_2B_SCREENSHOT_DIR ?? '';
const RUN = Date.now().toString(36).toUpperCase();

const FORBIDDEN_JARGON =
  /\b(PROP-[A-Z0-9-]+|OQ-\d+|DEC-\d+|RF-\d+|RNF-\d+|N:M|MERGED|EXCHANGE|FULL_SALE|tracksEmptyReturn|consumesMotoCapacity)\b/;

async function maybeScreenshot(page: Page, filename: string): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage: false });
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
  }) => {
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
});
