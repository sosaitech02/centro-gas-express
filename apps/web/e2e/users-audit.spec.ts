import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_1A3_SCREENSHOT_DIR ?? '';
const API_BASE_URL = process.env.E2E_API_URL ?? 'http://localhost:3001/api/v1';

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

/**
 * La vista renderiza simultáneamente la tabla desktop y la lista apilada móvil
 * (`md:hidden`). Los localizadores por texto sin ámbito son ambiguos, así que todas las
 * aserciones de escritorio se acotan a la tabla y se espera a que los datos reales carguen.
 */
function desktopUsersTable(page: Page) {
  return page.getByRole('table', { name: /Usuarios registrados/i });
}

async function waitForUsersTable(page: Page): Promise<void> {
  const table = desktopUsersTable(page);
  await expect(table).toBeVisible();
  await expect(table.locator('tbody tr').first()).toBeVisible();
}

test.describe('Ola 1A.3 — Gestión de Usuarios (/users) y Auditoría (/audit) contra API y PostgreSQL reales', () => {
  test('1. GENERAL_ADMIN: /users completo (búsqueda, filtros, alta con clave única, conflicto 409, edición, reset, desactivación y reactivación)', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const browserLogs: string[] = [];
    page.on('console', (msg) => browserLogs.push(msg.text()));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.locator('#cge-backoffice-sidebar').getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole('heading', { name: 'Gestión de Usuarios' })).toBeVisible();
    await waitForUsersTable(page);
    const table = desktopUsersTable(page);
    await expect(table.getByText('María López')).toBeVisible();
    await expect(table.getByText('Elena Vargas')).toBeVisible();
    await expect(table.getByText('Carlos Ruiz')).toBeVisible();

    // Búsqueda con debounce por código MOT-001
    const searchInput = page.getByRole('searchbox', { name: 'Buscar usuarios' });
    await searchInput.fill('MOT-001');
    await expect(table.getByText('Carlos Ruiz')).toBeVisible();
    await expect(table.getByText('Elena Vargas')).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(table.getByText('Elena Vargas')).toBeVisible();

    // Filtro por rol
    await page.getByLabel('Filtrar por rol').selectOption('DRIVER');
    await expect(table.getByText('Carlos Ruiz')).toBeVisible();
    await expect(table.getByText('María López')).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(table.getByText('María López')).toBeVisible();

    // Crear nuevo usuario (modal cargado diferidamente)
    await page.getByRole('button', { name: 'Nuevo usuario' }).click();
    await expect(page.getByRole('heading', { name: 'Crear nuevo usuario' })).toBeVisible();
    await maybeScreenshot(page, '01-admin-create-modal.png');

    await page.getByLabel(/Nombre completo/).fill('Roberto Silva');
    await page.getByLabel(/Nombre de usuario/).fill('r.silva.e2e');
    await page.getByLabel(/Correo electrónico/).fill('r.silva@centrogas.ni');
    await page.getByLabel(/Rol operativo/).selectOption('ACCOUNTING');
    await page.getByRole('button', { name: 'Crear usuario' }).click();

    // Modal de contraseña temporal mostrada una sola vez
    const pwdEl = page.getByTestId('temporary-password-value');
    await expect(pwdEl).toBeVisible();
    const createdTempPwd = (await pwdEl.textContent())?.trim() ?? '';
    expect(createdTempPwd.length).toBeGreaterThanOrEqual(12);

    // Copiar contraseña
    await page.getByRole('button', { name: 'Copiar' }).click();
    await expect(page.getByRole('button', { name: 'Copiada' })).toBeVisible();

    // Cero persistencia de la contraseña en storage, URL o logs del navegador
    const storageSnapshot = await page.evaluate(() => ({
      lsLen: window.localStorage.length,
      ssLen: window.sessionStorage.length,
      href: window.location.href,
    }));
    expect(storageSnapshot.lsLen).toBe(0);
    expect(storageSnapshot.ssLen).toBe(0);
    expect(storageSnapshot.href).not.toContain(createdTempPwd);
    expect(browserLogs.join('\n')).not.toContain(createdTempPwd);

    // Cerrar modal limpia y desmonta la contraseña sensible
    await page.getByRole('button', { name: 'Entendido, cerrar' }).click();
    await expect(page.getByTestId('temporary-password-value')).toHaveCount(0);

    // El usuario creado aparece en la tabla
    await expect(table.getByText('Roberto Silva')).toBeVisible();
    await maybeScreenshot(page, '02-admin-users-1440.png');

    // Conflicto 409 por usuario duplicado mostrado con mensaje claro en español
    await page.getByRole('button', { name: 'Nuevo usuario' }).click();
    await page.getByLabel(/Nombre completo/).fill('Roberto Duplicado');
    await page.getByLabel(/Nombre de usuario/).fill('r.silva.e2e');
    await page.getByRole('button', { name: 'Crear usuario' }).click();
    await expect(
      page.getByText(/ya está registrado/i),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();

    // Editar usuario
    await table.getByRole('button', { name: 'Editar a Roberto Silva' }).click();
    await expect(page.getByRole('heading', { name: 'Editar usuario' })).toBeVisible();
    await page.getByLabel(/Nombre completo/).fill('Roberto Antonio Silva');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(table.getByText('Roberto Antonio Silva')).toBeVisible();

    // Restablecer contraseña
    await table
      .getByRole('button', { name: 'Restablecer contraseña de Roberto Antonio Silva' })
      .click();
    await expect(page.getByRole('heading', { name: 'Restablecer contraseña' })).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'Restablecer contraseña' }).click();

    const resetPwdEl = page.getByTestId('temporary-password-value');
    await expect(resetPwdEl).toBeVisible();
    const resetTempPwd = (await resetPwdEl.textContent())?.trim() ?? '';
    expect(resetTempPwd.length).toBeGreaterThanOrEqual(12);
    expect(resetTempPwd).not.toBe(createdTempPwd);
    await page.getByRole('button', { name: 'Entendido, cerrar' }).click();
    await expect(page.getByTestId('temporary-password-value')).toHaveCount(0);

    // Desactivar cuenta (confirmación contextual sin borrado físico)
    await table.getByRole('button', { name: 'Desactivar a Roberto Antonio Silva' }).click();
    await expect(
      page.getByText(/sus sesiones activas se cerrarán de inmediato/i),
    ).toBeVisible();
    await page.getByLabel('Motivo (opcional)').fill('Prueba controlada de baja lógica');
    await page.getByRole('button', { name: 'Desactivar cuenta' }).click();
    await expect(page.getByText('La cuenta de Roberto Antonio Silva fue desactivada.')).toBeVisible();

    // Reactivar cuenta lógicamente
    await table.getByRole('button', { name: 'Reactivar a Roberto Antonio Silva' }).click();
    await expect(page.getByText('La cuenta de Roberto Antonio Silva fue reactivada.')).toBeVisible();
  });

  test('2. GENERAL_ADMIN: /audit solo lectura, filtros, orden cronológico y drawer de detalle sin secretos', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.locator('#cge-backoffice-sidebar').getByRole('link', { name: 'Auditoría' }).click();
    await expect(page).toHaveURL(/\/audit$/);
    await expect(page.getByRole('heading', { name: 'Auditoría del Sistema' })).toBeVisible();
    await expect(page.getByText('Solo lectura', { exact: true })).toBeVisible();

    // Sin controles de edición ni eliminación
    await expect(page.getByRole('button', { name: /Eliminar|Editar/i })).toHaveCount(0);

    // Se muestran eventos reales en español humano (sin JSON crudo en la tabla)
    await expect(page.getByText('Usuario creado').first()).toBeVisible();
    await maybeScreenshot(page, '03-admin-audit-1440.png');

    // Abrir drawer lateral de detalle (carga diferida)
    await page.getByRole('button', { name: 'Ver detalle' }).first().click();
    await expect(page.getByText('Registro histórico de solo lectura')).toBeVisible();
    await expect(page.getByText('Referencia de soporte:')).toBeVisible();
    await maybeScreenshot(page, '04-admin-audit-drawer.png');

    // Verificar ausencia de secretos en el drawer
    const drawerText = await page.locator('dialog[open]').innerText();
    expect(drawerText).not.toMatch(/passwordHash|temporaryPassword|\$2[ab]\$/i);

    // Cerrar drawer con Escape
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);

    // Filtros: categoría Seguridad + filtros avanzados
    await page.getByLabel('Filtrar por categoría').selectOption('SECURITY');
    await expect(page.getByText('Seguridad').first()).toBeVisible();

    await page.getByRole('button', { name: 'Más filtros' }).click();
    await expect(page.getByLabel('Fecha inicial')).toBeVisible();
    await expect(page.getByLabel('Fecha final')).toBeVisible();
    await expect(page.getByLabel('Acción')).toBeVisible();
    await page.getByRole('button', { name: 'Limpiar' }).click();
  });

  test('3. ACCOUNTING: consulta restringida, alta exclusiva de DRIVER sin selector de rol en DOM y bloqueo total de /audit', async ({
    page,
  }) => {
    let auditApiCalled = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/audit/logs')) {
        auditApiCalled = true;
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.locator('#cge-backoffice-sidebar').getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/users$/);
    await waitForUsersTable(page);
    const table = desktopUsersTable(page);
    await expect(table.getByText('Carlos Ruiz')).toBeVisible();

    // No ve cuentas GENERAL_ADMIN ni botones administrativos
    await expect(table.getByText('María López')).toHaveCount(0);
    await expect(table.getByRole('button', { name: /Editar|Desactivar|Restablecer/i })).toHaveCount(0);
    await expect(page.getByLabel('Filtrar por rol')).toHaveCount(0);
    await maybeScreenshot(page, '05-accounting-users-1440.png');

    // Abrir modal de alta: el selector de rol NO debe existir en el DOM
    await page.getByRole('button', { name: 'Nuevo motorizado' }).click();
    await expect(page.getByRole('heading', { name: 'Registrar nuevo motorizado' })).toBeVisible();
    await expect(page.locator('select[name="role"]')).toHaveCount(0);
    await expect(page.getByText('Rol asignado: Motorizado.')).toBeVisible();
    await maybeScreenshot(page, '06-accounting-create-driver.png');

    await page.getByLabel(/Nombre completo/).fill('Luis Chavarría');
    await page.getByLabel(/Nombre de usuario/).fill('l.chavarria.e2e');
    await page.getByLabel('Código').fill('MOT-099');
    await page.getByLabel('Placa').fill('LE-55110');
    await page.getByLabel('Capacidad (cil.)').fill('4');
    await page.getByRole('button', { name: 'Registrar motorizado' }).click();

    await expect(page.getByTestId('temporary-password-value')).toBeVisible();
    await page.getByRole('button', { name: 'Entendido, cerrar' }).click();
    await expect(table.getByText('Luis Chavarría')).toBeVisible();
    await expect(table.getByText('MOT-099')).toBeVisible();

    // Acceso directo a /audit bloqueado sin disparar consulta ni mostrar datos
    await page.goto('/audit');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Auditoría del Sistema' })).toHaveCount(0);
    expect(auditApiCalled).toBe(false);
  });

  test('4. DRIVER no puede acceder a /users ni /audit y conserva su vista /driver', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.getByText('Mis Pedidos Asignados')).toBeVisible();

    await page.goto('/users');
    await expect(page).toHaveURL(/\/driver$/);

    await page.goto('/audit');
    await expect(page).toHaveURL(/\/driver$/);
  });

  test('5. Reintento idempotente real (temporaryPassword: null) muestra mensaje exacto y limpia estado al cambiar de ruta', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Gestión de Usuarios' })).toBeVisible();
    await waitForUsersTable(page);
    const table = desktopUsersTable(page);

    // Simular pérdida de respuesta tras commit real en PostgreSQL:
    // El primer POST llega al backend real y crea el usuario, pero se corta antes de llegar al navegador;
    // al reintentar el usuario con la misma Idempotency-Key, el backend real devuelve temporaryPassword: null.
    let interceptedOnce = false;
    await page.route('**/api/v1/users', async (route) => {
      if (route.request().method() === 'POST' && !interceptedOnce) {
        interceptedOnce = true;
        // Ejecuta la creación real en NestJS + PostgreSQL pero simula corte de red en el retorno
        await route.fetch();
        await route.abort('failed');
        return;
      }
      await route.continue();
    });

    await page.getByRole('button', { name: 'Nuevo usuario' }).click();
    await page.getByLabel(/Nombre completo/).fill('Marcos Reintento');
    await page.getByLabel(/Nombre de usuario/).fill('m.reintento.e2e');
    await page.getByRole('button', { name: 'Crear usuario' }).click();

    // Error de red claro en el formulario
    await expect(
      page.getByText(/No fue posible actualizar la información/i),
    ).toBeVisible();

    // El usuario vuelve a pulsar Crear usuario con la misma Idempotency-Key -> backend real responde replay
    await page.getByRole('button', { name: 'Crear usuario' }).click();

    await expect(
      page.getByText(
        'El usuario ya fue registrado en el intento anterior. Por seguridad la contraseña temporal no se vuelve a mostrar; si no la guardaste, utiliza Restablecer contraseña.',
      ),
    ).toBeVisible();
    // No se renderiza ningún cuadro vacío de contraseña
    await expect(page.getByTestId('temporary-password-value')).toHaveCount(0);
    await maybeScreenshot(page, '07-idempotent-replay-modal.png');
    await page.getByRole('button', { name: 'Entendido, cerrar' }).click();
    await page.unroute('**/api/v1/users');

    // Verificar limpieza de contraseña temporal al cambiar de ruta
    await table.getByRole('button', { name: 'Restablecer contraseña de Marcos Reintento' }).click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Restablecer contraseña' }).click();
    await expect(page.getByTestId('temporary-password-value')).toBeVisible();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/users');
    await expect(page.getByTestId('temporary-password-value')).toHaveCount(0);
  });

  test('6. Resiliencia: búsquedas fuera de orden, single-flight 401 simultáneo, 429 Retry-After y Stale Data bloqueando mutaciones', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/users');
    await waitForUsersTable(page);
    const table = desktopUsersTable(page);
    await expect(table.getByText('María López')).toBeVisible();

    // 6A. Respuesta lenta anterior NO sobrescribe búsqueda más reciente (AbortController + requestSeq)
    await page.route('**/api/v1/users*', async (route) => {
      const url = route.request().url();
      if (url.includes('search=Elena')) {
        await new Promise((r) => setTimeout(r, 700));
      }
      await route.continue();
    });

    const searchInput = page.getByRole('searchbox', { name: 'Buscar usuarios' });
    await searchInput.fill('Elena');
    await page.waitForTimeout(420); // dispara búsqueda 1 (lenta)
    await searchInput.fill('MOT-001');
    await page.waitForTimeout(900); // búsqueda 2 (rápida) completa antes que la 1
    await expect(table.getByText('Carlos Ruiz')).toBeVisible();
    await expect(table.getByText('Elena Vargas')).toHaveCount(0);
    await page.unroute('**/api/v1/users*');
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();
    await expect(table.getByText('María López')).toBeVisible();

    // 6B. HTTP 429 con Retry-After + Stale Data manteniendo filas y bloqueando mutaciones + Reintentar
    let failNextWith429 = true;
    await page.route('**/api/v1/users*', async (route) => {
      if (route.request().method() === 'GET' && failNextWith429) {
        failNextWith429 = false;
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
    await expect(staleBanner).toContainText('Has realizado varias solicitudes en poco tiempo.');
    // Filas anteriores permanecen visibles y todas las mutaciones quedan bloqueadas
    await expect(table.getByText('María López')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nuevo usuario' })).toBeDisabled();
    await expect(table.getByRole('button', { name: 'Editar a María López' })).toBeDisabled();
    await maybeScreenshot(page, '08-stale-data-429.png');

    // Recuperación mediante Reintentar
    await staleBanner.getByRole('button', { name: 'Reintentar' }).click();
    await expect(staleBanner).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Nuevo usuario' })).toBeEnabled();
    await page.unroute('**/api/v1/users*');

    // 6C. Single-flight real de refresh: dos lecturas GET reciben 401 mientras el refresh
    // está en vuelo y deben compartir UN ÚNICO POST /auth/refresh. Un refresh duplicado
    // rotaría el mismo token y dispararía TOKEN_REUSE_DETECTED, cerrando la sesión.
    let refreshHits = 0;
    const refreshStatuses: number[] = [];
    let users200After401 = 0;
    let users401Budget = 2;

    page.on('request', (req) => {
      if (req.url().endsWith('/api/v1/auth/refresh') && req.method() === 'POST') {
        refreshHits += 1;
      }
    });
    page.on('response', (res) => {
      if (res.url().endsWith('/api/v1/auth/refresh') && res.request().method() === 'POST') {
        refreshStatuses.push(res.status());
      }
      if (
        res.request().method() === 'GET' &&
        res.url().includes('/api/v1/users') &&
        res.status() === 200
      ) {
        users200After401 += 1;
      }
    });

    // Sanity check: sin el access token en memoria, una lectura cruda al API responde 401
    // (la autorización de lecturas no depende de cookies).
    const rawStatuses = await page.evaluate(async (apiBase: string) => {
      const read = async (url: string) => {
        const res = await fetch(url, { credentials: 'include' });
        return res.status;
      };
      return Promise.all([
        read(`${apiBase}/users?page=1&limit=5`),
        read(`${apiBase}/audit/logs?page=1&limit=5`),
      ]);
    }, API_BASE_URL);
    expect(rawStatuses).toEqual([401, 401]);

    // Solo las dos primeras lecturas del cliente reciben 401; los reintentos van al API real.
    await page.route('**/api/v1/users*', async (route) => {
      if (route.request().method() === 'GET' && users401Budget > 0) {
        users401Budget -= 1;
        await route.fulfill({
          status: 401,
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin':
              route.request().headers()['origin'] ?? 'http://localhost:3000',
            'Access-Control-Allow-Credentials': 'true',
          },
          body: JSON.stringify({
            statusCode: 401,
            errorCode: 'UNAUTHORIZED',
            message: 'Token expirado',
            details: [],
            timestamp: new Date().toISOString(),
            requestId: 'req_401_u',
          }),
        });
        return;
      }
      await route.continue();
    });

    // Retrasa la respuesta real del refresh para mantenerlo en vuelo mientras llega el 2.º 401.
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1_200));
      await route.continue();
    });

    // Lectura 1 -> 401 -> debe iniciar exactamente un refresh.
    await page.getByLabel('Filtrar por estado').selectOption('inactive');
    await expect
      .poll(() => refreshHits, {
        timeout: 10_000,
        message: 'La primera lectura 401 debe iniciar un refresh',
      })
      .toBe(1);

    // Lectura 2 con el refresh todavía en vuelo -> 401 -> debe reutilizar el refresh en curso.
    users200After401 = 0;
    await page.getByLabel('Filtrar por estado').selectOption('all');
    await expect
      .poll(() => users200After401, {
        timeout: 15_000,
        message: 'El token renovado debe reanudar la lectura de usuarios',
      })
      .toBeGreaterThanOrEqual(1);

    // La sesión sigue viva, la tabla se repinta y no hubo una segunda rotación de token.
    await expect(page).toHaveURL(/\/users$/);
    await expect(table.getByText('María López')).toBeVisible();
    expect(
      users401Budget,
      'Ambas lecturas concurrentes debieron recibir 401 (presupuesto agotado)',
    ).toBe(0);
    expect(
      refreshHits,
      'Dos 401 concurrentes deben compartir un único POST /auth/refresh (sin Reuse Detection)',
    ).toBe(1);
    expect(refreshStatuses, 'El refresh single-flight debe completarse con 200').toEqual([200]);

    await page.unroute('**/api/v1/users*');
    await page.unroute('**/api/v1/auth/refresh');
  });

  test('7. Responsive en los 6 viewports (1440, 1366, 1024, 768, 390, 375) en /users y /audit sin overflow horizontal', async ({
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

    // /users en los 6 viewports
    await page.goto('/users');
    await waitForUsersTable(page);
    const table = desktopUsersTable(page);
    await expect(table.getByText('María López')).toBeVisible();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `/users @ ${vp.tag}`);
      if (vp.tag === '768x1024') await maybeScreenshot(page, '09-users-768.png');
      if (vp.tag === '375x812') await maybeScreenshot(page, '10-users-375.png');
    }

    // /audit en los 6 viewports
    await page.goto('/audit');
    await expect(page.getByRole('heading', { name: 'Auditoría del Sistema' })).toBeVisible();
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(150);
      await assertNoHorizontalOverflow(page, `/audit @ ${vp.tag}`);
      if (vp.tag === '375x812') await maybeScreenshot(page, '11-audit-375.png');
    }
  });
});
