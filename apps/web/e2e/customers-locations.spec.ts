import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_2A_SCREENSHOT_DIR ?? '';
const RUN = Date.now().toString(36).toUpperCase();
const PHONE_TAIL = String(Date.now()).slice(-4);
const SHARED_PHONE = `8841-${PHONE_TAIL}`;
const SECOND_PHONE = `8842-${PHONE_TAIL}`;
const ACCOUNTING_PHONE = `8843-${PHONE_TAIL}`;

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

test.describe('Ola 2A — SCR-07 Clientes y SCR-08 Ubicaciones (PROP-OQ-006)', () => {
  test.describe.configure({ mode: 'serial' });

  const nbName = `Barrio E2E ${RUN}`;
  const locPrimaryBase = `De la Iglesia San Juan ${RUN} 2 cuadras al oeste`;
  const locPrimaryCardinalDup = `De la Iglesia San Juan ${RUN} 2 cdra abajo`;
  const locPrimaryTarget = `Del Parque Zaragoza ${RUN} 3 cuadras arriba`;
  const custAName = `Elena Morales ${RUN}`;
  const custBName = `Carlos Morales Familiar ${RUN}`;

  test('1. GENERAL_ADMIN en /locations: barrios, dirección+referencias, POSIBLE_DUPLICADO manual y asistente cardinal', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      // El paso 3 dispara intencionalmente un HTTP 409 POSSIBLE_DUPLICADO que el navegador registra en consola
      if (msg.type() === 'error' && !msg.text().includes('409 (Conflict)')) {
        consoleErrors.push(msg.text());
      }
    });

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(
      sidebar.getByRole('link', { name: /Ubicaciones/ }).getByText('Ola 2'),
    ).toHaveCount(0);
    await sidebar.getByRole('link', { name: /Ubicaciones/ }).click();
    await expect(page).toHaveURL(/\/locations$/);
    await expect(
      page.getByRole('heading', { name: 'Gestión de Ubicaciones' }),
    ).toBeVisible();

    // No deben existir controles fuera de alcance (impresión individual / etiquetas / exportar)
    await expect(page.getByRole('button', { name: /Imprimir/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Exportar/i })).toHaveCount(0);

    // 1) Tab Catálogo de Barrios (exclusivo Admin): alta de nuevo barrio
    await page.getByRole('tab', { name: /Catálogo de Barrios/ }).click();
    await page.getByRole('button', { name: 'Nuevo barrio' }).click();
    const nbDialog = page.locator('dialog[open]');
    await nbDialog.getByLabel(/Nombre del barrio/).fill(nbName);
    await nbDialog.getByLabel(/Alias de búsqueda/).fill(`Sector ${RUN}, Reparto ${RUN}`);
    await nbDialog.getByRole('button', { name: 'Crear barrio' }).click();
    await expect(page.getByText(new RegExp(`Barrio "${nbName}" registrado`))).toBeVisible();
    await expect(page.getByText(nbName, { exact: true })).toBeVisible();

    // 2) Volver a Ubicaciones y crear ubicación base (dirección principal + referencias separadas)
    await page.getByRole('tab', { name: /^Ubicaciones/ }).click();
    await page.getByRole('button', { name: 'Nueva ubicación' }).click();
    const locDialog = page.locator('dialog[open]');
    await locDialog.getByLabel(/Barrio \/ Sector/).selectOption({ label: `${nbName} (León)` });
    await locDialog.getByLabel(/Dirección principal/).fill(locPrimaryBase);
    await locDialog.getByLabel(/Referencias adicionales/).fill('Portón azul, frente a pulpería');
    await locDialog.getByRole('button', { name: 'Crear ubicación' }).click();
    await expect(page.getByText(/registrada correctamente/i)).toBeVisible();
    await expect(page.getByRole('table').getByText(locPrimaryBase)).toBeVisible();
    await expect(page.getByRole('table').getByText('Portón azul, frente a pulpería')).toBeVisible();

    // 3) Crear ubicación equivalente con diccionario cardinal ("2 cdra abajo") -> 409 POSIBLE_DUPLICADO + confirmación manual
    await page.getByRole('button', { name: 'Nueva ubicación' }).click();
    const dupDialog = page.locator('dialog[open]');
    await dupDialog.getByLabel(/Barrio \/ Sector/).selectOption({ label: `${nbName} (León)` });
    await dupDialog.getByLabel(/Dirección principal/).fill(locPrimaryCardinalDup);
    await dupDialog.getByLabel(/Referencias adicionales/).fill('Casa contigua portón café');
    await dupDialog.getByRole('button', { name: 'Crear ubicación' }).click();

    await expect(dupDialog.getByTestId('possible-duplicate-alert')).toBeVisible();
    await expect(dupDialog.getByText(/Posible duplicado detectado/i)).toBeVisible();
    await dupDialog.getByRole('checkbox').check();
    await dupDialog.getByRole('button', { name: 'Confirmar y crear ubicación' }).click();
    await expect(page.getByRole('table').getByText(locPrimaryCardinalDup)).toBeVisible();

    // 4) Crear tercera ubicación destino distinta para posterior fusión
    await page.getByRole('button', { name: 'Nueva ubicación' }).click();
    const targetDialog = page.locator('dialog[open]');
    await targetDialog.getByLabel(/Barrio \/ Sector/).selectOption({ label: `${nbName} (León)` });
    await targetDialog.getByLabel(/Dirección principal/).fill(locPrimaryTarget);
    await targetDialog.getByLabel(/Referencias adicionales/).fill('Casa esquinera verde');
    await targetDialog.getByRole('button', { name: 'Crear ubicación' }).click();
    await expect(page.getByRole('table').getByText(locPrimaryTarget)).toBeVisible();

    await assertNoHorizontalOverflow(page, 'SCR-08 Desktop 1440');
    await maybeScreenshot(page, '01-locations-1440.png');

    // 5) Asistente de coincidencias (PROP-OQ-006): buscar con "abajo" y validar coincidencia EXACTA
    await page.getByRole('tab', { name: /Asistente de coincidencias/ }).click();
    await page.locator('#match-primary').fill(locPrimaryCardinalDup);
    await page.getByRole('button', { name: 'Buscar coincidencias' }).click();

    const resultsPanel = page.getByTestId('match-results-panel');
    await expect(resultsPanel.getByText('EXACTA').first()).toBeVisible();
    await expect(resultsPanel.getByText(/Umbrales activos: Probable ≥ 0\.8500/)).toBeVisible();
    await expect(resultsPanel.getByText(locPrimaryBase)).toBeVisible();
    await maybeScreenshot(page, '02-locations-match-1440.png');

    // 6) Responsive Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'SCR-08 Tablet 768');
    await maybeScreenshot(page, '06-locations-768.png');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. GENERAL_ADMIN en /customers y fusión en /locations: N:M, teléfono compartido, fusión controlada y desactivación lógica', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    page.on('console', (msg) => {
      // El paso 3 dispara intencionalmente un HTTP 409 POSSIBLE_DUPLICADO que el navegador registra en consola
      if (msg.type() === 'error' && !msg.text().includes('409 (Conflict)')) {
        consoleErrors.push(msg.text());
      }
    });

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(
      sidebar.getByRole('link', { name: /Clientes/ }).getByText('Ola 2'),
    ).toHaveCount(0);
    await sidebar.getByRole('link', { name: /Clientes/ }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(
      page.getByRole('heading', { name: 'Directorio de Clientes' }),
    ).toBeVisible();

    // Cero botones de exportación masiva ni borrado físico en SCR-07
    await expect(page.getByRole('button', { name: /Exportar/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Eliminar/i })).toHaveCount(0);

    // 1) Alta Cliente A con teléfono +505 y ubicación asociada (locPrimaryCardinalDup)
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const custADialog = page.locator('dialog[open]');
    await custADialog.getByLabel(/Nombre completo/).fill(custAName);
    await custADialog.getByLabel('Teléfono #1', { exact: true }).fill(`+505 ${SHARED_PHONE}`);
    await custADialog.getByRole('button', { name: 'Agregar teléfono' }).click();
    await custADialog.getByLabel('Teléfono #2', { exact: true }).fill(SECOND_PHONE);
    await custADialog.getByRole('button', { name: 'Asociar ubicación' }).click();

    const locSelectA = custADialog.getByLabel('Ubicación #1');
    const dupOptValue = await locSelectA
      .locator('option', { hasText: locPrimaryCardinalDup })
      .first()
      .getAttribute('value');
    expect(dupOptValue).toBeTruthy();
    await locSelectA.selectOption(dupOptValue!);
    await custADialog.getByLabel('Alias operativo (opcional)').fill('Casa Principal');
    await custADialog.getByRole('button', { name: 'Registrar cliente' }).click();
    await expect(page.getByRole('table').getByText(custAName)).toBeVisible();

    // 2) Alta Cliente B compartiendo el mismo teléfono -> advertencia sin bloqueo ni auto-fusión
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const custBDialog = page.locator('dialog[open]');
    await custBDialog.getByLabel(/Nombre completo/).fill(custBName);
    await custBDialog.getByLabel('Teléfono #1', { exact: true }).fill(SHARED_PHONE);
    await custBDialog.getByRole('button', { name: 'Registrar cliente' }).click();

    await expect(page.getByTestId('shared-phone-warning-banner')).toBeVisible();
    await expect(page.getByTestId('shared-phone-warning-banner')).toContainText(
      SHARED_PHONE,
    );
    await expect(page.getByRole('table').getByText(custBName)).toBeVisible();

    // 3) Detalle de Cliente A muestra dirección y referencias separadas
    const rowA = page.locator('tr', { hasText: custAName });
    await rowA.getByRole('button', { name: 'Ver' }).click();
    const detailDialog = page.locator('dialog[open]');
    await expect(detailDialog.getByText(locPrimaryCardinalDup)).toBeVisible();
    await expect(detailDialog.getByText('Casa contigua portón café')).toBeVisible();
    await detailDialog.getByRole('button', { name: 'Cerrar ventana' }).click();

    await assertNoHorizontalOverflow(page, 'SCR-07 Desktop 1440');
    await maybeScreenshot(page, '03-customers-1440.png');

    // 4) Responsive Tablet 768x1024 en /customers
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'SCR-07 Tablet 768');
    await maybeScreenshot(page, '05-customers-768.png');

    // 5) Volver a Desktop y ejecutar Fusión Controlada en /locations (locPrimaryCardinalDup -> locPrimaryTarget)
    await page.setViewportSize({ width: 1440, height: 900 });
    await sidebar.getByRole('link', { name: /Ubicaciones/ }).click();
    await expect(page).toHaveURL(/\/locations$/);
    await page.getByRole('button', { name: 'Fusionar ubicaciones' }).click();

    const mergeDialog = page.locator('dialog[open]');
    const srcSelect = mergeDialog.getByLabel(/Ubicación origen/);
    const tgtSelect = mergeDialog.getByLabel(/Ubicación destino/);

    const srcVal = await srcSelect
      .locator('option', { hasText: locPrimaryCardinalDup })
      .first()
      .getAttribute('value');
    const tgtVal = await tgtSelect
      .locator('option', { hasText: locPrimaryTarget })
      .first()
      .getAttribute('value');
    expect(srcVal).toBeTruthy();
    expect(tgtVal).toBeTruthy();

    await srcSelect.selectOption(srcVal!);
    await tgtSelect.selectOption(tgtVal!);
    await expect(mergeDialog.getByTestId('merge-comparison-grid')).toBeVisible();
    await mergeDialog
      .getByLabel(/Motivo de auditoría/)
      .fill('Consolidación verificada E2E de domicilio duplicado');
    await mergeDialog.getByRole('checkbox').check();
    await maybeScreenshot(page, '04-merge-modal-1440.png');
    await mergeDialog.getByRole('button', { name: 'Ejecutar fusión irreversible' }).click();

    await expect(page.getByText(/Fusión completada:/i)).toBeVisible();
    const mergedRow = page.locator('tr', { hasText: locPrimaryCardinalDup });
    await expect(mergedRow.getByText('Fusionada')).toBeVisible();

    // 6) Desactivación lógica de Cliente A desde /customers
    await sidebar.getByRole('link', { name: /Clientes/ }).click();
    await expect(page).toHaveURL(/\/customers$/);
    const rowADeact = page.locator('tr', { hasText: custAName });
    await rowADeact.getByRole('button', { name: 'Desactivar' }).click();
    const deactDialog = page.locator('dialog[open]');
    await deactDialog.getByRole('button', { name: 'Desactivar cliente' }).click();
    await expect(page.getByText(/desactivado lógicamente/i)).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('3. ACCOUNTING: puede operar clientes y ubicaciones, pero NO ve Desactivar, Fusionar ni Catálogo de Barrios', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await sidebar.getByRole('link', { name: /Clientes/ }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(page.getByRole('button', { name: 'Nuevo cliente' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Desactivar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Exportar/i })).toHaveCount(0);

    // ACCOUNTING registra cliente permitido
    const acctCustomerName = `Cliente Contabilidad ${RUN}`;
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel(/Nombre completo/).fill(acctCustomerName);
    await dialog.getByLabel('Teléfono #1', { exact: true }).fill(ACCOUNTING_PHONE);
    await dialog.getByRole('button', { name: 'Registrar cliente' }).click();
    await expect(page.getByRole('table').getByText(acctCustomerName)).toBeVisible();

    // En /locations: permitido ver y crear, prohibido Fusionar y Catálogo de Barrios
    await sidebar.getByRole('link', { name: /Ubicaciones/ }).click();
    await expect(page).toHaveURL(/\/locations$/);
    await expect(page.getByRole('button', { name: 'Nueva ubicación' })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Asistente de coincidencias/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Fusionar/i })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Catálogo de Barrios/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Imprimir/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(page, 'SCR-08 ACCOUNTING 1440');
  });

  test('4. DRIVER no puede acceder a /customers ni /locations (redirige a /driver)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);

    await page.goto('/customers');
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.locator('#cge-backoffice-sidebar')).toHaveCount(0);

    await page.goto('/locations');
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.locator('#cge-backoffice-sidebar')).toHaveCount(0);
  });

  test('5. Blindaje global de ModalDialog (sin cierre en backdrop + cambios sin guardar) y copy operativo limpio', async ({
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

    const sidebar = page.locator('#cge-backoffice-sidebar');

    // A) /customers: copy operativo sin jerga técnica + protección de modal
    await sidebar.getByRole('link', { name: /Clientes/ }).click();
    await expect(page).toHaveURL(/\/customers$/);
    await expect(
      page.getByRole('columnheader', { name: /Ubicaciones asociadas/i }),
    ).toBeVisible();
    const customersBody = await page.locator('main').innerText();
    expect(customersBody).not.toMatch(/PROP-OQ-|RNF-|DEC-|N:M|\bMERGED\b|tracksEmptyReturn/);

    // 1) Sin cambios: Cancelar cierra de inmediato sin confirmación
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const cleanDialog = page.locator('dialog[open]');
    await expect(cleanDialog).toBeVisible();
    await cleanDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // 2) Con datos escritos: clic en backdrop NO cierra y conserva el texto
    await page.getByRole('button', { name: 'Nuevo cliente' }).click();
    const custDialog = page.locator('dialog[open]');
    const draftName = 'Cliente Borrador Protegido';
    await custDialog.getByLabel(/Nombre completo/).fill(draftName);
    await page.mouse.click(12, 12);
    await expect(custDialog).toBeVisible();
    await expect(custDialog.getByLabel(/Nombre completo/)).toHaveValue(draftName);
    await expect(custDialog.getByTestId('modal-unsaved-confirm')).toHaveCount(0);

    // 3) Clic en X con cambios muestra confirmación y "Seguir editando" conserva el formulario
    await custDialog.getByRole('button', { name: 'Cerrar ventana' }).click();
    const confirmBar = custDialog.getByTestId('modal-unsaved-confirm');
    await expect(confirmBar).toBeVisible();
    await expect(confirmBar).toContainText(
      'Tienes cambios sin guardar. ¿Deseas salir y descartarlos?',
    );
    const keepBtn = confirmBar.getByRole('button', { name: 'Seguir editando' });
    await expect(keepBtn).toBeFocused();
    await keepBtn.click();
    await expect(confirmBar).toHaveCount(0);
    await expect(custDialog).toBeVisible();
    await expect(custDialog.getByLabel(/Nombre completo/)).toHaveValue(draftName);

    // 4) Escape repetido con cambios tampoco descarta silenciosamente
    await page.keyboard.press('Escape');
    await expect(confirmBar).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(custDialog).toBeVisible();
    await expect(custDialog.getByLabel(/Nombre completo/)).toHaveValue(draftName);

    // 5) "Descartar y salir" cierra limpiamente
    await confirmBar.getByRole('button', { name: 'Descartar y salir' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // B) /locations: copy operativo limpio + backdrop y confirmación en Nueva ubicación
    await sidebar.getByRole('link', { name: /Ubicaciones/ }).click();
    await expect(page).toHaveURL(/\/locations$/);
    const locationsBody = await page.locator('main').innerText();
    expect(locationsBody).not.toMatch(/PROP-OQ-|RNF-|DEC-|N:M|\bMERGED\b|tracksEmptyReturn/);

    await page.getByRole('button', { name: 'Nueva ubicación' }).click();
    const locDialog = page.locator('dialog[open]');
    const locDialogText = await locDialog.innerText();
    expect(locDialogText).not.toMatch(/RNF-|PROP-OQ-|N:M|\bMERGED\b/);
    const draftAddress = 'De la esquina del mercado 1 cuadra al norte';
    await locDialog.getByLabel(/Dirección principal/).fill(draftAddress);
    await page.mouse.click(12, 12);
    await expect(locDialog).toBeVisible();
    await expect(locDialog.getByLabel(/Dirección principal/)).toHaveValue(draftAddress);

    await locDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(locDialog.getByTestId('modal-unsaved-confirm')).toBeVisible();
    await locDialog.getByRole('button', { name: 'Descartar y salir' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // Verificar modal de Fusión sin jerga técnica (N:M / MERGED)
    await page.getByRole('button', { name: 'Fusionar ubicaciones' }).click();
    const mergeDialog = page.locator('dialog[open]');
    const mergeText = await mergeDialog.innerText();
    expect(mergeText).not.toMatch(/PROP-OQ-|RNF-|N:M|\bMERGED\b/);
    await mergeDialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
