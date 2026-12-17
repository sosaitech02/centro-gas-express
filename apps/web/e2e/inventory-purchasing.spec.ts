import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_3A_SCREENSHOT_DIR ?? '';
const API_BASE_URL = process.env.E2E_API_URL ?? 'http://localhost:3011/api/v1';
const RUN = Date.now().toString(36).toUpperCase();

const FORBIDDEN_JARGON =
  /\b(FULL|EMPTY|DAMAGED_LEAK|STANDARD|DRAFT|VOIDED|DAMAGED_REPLACEMENT|PROP-[A-Z0-9-]+|OQ-\d+|DEC-\d+|RF-\d+|RNF-\d+|tracksEmptyReturn|consumesMotoCapacity)\b/;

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
  if (!page.url().endsWith('/login')) {
    await page.goto('/login');
  }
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

async function selectOptionContaining(
  page: Page,
  testId: string,
  substring: string,
): Promise<void> {
  const select = page.getByTestId(testId);
  const value = await select.evaluate((el, needle) => {
    const htmlSelect = el as HTMLSelectElement;
    const match = Array.from(htmlSelect.options).find((opt) =>
      opt.textContent?.includes(needle),
    );
    return match ? match.value : '';
  }, substring);
  expect(
    value,
    `No se encontró una opción que contenga "${substring}" en [data-testid="${testId}"]`,
  ).not.toBe('');
  await select.selectOption(value);
}

