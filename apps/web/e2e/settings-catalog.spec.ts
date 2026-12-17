import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_1B2_SCREENSHOT_DIR ?? '';
const RUN = Date.now().toString(36).toUpperCase();

async function maybeScreenshot(page: Page, filename: string): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  await page.screenshot({ path: join(SCREENSHOT_DIR, filename), fullPage: false });
}

async function loginAs(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Usuario o correo electrónico').fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `Overflow horizontal en ${label}: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe('Ola 1B.2 — SCR-17 Configuraciones y SCR-09 Catálogo', () => {
  test('1. GENERAL_ADMIN en /settings: valores reales, comisión, tipo de cambio, umbrales y persistencia', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(
      sidebar.getByRole('link', { name: /Configuraciones/ }).getByText('Ola 1'),
    ).toHaveCount(0);
    await sidebar.getByRole('link', { name: /Configuraciones/ }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(
      page.getByRole('heading', { name: 'Configuraciones del Establecimiento' }),
    ).toBeVisible();

    // Valores reales del seed verificados en la base aislada.
    await expect(page.getByTestId('settings-commission-rate')).toHaveText('10.00 %');
    await expect(page.getByTestId('settings-split-policy')).toContainText(
      'Reparto equitativo',
    );
    await expect(page.getByTestId('settings-commission-weights')).toContainText(
      'Principal 50.00 %',
    );
    await expect(page.getByTestId('settings-commission-weights')).toContainText(
      'Apoyo 50.00 %',
    );
    await expect(page.getByTestId('settings-exchange-rate')).toHaveText('C$ 36.6200');
    await expect(page.getByTestId('settings-threshold-probable')).toHaveText('0.8500');
    await expect(page.getByTestId('settings-threshold-suggested')).toHaveText('0.6000');
    await maybeScreenshot(page, '01-settings-1440.png');

    // Tipo de cambio: rechazo de 0 y registro válido persistente.
    await page.getByRole('button', { name: 'Actualizar tipo de cambio' }).click();
    const exchangeDialog = page.locator('dialog[open]');
    await expect(
      exchangeDialog.getByRole('heading', { name: 'Actualizar tipo de cambio USD → NIO' }),
    ).toBeVisible();
    await exchangeDialog.getByLabel('Tipo de cambio (C$ por USD)').fill('0');
    await expect(
      exchangeDialog.getByRole('button', { name: 'Actualizar tipo de cambio' }),
    ).toBeDisabled();
    await exchangeDialog.getByLabel('Tipo de cambio (C$ por USD)').fill('37.2500');
    await maybeScreenshot(page, '02-settings-exchange-modal.png');
    await exchangeDialog.getByRole('button', { name: 'Actualizar tipo de cambio' }).click();
    await expect(page.getByText(/Nuevo tipo de cambio registrado/i)).toBeVisible();
    await expect(page.getByTestId('settings-exchange-rate')).toHaveText('C$ 37.2500');
    await page.reload();
    await expect(page.getByTestId('settings-exchange-rate')).toHaveText('C$ 37.2500');

    // Comisión: pesos 60/40 y rechazo de suma ≠ 100 %.
    await page.getByRole('button', { name: 'Registrar nueva vigencia' }).click();
    const commissionDialog = page.locator('dialog[open]');
    await expect(
      commissionDialog.getByRole('heading', {
        name: 'Registrar nueva vigencia de comisión',
      }),
    ).toBeVisible();
    await commissionDialog.getByLabel('Tasa de comisión (%)').fill('12');
    await commissionDialog.getByLabel('Reparto principal (%)').fill('60');
    await commissionDialog.getByLabel('Reparto apoyo (%)').fill('40');
    await expect(commissionDialog.getByText('100 %', { exact: true })).toBeVisible();
    await commissionDialog.getByRole('button', { name: 'Registrar vigencia' }).click();
    await expect(page.getByText(/Nueva vigencia de comisión registrada/i)).toBeVisible();
    await expect(page.getByTestId('settings-commission-rate')).toHaveText('12.00 %');
    await expect(page.getByTestId('settings-split-policy')).toContainText(
      'Reparto ponderado',
    );
    await expect(page.getByTestId('settings-commission-weights')).toContainText(
      'Principal 60.00 %',
    );
    await expect(page.getByTestId('settings-commission-weights')).toContainText(
      'Apoyo 40.00 %',
    );
    await page.reload();
    await expect(page.getByTestId('settings-commission-rate')).toHaveText('12.00 %');
    await expect(page.getByTestId('settings-commission-weights')).toContainText(
      'Principal 60.00 %',
    );

    await page.getByRole('button', { name: 'Registrar nueva vigencia' }).click();
    const invalidCommissionDialog = page.locator('dialog[open]');
    await invalidCommissionDialog.getByLabel('Reparto principal (%)').fill('70');
    await invalidCommissionDialog.getByLabel('Reparto apoyo (%)').fill('20');
    await expect(invalidCommissionDialog.getByText('90 %', { exact: true })).toBeVisible();
    await expect(
      invalidCommissionDialog.getByRole('button', { name: 'Registrar vigencia' }),
    ).toBeDisabled();
    await invalidCommissionDialog.getByRole('button', { name: 'Cancelar' }).click();

    // Umbrales: actualización válida y rechazo de orden inválido.
    await page.getByRole('button', { name: 'Editar umbrales' }).click();
    const thresholdsDialog = page.locator('dialog[open]');
    await expect(
      thresholdsDialog.getByRole('heading', { name: 'Confirmar umbrales de coincidencia' }),
    ).toBeVisible();
    await thresholdsDialog.getByLabel('Umbral probable').fill('0.9000');
    await thresholdsDialog.getByLabel('Umbral sugerida').fill('0.7000');
    await thresholdsDialog.getByRole('button', { name: 'Confirmar y guardar' }).click();
    await expect(page.getByText(/Umbrales actualizados/i)).toBeVisible();
    await expect(page.getByTestId('settings-threshold-probable')).toHaveText('0.9000');
    await expect(page.getByTestId('settings-threshold-suggested')).toHaveText('0.7000');
    await page.reload();
    await expect(page.getByTestId('settings-threshold-probable')).toHaveText('0.9000');

    await page.getByRole('button', { name: 'Editar umbrales' }).click();
    const invalidThresholdsDialog = page.locator('dialog[open]');
    await invalidThresholdsDialog.getByLabel('Umbral probable').fill('0.9000');
    await invalidThresholdsDialog.getByLabel('Umbral sugerida').fill('0.9500');
    await expect(
      invalidThresholdsDialog.getByRole('button', { name: 'Confirmar y guardar' }),
    ).toBeDisabled();
    await invalidThresholdsDialog.getByRole('button', { name: 'Cancelar' }).click();

    // Historial de vigencias.
    await page.getByText(/Historial de vigencias/).click();
    const commissionBlock = page.locator(
      'section[aria-labelledby="settings-commission-heading"]',
    );
    await expect(commissionBlock.getByRole('table')).toBeVisible();
    await expect(commissionBlock.getByText('Activa').first()).toBeVisible();
    await maybeScreenshot(page, '03-settings-history-1440.png');
  });

  test('2. GENERAL_ADMIN en /catalog: lectura real, chips, búsqueda, filtros, acciones y resiliencia', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(
      sidebar.getByRole('link', { name: /Catálogo y Precios/ }).getByText('Ola 1'),
    ).toHaveCount(0);
    await sidebar.getByRole('link', { name: /Catálogo y Precios/ }).click();
    await expect(page).toHaveURL(/\/catalog$/);
    await expect(page.getByRole('heading', { name: 'Catálogo y Precios' })).toBeVisible();
    await expect(
      page.getByRole('tab', { name: 'Productos y Precios' }),
    ).toHaveAttribute('aria-selected', 'true');

    const table = page.getByRole('table', { name: /Productos del catálogo/ });
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();
    await expect(table.locator('.cge-cylinder-chip').first()).toBeVisible();
    await expect(table.getByText('TropiGas · 25 lb').first()).toBeVisible();
    // Formato NIO con separador de miles (coma) y 2 decimales.
    await expect(table.getByText('C$ 2,100.00').first()).toBeVisible();
    await expect(table.getByText('C$ 4,800.00').first()).toBeVisible();

    // Acciones visibles sin recorte en 1440 (primera fila de la tabla).
    await expect(table.getByRole('button', { name: /^Editar / }).first()).toBeInViewport();
    await expect(table.getByRole('button', { name: /^Precios de / }).first()).toBeInViewport();
    await expect(
      table.getByRole('button', { name: /^(Desactivar|Reactivar) / }).first(),
    ).toBeInViewport();
    await maybeScreenshot(page, '04-catalog-1440.png');

    // Búsqueda server-side.
    const search = page.getByRole('searchbox', { name: 'Buscar productos' });
    await search.fill('GAS-GZ-25');
    await expect(table.getByText('Cilindro Gas Z 25 lb')).toBeVisible();
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();

    // Filtros.
    await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Cilindro de Gas' });
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();
    await expect(table.getByText('Garrafón de Agua 20 L')).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();

    await page.getByLabel('Filtrar por comisionable').selectOption('yes');
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();
    await expect(table.getByText('Válvula estándar para cilindro')).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();

    // Respuesta lenta anterior no sobrescribe la búsqueda reciente.
    await page.route('**/api/v1/catalog/products*', async (route) => {
      if (route.request().url().includes('search=TropiGas')) {
        await new Promise((resolve) => setTimeout(resolve, 700));
      }
      await route.continue();
    });
    await search.fill('TropiGas');
    await page.waitForTimeout(450);
    await search.fill('GAS-GZ-25');
    await page.waitForTimeout(900);
    await expect(table.getByText('Cilindro Gas Z 25 lb')).toBeVisible();
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toHaveCount(0);
    await page.unroute('**/api/v1/catalog/products*');
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    // Espera a que el debounce de búsqueda y la recarga de filtros se estabilicen
    // antes de iniciar la ventana de error 429, para que el snapshot stale contenga
    // la lista completa y no el resultado de la búsqueda anterior.
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();

    // 429 + Retry-After → Stale Data con mutaciones bloqueadas.
    // Se falla toda lectura mientras `failRequests` esté activo para evitar que un
    // refetch de debounce posterior limpie el estado stale de forma no determinista.
    let failRequests = true;
    await page.route('**/api/v1/catalog/products*', async (route) => {
      if (route.request().method() === 'GET' && failRequests) {
        await route.fulfill({
          status: 429,
          headers: {
            'Content-Type': 'application/json',
            'Retry-After': '45',
            'Access-Control-Allow-Origin':
              route.request().headers()['origin'] ?? 'http://localhost:3000',
            'Access-Control-Allow-Credentials': 'true',
            'Access-Control-Expose-Headers': 'Retry-After',
          },
          body: JSON.stringify({
            statusCode: 429,
            errorCode: 'TOO_MANY_REQUESTS',
            message: 'Too many requests',
            details: [],
            timestamp: new Date().toISOString(),
            requestId: 'req_test_429',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByLabel('Filtrar por estado').selectOption('active');
    const staleBanner = page.getByTestId('stale-data-banner');
    await expect(staleBanner).toBeVisible();
    await expect(staleBanner).toContainText(
      'No fue posible actualizar la información. Estás viendo los últimos datos cargados.',
    );
    await expect(staleBanner).toContainText('45 segundos');
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nuevo producto' })).toBeDisabled();
    await expect(
      table.getByRole('button', { name: 'Editar Cilindro TropiGas 25 lb' }),
    ).toBeDisabled();
    await maybeScreenshot(page, '05-catalog-stale-429.png');

    failRequests = false;
    await staleBanner.getByRole('button', { name: 'Reintentar' }).click();
    await expect(staleBanner).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Nuevo producto' })).toBeEnabled();
    await page.unroute('**/api/v1/catalog/products*');
  });

  test('3. Catálogo: marca con chip, categoría, tamaño, producto, precios, guard EXCHANGE y bajas lógicas', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/catalog');
    await expect(page.getByRole('heading', { name: 'Catálogo y Precios' })).toBeVisible();

    // Marca con color y vista previa del chip.
    await page.getByRole('tab', { name: 'Marcas' }).click();
    await page.getByRole('button', { name: 'Nueva marca' }).click();
    const brandDialog = page.locator('dialog[open]');
    await brandDialog.getByLabel('Nombre de la marca').fill(`Marca E2E ${RUN}`);
    await brandDialog.getByLabel('Código').fill(`BRD${RUN}`);
    await brandDialog.getByLabel('HEX (#RRGGBB)').fill('#7C3AED');
    await expect(brandDialog.getByText(`Marca E2E ${RUN} · 25 lb`)).toBeVisible();
    await maybeScreenshot(page, '06-brand-modal.png');
    await brandDialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Marca creada.')).toBeVisible();
    await expect(page.getByText(`Marca E2E ${RUN}`)).toBeVisible();

    // Categoría y conflicto 409.
    await page.getByRole('tab', { name: 'Categorías' }).click();
    await page.getByRole('button', { name: 'Nueva categoría' }).click();
    const categoryDialog = page.locator('dialog[open]');
    await categoryDialog.getByLabel('Nombre de la categoría').fill(`Categoría E2E ${RUN}`);
    await categoryDialog.getByLabel('Código').fill(`CAT${RUN}`);
    await categoryDialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Categoría creada.')).toBeVisible();

    await page.getByRole('button', { name: 'Nueva categoría' }).click();
    const duplicateDialog = page.locator('dialog[open]');
    await duplicateDialog.getByLabel('Nombre de la categoría').fill(`Duplicada ${RUN}`);
    await duplicateDialog.getByLabel('Código').fill(`CAT${RUN}`);
    await duplicateDialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(
      duplicateDialog.getByText(/Ya existe una categoría con ese código/i),
    ).toBeVisible();
    await duplicateDialog.getByRole('button', { name: 'Cancelar' }).click();

    // Tamaño.
    await page.getByRole('tab', { name: 'Tamaños' }).click();
    await page.getByRole('button', { name: 'Nuevo tamaño' }).click();
    const sizeDialog = page.locator('dialog[open]');
    await sizeDialog.getByLabel('Etiqueta / presentación').fill(`25 lb E2E ${RUN}`);
    await sizeDialog.getByLabel('Capacidad').fill('25');
    await sizeDialog.getByLabel('Unidad').fill('LB');
    await sizeDialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Tamaño creado.')).toBeVisible();

    // Producto comisionable con retorno de vacío.
    await page.getByRole('tab', { name: 'Productos y Precios' }).click();
    await page.getByRole('button', { name: 'Nuevo producto' }).click();
    const productDialog = page.locator('dialog[open]');
    await productDialog.getByLabel('Nombre').fill(`Cilindro E2E ${RUN}`);
    await productDialog.getByLabel('SKU').fill(`SKU-${RUN}`);
    await productDialog.getByLabel('Categoría').selectOption({ label: `Categoría E2E ${RUN}` });
    await productDialog.getByLabel('Marca').selectOption({ label: `Marca E2E ${RUN}` });
    await productDialog.getByLabel('Tamaño').selectOption({ label: `25 lb E2E ${RUN}` });
    await productDialog.getByLabel('Comisionable').check();
    await productDialog.getByLabel('Rastrea retorno de vacío').check();
    await productDialog.getByLabel('Consume capacidad de moto').check();
    await maybeScreenshot(page, '07-product-modal.png');
    await productDialog.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.getByText('Producto creado.')).toBeVisible();

    const table = page.getByRole('table', { name: /Productos del catálogo/ });
    await expect(table.getByText(`Cilindro E2E ${RUN}`)).toBeVisible();

    // Precios EXCHANGE y STANDARD con historial.
    await table.getByRole('button', { name: `Precios de Cilindro E2E ${RUN}` }).click();
    const priceDialog = page.locator('dialog[open]');
    await expect(priceDialog.getByLabel('Modalidad')).toHaveValue('EXCHANGE');
    await priceDialog.getByLabel('Nuevo precio (C$)').fill('500.00');
    await maybeScreenshot(page, '08-price-modal.png');
    await priceDialog.getByRole('button', { name: 'Fijar precio' }).click();
    await expect(priceDialog.getByTestId('price-saved-notice')).toContainText(
      'Precio de intercambio actualizado',
    );
    await expect(priceDialog.getByText('C$ 500.00').first()).toBeVisible();
    await priceDialog.getByLabel('Modalidad').selectOption('STANDARD');
    await priceDialog.getByLabel('Nuevo precio (C$)').fill('480.00');
    await priceDialog.getByRole('button', { name: 'Fijar precio' }).click();
    await expect(priceDialog.getByTestId('price-saved-notice')).toContainText(
      'Precio de estándar actualizado',
    );
    await priceDialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

    // Guard EXCHANGE en producto sin retorno de vacío.
    await page.getByRole('button', { name: 'Nuevo producto' }).click();
    const noReturnDialog = page.locator('dialog[open]');
    await noReturnDialog.getByLabel('Nombre').fill(`Cilindro sin retorno ${RUN}`);
    await noReturnDialog.getByLabel('SKU').fill(`SKU-NR-${RUN}`);
    await noReturnDialog.getByLabel('Categoría').selectOption({
      label: `Categoría E2E ${RUN}`,
    });
    await noReturnDialog.getByRole('button', { name: 'Guardar producto' }).click();
    await expect(page.getByText('Producto creado.')).toBeVisible();

    await table
      .getByRole('button', { name: `Precios de Cilindro sin retorno ${RUN}` })
      .click();
    const guardDialog = page.locator('dialog[open]');
    await expect(guardDialog.getByLabel('Modalidad')).toHaveValue('STANDARD');
    await expect(guardDialog.locator('option[value="EXCHANGE"]')).toBeDisabled();
    await expect(guardDialog.getByText(/no rastrea retorno de envase vacío/i)).toBeVisible();
    await guardDialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

    // Baja y reactivación lógica, sin borrado físico.
    await table.getByRole('button', { name: `Desactivar Cilindro E2E ${RUN}` }).click();
    const deactivateDialog = page.locator('dialog[open]');
    await deactivateDialog.getByRole('button', { name: 'Desactivar' }).click();
    await expect(page.getByText(`Producto Cilindro E2E ${RUN} desactivado.`)).toBeVisible();
    await expect(table.getByText('Inactivo').first()).toBeVisible();

    await table.getByRole('button', { name: `Reactivar Cilindro E2E ${RUN}` }).click();
    const reactivateDialog = page.locator('dialog[open]');
    await reactivateDialog.getByRole('button', { name: 'Reactivar' }).click();
    await expect(page.getByText(`Producto Cilindro E2E ${RUN} reactivado.`)).toBeVisible();
    await expect(page.getByRole('button', { name: /Eliminar|Borrar|Basurero/i })).toHaveCount(0);
  });

  test('4. RBAC: ACCOUNTING recibe 403 sin consultar API y DRIVER es redirigido', async ({ page }) => {
    const settingsCalls: string[] = [];
    const catalogCalls: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/settings')) settingsCalls.push(req.url());
      if (req.url().includes('/api/v1/catalog')) catalogCalls.push(req.url());
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/settings');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Configuraciones del Establecimiento' }),
    ).toHaveCount(0);
    expect(settingsCalls).toHaveLength(0);

    await page.goto('/catalog');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Catálogo y Precios' })).toHaveCount(0);
    expect(catalogCalls).toHaveLength(0);

    await page.context().clearCookies();
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/driver$/);
    await page.goto('/catalog');
    await expect(page).toHaveURL(/\/driver$/);
  });

  test('5. Responsive: /settings y /catalog sin overflow en los 6 viewports y acciones accesibles', async ({
    page,
  }) => {
    const viewports = [
      { width: 1440, height: 900, tag: '1440x900' },
      { width: 1366, height: 768, tag: '1366x768' },
      { width: 1024, height: 768, tag: '1024x768' },
      { width: 768, height: 1024, tag: '768x1024' },
      { width: 390, height: 844, tag: '390x844' },
      { width: 375, height: 812, tag: '375x812' },
    ];

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/settings');
    await expect(
      page.getByRole('heading', { name: 'Configuraciones del Establecimiento' }),
    ).toBeVisible();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(180);
      await assertNoHorizontalOverflow(page, `/settings @ ${vp.tag}`);
      await maybeScreenshot(page, `vp-settings-${vp.tag}.png`);
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/catalog');
    const table = page.getByRole('table', { name: /Productos del catálogo/ });
    await expect(table.getByText('Cilindro TropiGas 25 lb')).toBeVisible();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(180);
      await assertNoHorizontalOverflow(page, `/catalog @ ${vp.tag}`);
      if (vp.width >= 768) {
        await expect(
          table.getByRole('button', { name: /^Editar / }).first(),
        ).toBeInViewport();
        await expect(
          table.getByRole('button', { name: /^Precios de / }).first(),
        ).toBeInViewport();
        await expect(
          table.getByRole('button', { name: /^(Desactivar|Reactivar) / }).first(),
        ).toBeInViewport();
      }
      await maybeScreenshot(page, `vp-catalog-${vp.tag}.png`);
    }
  });
});