test.describe('Ola 3A.2 — Inventario/Kardex (SCR-10), Compras (SCR-11), Custodia (SCR-12) y Reposición (SCR-06)', () => {
  test.describe.configure({ mode: 'serial' });

  const supplierName = `Distribuidora TropiGas E2E ${RUN}`;

  test('1. GENERAL_ADMIN: proveedor en SCR-11 (ModalDialog blindado), ajuste/Kardex en SCR-10 y carga/retorno en SCR-12', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Verificar sidebar: 3 módulos Ola 3A activos sin badge "Ola 3"
    const sidebar = page.locator('#cge-backoffice-sidebar');
    for (const label of [
      /Inventario y Kardex/,
      /Custodia Motorizados/,
      /Compras y Abastecimiento/,
    ]) {
      const navLink = sidebar.getByRole('link', { name: label });
      await expect(navLink).toBeVisible();
      await expect(navLink.getByText(/^Ola /)).toHaveCount(0);
    }

    // 1) SCR-11 — Crear proveedor y probar ModalDialog blindado (backdrop + cambios sin guardar)
    await sidebar.getByRole('link', { name: /Compras y Abastecimiento/ }).click();
    await expect(page).toHaveURL(/\/purchasing$/);
    await expect(
      page.getByRole('heading', { name: 'Compras y Abastecimiento' }),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-11 inicial');

    await page.getByTestId('pur-tab-suppliers').click();
    await page.getByTestId('purchasing-new-supplier-btn').click();
    const supplierDialog = page.locator('dialog[open]');
    await expect(supplierDialog).toBeVisible();

    await page.getByTestId('sup-name-input').fill(supplierName);
    await selectOptionContaining(page, 'sup-brand-select', 'TropiGas');
    await page.getByTestId('sup-phone-input').fill('8899-1122');

    // Clic en backdrop NO cierra el modal
    await page.mouse.click(8, 8);
    await expect(supplierDialog).toBeVisible();

    // Intentar cerrar con X con cambios sin guardar muestra aviso y permite seguir editando
    await supplierDialog.getByRole('button', { name: 'Cerrar ventana' }).click();
    await expect(
      supplierDialog.getByText(/Tienes cambios sin guardar/),
    ).toBeVisible();
    await supplierDialog.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(page.getByTestId('sup-name-input')).toHaveValue(supplierName);

    await page.getByTestId('sup-submit-btn').click();
    await expect(supplierDialog).toHaveCount(0);
    await expect(page.getByTestId('purchasing-success-banner')).toContainText(
      'creado correctamente',
    );
    await expect(page.getByText(supplierName, { exact: true })).toBeVisible();

    // 2) SCR-10 — Registrar ajustes manuales (+8 Llenos y +4 Vacíos de GAS-TG-25)
    await sidebar.getByRole('link', { name: /Inventario y Kardex/ }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(
      page.getByRole('heading', { name: 'Inventario y Kardex' }),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-10 inicial');

    const fullBefore = Number.parseInt(
      await page.getByTestId('inv-full-GAS-TG-25').innerText(),
      10,
    );
    const emptyBefore = Number.parseInt(
      await page.getByTestId('inv-empty-GAS-TG-25').innerText(),
      10,
    );

    // Ajuste +8 Llenos
    await page.getByTestId('inventory-open-adjust-btn').click();
    await selectOptionContaining(page, 'adj-product-select', 'GAS-TG-25');
    await selectOptionContaining(page, 'adj-condition-select', 'Llenos');
    await page.getByTestId('adj-dir-in').click();
    await page.getByTestId('adj-quantity-input').fill('8');
    await page
      .getByTestId('adj-reason-input')
      .fill('Conteo físico inicial de cilindros llenos TropiGas 25 lb');
    await page.getByTestId('adj-submit-btn').click();
    await expect(page.getByTestId('inventory-success-banner')).toBeVisible();
    await expect(page.getByTestId('inv-full-GAS-TG-25')).toHaveText(
      String(fullBefore + 8),
    );

    // Ajuste +4 Vacíos
    await page.getByTestId('inventory-open-adjust-btn').click();
    await selectOptionContaining(page, 'adj-product-select', 'GAS-TG-25');
    await selectOptionContaining(page, 'adj-condition-select', 'Vacíos');
    await page.getByTestId('adj-dir-in').click();
    await page.getByTestId('adj-quantity-input').fill('4');
    await page
      .getByTestId('adj-reason-input')
      .fill('Conteo físico inicial de envases vacíos TropiGas 25 lb');
    await page.getByTestId('adj-submit-btn').click();
    await expect(page.getByTestId('inv-empty-GAS-TG-25')).toHaveText(
      String(emptyBefore + 4),
    );

    await assertNoTechnicalJargon(page, 'SCR-10 con existencias');
    await assertNoHorizontalOverflow(page, 'SCR-10 1440x900');
    await maybeScreenshot(page, '01-scr10-inventory-1440.png');

    // Captura Tablet 768x1024 de SCR-10
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'SCR-10 768x1024');
    await maybeScreenshot(page, '02-scr10-inventory-768.png');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(150);

    // Revisar pestaña Kardex inmutable
    await page.getByTestId('inv-tab-kardex').click();
    await expect(page.getByTestId('kardex-table')).toBeVisible();
    await expect(page.getByTestId('kardex-table')).toContainText(
      'Ajuste autorizado',
    );
    await assertNoTechnicalJargon(page, 'SCR-10 Kardex');

    // 3) SCR-12 — Cargar 2 llenos a MOT-001 y luego recibir retorno de 1 lleno
    await sidebar.getByRole('link', { name: /Custodia Motorizados/ }).click();
    await expect(page).toHaveURL(/\/inventory\/custody$/);
    await expect(
      page.getByRole('heading', { name: 'Custodia de Motorizados' }),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-12 inicial');

    await page.getByTestId('custody-card-load-MOT-001').click();
    await selectOptionContaining(page, 'custody-load-product-0', 'TropiGas 25 lb');
    await page.getByTestId('custody-load-qty-0').fill('2');
    await page
      .getByTestId('custody-load-notes')
      .fill('Salida matutina a ruta Sutiaba');
    await page.getByTestId('custody-load-submit-btn').click();
    await expect(page.getByTestId('custody-success-banner')).toContainText(
      'Carga entregada',
    );
    await expect(page.getByTestId('custody-driver-card-MOT-001')).toContainText(
      'TropiGas 25 lb',
    );

    await assertNoTechnicalJargon(page, 'SCR-12 con carga activa');
    await assertNoHorizontalOverflow(page, 'SCR-12 1440x900');
    await maybeScreenshot(page, '04-scr12-custody-1440.png');

    // Retornar 1 cilindro lleno a bodega (MOT-001 queda con 1 lleno en moto)
    await page.getByTestId('custody-card-return-MOT-001').click();
    await selectOptionContaining(
      page,
      'custody-return-option-0',
      'TropiGas 25 lb — Llenos',
    );
    await page.getByTestId('custody-return-qty-0').fill('1');
    await page
      .getByTestId('custody-return-notes')
      .fill('Retorno parcial de cilindro no entregado');
    await page.getByTestId('custody-return-submit-btn').click();
    await expect(page.getByTestId('custody-success-banner')).toContainText(
      'Retorno recibido',
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. ACCOUNTING RBAC: solo lectura en ajustes de inventario y proveedores; crea y confirma compra en SCR-11 impactando Kardex', async ({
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

    // En /inventory: ACCOUNTING no ve botón de ajuste manual
    await page.goto('/inventory');
    await expect(
      page.getByRole('heading', { name: 'Inventario y Kardex' }),
    ).toBeVisible();
    await expect(page.getByTestId('inventory-open-adjust-btn')).toHaveCount(0);

    const fullBeforePurchase = Number.parseInt(
      await page.getByTestId('inv-full-GAS-TG-25').innerText(),
      10,
    );
    const emptyBeforePurchase = Number.parseInt(
      await page.getByTestId('inv-empty-GAS-TG-25').innerText(),
      10,
    );

    // En /purchasing: ACCOUNTING ve Proveedores solo lectura (sin Nuevo proveedor)
    await page.goto('/purchasing');
    await expect(
      page.getByRole('heading', { name: 'Compras y Abastecimiento' }),
    ).toBeVisible();
    await page.getByTestId('pur-tab-suppliers').click();
    await expect(page.getByTestId('purchasing-new-supplier-btn')).toHaveCount(0);
    await expect(page.getByText(supplierName, { exact: true })).toBeVisible();

    // Cambiar a Compras: ACCOUNTING crea borrador (10 llenos, 2 vacíos devueltos, C$ 410.25 -> C$ 4,102.50) y confirma
    await page.getByTestId('pur-tab-orders').click();
    await page.getByTestId('purchasing-new-order-btn').click();

    await selectOptionContaining(page, 'pur-supplier-select', supplierName);
    await selectOptionContaining(page, 'pur-line-product-0', 'GAS-TG-25');
    await page.getByTestId('pur-line-qty-0').fill('10');
    await page.getByTestId('pur-line-empties-0').fill('2');
    await page.getByTestId('pur-line-cost-0').fill('410.25');
    await expect(page.getByTestId('pur-computed-total')).toContainText(
      'C$ 4,102.50',
    );
    await page
      .getByTestId('pur-notes-input')
      .fill('Abastecimiento semanal camión TropiGas');
    await page.getByTestId('pur-submit-btn').click();

    await expect(page.getByTestId('purchasing-success-banner')).toContainText(
      'Compra',
    );

    // Extraer el número de compra creada y confirmarla
    const confirmBtn = page
      .locator('[data-testid^="purchase-confirm-btn-"]')
      .first();
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();
    await page.getByTestId('pur-confirm-submit-btn').click();
    await expect(page.getByTestId('purchasing-success-banner')).toContainText(
      'confirmada',
    );
    await expect(page.locator('table').getByText('Confirmada')).toBeVisible();

    await assertNoTechnicalJargon(page, 'SCR-11 compra confirmada');
    await assertNoHorizontalOverflow(page, 'SCR-11 1440x900');
    await maybeScreenshot(page, '03-scr11-purchasing-1440.png');

    // Verificar impacto exacto en /inventory (+10 llenos, -2 vacíos)
    await page.goto('/inventory');
    await expect(page.getByTestId('inv-full-GAS-TG-25')).toHaveText(
      String(fullBeforePurchase + 10),
    );
    await expect(page.getByTestId('inv-empty-GAS-TG-25')).toHaveText(
      String(emptyBeforePurchase - 2),
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. Reposición completa por fuga/daño desde SCR-06 -> entrega móvil SCR-18/19 -> retorno a bodega (Dañados / Con fuga)', async ({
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

    // Registrar y asignar pedido TropiGas 25 lb a MOT-001 (MOT-001 tiene 1 lleno en custodia del Test 1)
    await page.goto('/orders/new');
    await page.getByTestId('product-option-GAS-TG-25').click();
    await page.getByTestId('add-item-btn').click();
    await page.getByLabel(/Nombre completo/).fill(`Martha Lopez ${RUN}`);
    await page
      .getByLabel(/Dirección principal/)
      .fill(`De la Iglesia San Juan ${RUN}, 1 cuadra al oeste`);
    await page
      .getByLabel(/Referencias adicionales/)
      .fill('Casa esquina portón azul');
    await page.getByTestId('driver-card-MOT-001').click();
    await page.getByTestId('submit-quick-order-btn').click();

    await expect(
      page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
    ).toBeVisible();
    const orderNumber = (
      await page.getByTestId('created-order-number').innerText()
    ).trim();
    await page.getByRole('link', { name: 'Ver detalle del pedido' }).click();
    await expect(page.getByRole('heading', { name: orderNumber })).toBeVisible();
    const orderDetailUrl = page.url();

    // Cerrar sesión y entregar como motorizado (375x812)
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);

    await page.getByTestId(`open-delivery-${orderNumber}`).click();
    await page.getByTestId('driver-start-transit-btn').click();
    const confirmBtn1 = page.getByTestId('driver-confirm-delivery-btn');
    await confirmBtn1.scrollIntoViewIfNeeded();
    await confirmBtn1.click();
    await page.getByTestId('modal-confirm-delivered-btn').click();
    await expect(
      page.getByTestId('driver-delivery-success-banner'),
    ).toBeVisible();

    // Volver como ACCOUNTING y despachar reposición por fuga/daño desde SCR-06
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    // Capturar cuántos dañados hay antes en /inventory
    await page.goto('/inventory');
    const damagedBefore = Number.parseInt(
      await page.getByTestId('inv-damaged-GAS-TG-25').innerText(),
      10,
    );

    await page.goto(orderDetailUrl);
    await expect(page.getByRole('heading', { name: orderNumber })).toBeVisible();
    const initialTotalText = (
      await page.getByTestId('detail-order-total').innerText()
    ).trim();

    await page.getByTestId('detail-replacement-btn').click();
    await expect(page.getByTestId('damaged-replacement-form')).toBeVisible();
    await selectOptionContaining(page, 'rep-driver-select', 'MOT-001');
    await page
      .getByTestId('rep-reason-input')
      .fill('Cliente reportó fuga en la válvula tras instalación del cilindro');
    await page.getByTestId('rep-submit-btn').click();

    await expect(page.getByTestId('delivery-replacement-badge')).toBeVisible();
    await expect(page.getByTestId('delivery-replacement-badge')).toContainText(
      'Reposición (sin cobro adicional)',
    );
    await expect(page.getByTestId('detail-order-total')).toHaveText(
      initialTotalText,
    );
    await assertNoTechnicalJargon(page, 'SCR-06 con reposición');
    await assertNoHorizontalOverflow(page, 'SCR-06 reposición 1440x900');

    await page
      .getByTestId('delivery-replacement-badge')
      .scrollIntoViewIfNeeded();
    await maybeScreenshot(page, '05-scr06-replacement-1440.png');

    // Motorizado completa la reposición en 375x812
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);

    const repCard = page.getByTestId(`driver-delivery-card-${orderNumber}`);
    await expect(repCard).toContainText('Reposición por fuga/daño');
    await expect(repCard).toContainText('Sin cobro adicional');
    await assertNoTechnicalJargon(page, 'SCR-18 reposición');
    await assertNoHorizontalOverflow(page, 'SCR-18 reposición 375x812');

    await page.getByTestId(`open-delivery-${orderNumber}`).click();
    await expect(page.getByTestId('driver-replacement-badge')).toBeVisible();
    await expect(page.getByTestId('driver-replacement-alert')).toBeVisible();
    await expect(page.getByTestId('driver-expected-payment-card')).toHaveCount(
      0,
    );
    await assertNoTechnicalJargon(page, 'SCR-19 reposición');
    await assertNoHorizontalOverflow(page, 'SCR-19 reposición 375x812');

    await page.getByTestId('driver-start-transit-btn').click();
    const confirmBtn2 = page.getByTestId('driver-confirm-delivery-btn');
    await confirmBtn2.scrollIntoViewIfNeeded();
    await confirmBtn2.click();
    await page.getByTestId('modal-confirm-delivered-btn').click();
    await expect(
      page.getByTestId('driver-delivery-success-banner'),
    ).toBeVisible();

    // ACCOUNTING recibe el cilindro Dañado / Con fuga en /inventory/custody -> verifica incremento en /inventory
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/inventory/custody');
    await page.getByTestId('custody-card-return-MOT-001').click();
    await selectOptionContaining(
      page,
      'custody-return-option-0',
      'Dañados / Con fuga',
    );
    await page.getByTestId('custody-return-qty-0').fill('1');
    await page
      .getByTestId('custody-return-notes')
      .fill('Ingreso a cuarentena de cilindro retirado por fuga');
    await page.getByTestId('custody-return-submit-btn').click();
    await expect(page.getByTestId('custody-success-banner')).toBeVisible();

    await page.goto('/inventory');
    await expect(page.getByTestId('inv-damaged-GAS-TG-25')).toHaveText(
      String(damagedBefore + 1),
    );

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('4. DRIVER bloqueado en /inventory, /inventory/custody, /purchasing y auditoría responsive 6 viewports sin overflow', async ({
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

    for (const restrictedPath of [
      '/inventory',
      '/inventory/custody',
      '/purchasing',
    ]) {
      await page.goto(restrictedPath);
      await expect(page).toHaveURL(/\/driver$/);
    }

    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const viewports = [
      { width: 1440, height: 900, label: '1440x900' },
      { width: 1366, height: 768, label: '1366x768' },
      { width: 1024, height: 768, label: '1024x768' },
      { width: 768, height: 1024, label: '768x1024' },
      { width: 390, height: 844, label: '390x844' },
      { width: 375, height: 812, label: '375x812' },
    ];

    for (const route of [
      { path: '/inventory', heading: 'Inventario y Kardex' },
      { path: '/purchasing', heading: 'Compras y Abastecimiento' },
      {
        path: '/inventory/custody',
        heading: 'Custodia de Motorizados',
      },
    ]) {
      await page.goto(route.path);
      await expect(
        page.getByRole('heading', { name: route.heading }),
      ).toBeVisible();
      await assertNoTechnicalJargon(page, route.path);

      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        await assertNoHorizontalOverflow(page, `${route.path} ${vp.label}`);
      }
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('5. Ola 3A.3 — Carga guiada de custodia: atajo pre-llenado en SCR-04, estado real en SCR-06 y Cargar faltante neto en SCR-12', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const createdOrderIds: string[] = [];

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
      await expect(page).toHaveURL(/\/dashboard$/);

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text());
        }
      });

      // 1) SCR-04: Registrar y asignar ORD-1 (1x TropiGas 25 lb) a MOT-001 (custodia actual de llenos = 0)
      await page.goto('/orders/new');
      await page.getByTestId('product-option-GAS-TG-25').click();
      await page.getByTestId('add-item-btn').click();
      await page.getByLabel(/Nombre completo/).fill(`Carmen Morales ${RUN}`);
      await page
        .getByLabel(/Dirección principal/)
        .fill(`De la Escuela Sutiaba ${RUN}, 2 cuadras al norte`);
      await page
        .getByLabel(/Referencias adicionales/)
        .fill('Casa verde esquinera con verjas negras');
      await page.getByTestId('driver-card-MOT-001').click();
      await page.getByTestId('submit-quick-order-btn').click();

      await expect(
        page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
      ).toBeVisible();
      const order1Number = (
        await page.getByTestId('created-order-number').innerText()
      ).trim();

      // Extraer order1Id desde el enlace "Ver detalle del pedido" para limpieza final
      const detailLink1 = page.getByRole('link', {
        name: 'Ver detalle del pedido',
      });
      const detailHref1 = await detailLink1.getAttribute('href');
      if (detailHref1) {
        createdOrderIds.push(detailHref1.replace('/orders/', ''));
      }

      // Debe aparecer el botón destacado "Entregar carga a moto"
      const loadShortcutBtn = page.getByTestId('created-order-load-custody-btn');
      await expect(loadShortcutBtn).toBeVisible();
      await assertNoTechnicalJargon(page, 'SCR-04 confirmación con atajo custodia');
      await assertNoHorizontalOverflow(page, 'SCR-04 confirmación 1440x900');
      await maybeScreenshot(page, '06-scr04-guided-custody-shortcut-1440.png');

      // Abrir modal pre-llenado: debe traer TropiGas 25 lb (NO ESO 100 lb), qty=1 y nota con orden
      await loadShortcutBtn.click();
      const loadDialog = page.locator('dialog[open]');
      await expect(loadDialog).toBeVisible();
      await expect(page.getByTestId('custody-load-guided-banner')).toBeVisible();

      const selectedProductLabel = await page
        .getByTestId('custody-load-product-0')
        .evaluate((el) => {
          const sel = el as HTMLSelectElement;
          return sel.options[sel.selectedIndex]?.textContent ?? '';
        });
      expect(selectedProductLabel).toContain('Cilindro TropiGas 25 lb');
      expect(selectedProductLabel).not.toContain('ESO 100 lb');
      await expect(page.getByTestId('custody-load-qty-0')).toHaveValue('1');
      await expect(page.getByTestId('custody-load-notes')).toHaveValue(
        `Carga para ${order1Number}`,
      );

      // Clic en backdrop NO cierra el modal blindado
      await page.mouse.click(8, 8);
      await expect(loadDialog).toBeVisible();

      // Confirmar carga -> banner verde y estado completado sin botón duplicado
      await page.getByTestId('custody-load-submit-btn').click();
      await expect(loadDialog).toHaveCount(0);
      await expect(
        page.getByTestId('created-order-custody-loaded-banner'),
      ).toContainText('Carga entregada al motorizado');
      await expect(
        page.getByTestId('created-order-custody-ready-badge'),
      ).toContainText('Carga lista en moto');
      await expect(loadShortcutBtn).toHaveCount(0);

      // 2) SCR-06 de ORD-1: debe mostrar insignia verde "Carga lista en moto"
      await detailLink1.click();
      await expect(
        page.getByRole('heading', { name: order1Number }),
      ).toBeVisible();
      await expect(page.getByTestId('detail-custody-ready-badge')).toContainText(
        'Carga lista en moto',
      );
      await expect(page.getByTestId('detail-load-custody-btn')).toHaveCount(0);
      await assertNoTechnicalJargon(page, 'SCR-06 carga lista');
      await assertNoHorizontalOverflow(page, 'SCR-06 carga lista 1440x900');
      await page
        .getByTestId('detail-custody-ready-badge')
        .scrollIntoViewIfNeeded();
      await maybeScreenshot(page, '08-scr06-custody-ready-1440.png');

      // 3) Crear ORD-2 (1x TropiGas 25 lb) asignado a MOT-001 (sin cargar todavía -> faltante neto = 1, NO 2)
      await page.goto('/orders/new');
      await page.getByTestId('product-option-GAS-TG-25').click();
      await page.getByTestId('add-item-btn').click();
      await page.getByLabel(/Nombre completo/).fill(`Ernesto Silva ${RUN}`);
      await page
        .getByLabel(/Dirección principal/)
        .fill(`Del Parque Central ${RUN}, 3 cuadras al sur`);
      await page
        .getByLabel(/Referencias adicionales/)
        .fill('Frente a farmacia local');
      await page.getByTestId('driver-card-MOT-001').click();
      await page.getByTestId('submit-quick-order-btn').click();

      await expect(
        page.getByRole('heading', { name: 'Pedido registrado correctamente' }),
      ).toBeVisible();
      const order2Number = (
        await page.getByTestId('created-order-number').innerText()
      ).trim();
      const detailLink2 = page.getByRole('link', {
        name: 'Ver detalle del pedido',
      });
      const detailHref2 = await detailLink2.getAttribute('href');
      if (detailHref2) {
        createdOrderIds.push(detailHref2.replace('/orders/', ''));
      }

      // En SCR-06 de ORD-2 debe aparecer "Entregar carga a moto"
      await detailLink2.click();
      await expect(
        page.getByRole('heading', { name: order2Number }),
      ).toBeVisible();
      await expect(page.getByTestId('detail-load-custody-btn')).toBeVisible();

      // 4) SCR-12: bloque "Pendiente de cargar para pedidos asignados" con faltante neto (+1x, NO +2x)
      await page.goto('/inventory/custody');
      await expect(
        page.getByRole('heading', { name: 'Custodia de Motorizados' }),
      ).toBeVisible();
      const pendingPanel = page.getByTestId('custody-pending-panel-MOT-001');
      await expect(pendingPanel).toBeVisible();
      await expect(pendingPanel).toContainText(
        'Pendiente de cargar para pedidos asignados',
      );
      await expect(pendingPanel).toContainText(order2Number);
      await expect(pendingPanel).toContainText('+1×');
      await assertNoTechnicalJargon(page, 'SCR-12 pendiente de cargar');
      await assertNoHorizontalOverflow(page, 'SCR-12 pendiente 1440x900');
      await maybeScreenshot(page, '07a-scr12-pending-panel-1440.png');

      // Pulsar "Cargar faltante" -> abre modal pre-llenado exactamente con qty=1 (faltante neto)
      await page.getByTestId('custody-card-load-shortfall-MOT-001').click();
      const scr12Dialog = page.locator('dialog[open]');
      await expect(scr12Dialog).toBeVisible();
      await expect(page.getByTestId('custody-load-qty-0')).toHaveValue('1');
      const scr12ProdLabel = await page
        .getByTestId('custody-load-product-0')
        .evaluate((el) => {
          const sel = el as HTMLSelectElement;
          return sel.options[sel.selectedIndex]?.textContent ?? '';
        });
      expect(scr12ProdLabel).toContain('Cilindro TropiGas 25 lb');
      await assertNoTechnicalJargon(page, 'SCR-12 modal pre-llenado');
      await maybeScreenshot(page, '07b-scr12-prefilled-modal-1440.png');

      await page.getByTestId('custody-load-submit-btn').click();
      await expect(scr12Dialog).toHaveCount(0);
      await expect(page.getByTestId('custody-success-banner')).toBeVisible();
      await expect(
        page.getByTestId('custody-covered-badge-MOT-001'),
      ).toContainText('Carga cubierta para pedidos activos');
      await expect(pendingPanel).toHaveCount(0);

      // Verificar cero overflow en 1440, 768 y 375px en SCR-12
      for (const vp of [
        { width: 1440, height: 900, label: '1440x900' },
        { width: 768, height: 1024, label: '768x1024' },
        { width: 375, height: 812, label: '375x812' },
      ]) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(100);
        await assertNoHorizontalOverflow(page, `SCR-12 3A.3 ${vp.label}`);
      }

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      // Liberar capacidad activa de MOT-001 cancelando ORD-1 y ORD-2 en la base E2E aislada
      // para no interferir con orders-dispatch.spec.ts
      if (createdOrderIds.length > 0) {
        const loginRes = await request
          .post(`${API_BASE_URL}/auth/login`, {
            data: { username: 'admin.sutiaba', password: 'CgeAdmin2026!' },
          })
          .catch(() => null);
        if (loginRes && loginRes.status() === 200) {
          const token = (await loginRes.json()).data.accessToken as string;
          for (const oid of createdOrderIds) {
            await request
              .post(`${API_BASE_URL}/orders/${oid}/cancel`, {
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Idempotency-Key': randomUUID(),
                },
                data: {
                  reason: 'Limpieza automática de fixture E2E Ola 3A.3',
                },
              })
              .catch(() => undefined);
          }
        }
      }
    }
  });
});
