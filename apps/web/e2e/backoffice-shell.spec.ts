import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR ?? '';

// REQUISITO DEL ENTORNO E2E: la API debe arrancar con AUTH_LOGIN_THROTTLE_LIMIT elevado.
// El valor por defecto (10/min) provoca 429 durante la suite. No se modifica el límite de
// producción, los guards ni la configuración de seguridad: solo la variable del proceso E2E.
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
    `Overflow horizontal detectado en ${label}: scrollWidth=${metrics.scrollWidth}, innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

interface TemporaryPasswordFixture {
  userId: string;
  username: string;
  temporaryPassword: string;
  adminToken: string;
}

/**
 * Crea un usuario temporal EXCLUSIVAMENTE a través de la API real que apunta a la base E2E
 * aislada. No se escribe de forma directa en PostgreSQL, no se muta ningún usuario del seed
 * y nunca se toca la base de desarrollo (la API E2E se arranca con DATABASE_URL=cge_sutiaba_e2e).
 * El usuario nace con mustChangePassword=true, que es el comportamiento real del producto.
 */
async function createTemporaryUserWithForcedPasswordChange(
  request: APIRequestContext,
): Promise<TemporaryPasswordFixture> {
  const loginResponse = await request.post(`${API_BASE_URL}/auth/login`, {
    data: { username: 'admin.sutiaba', password: 'CgeAdmin2026!' },
  });
  expect(loginResponse.status(), 'Login admin para preparar el fixture E2E').toBe(200);
  const adminToken = (await loginResponse.json()).data.accessToken as string;

  const username = `temp.cambio.${Date.now()}`;
  const createResponse = await request.post(`${API_BASE_URL}/users`, {
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Idempotency-Key': randomUUID(),
    },
    data: {
      username,
      fullName: 'Temporal Cambio Obligatorio',
      role: 'ACCOUNTING',
    },
  });
  expect(createResponse.status(), 'Alta del usuario temporal en la base E2E').toBe(201);

  const created = (await createResponse.json()).data;
  expect(created.mustChangePassword, 'El usuario nuevo debe exigir cambio de contraseña').toBe(
    true,
  );
  expect(
    typeof created.temporaryPassword,
    'El alta debe devolver la contraseña temporal una sola vez',
  ).toBe('string');

  return {
    userId: created.user.id as string,
    username,
    temporaryPassword: created.temporaryPassword as string,
    adminToken,
  };
}

test.describe('Ola 1A.1 — BackofficeShell, Navegación Responsive y Protección de Rutas', () => {
  test('1. Acceso directo sin sesión redirige a /login sin exponer backoffice', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('#cge-backoffice-sidebar')).toHaveCount(0);

    await page.goto('/audit');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('2. Desktop (1440x900, 1366x768) y Laptop (1024x768): sidebar expandido/colapsado, tooltip, teclado, badges 1 línea y cero overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const authenticatedConsoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Dashboard Operativo' })).toBeVisible();

    // A partir de la sesión autenticada no debe existir ningún error de consola ni 401 en recarga
    page.on('console', (msg) => {
      if (msg.type() === 'error') authenticatedConsoleErrors.push(msg.text());
    });

    // Cero secretos en localStorage
    const localStorageLen = await page.evaluate(() => window.localStorage.length);
    expect(localStorageLen).toBe(0);

    // 1440x900: Sidebar expandido (~260px), root h-dvh sin scroll global
    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(sidebar).toBeVisible();
    const expandedBox = await sidebar.boundingBox();
    expect(expandedBox).not.toBeNull();
    expect(expandedBox!.width).toBeGreaterThanOrEqual(256);
    expect(expandedBox!.width).toBeLessThanOrEqual(264);

    // Cabecera y footer del sidebar visibles dentro del viewport
    const logoBox = await sidebar.getByText('[Logotipo CGE]').boundingBox();
    const logoutBox = await sidebar.getByRole('button', { name: 'Cerrar sesión' }).boundingBox();
    expect(logoBox).not.toBeNull();
    expect(logoBox!.y).toBeGreaterThanOrEqual(0);
    expect(logoutBox).not.toBeNull();
    expect(logoutBox!.y + logoutBox!.height).toBeLessThanOrEqual(900);

    // Cero overflow global horizontal ni vertical del documento
    await assertNoHorizontalOverflow(page, 'Desktop 1440x900 expandido');
    const docScrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(docScrollHeight).toBeLessThanOrEqual(900);

    // Todos los badges de Ola dentro del sidebar deben permanecer en una sola línea
    // (7 módulos planificados restantes tras habilitar Recepción Rápida y Pedidos/Despacho en Ola 2B)
    const waveBadges = sidebar.locator('span', { hasText: /^Ola / });
    const badgeCount = await waveBadges.count();
    expect(badgeCount).toBeGreaterThanOrEqual(7);
    for (let i = 0; i < badgeCount; i += 1) {
      const box = await waveBadges.nth(i).boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height, `Badge #${i} se partió en dos líneas`).toBeLessThanOrEqual(24);
    }

    await maybeScreenshot(page, '01-desktop-1440-expanded.png');

    // Navegación con teclado desde el inicio de la página: Tab alcanza el skip link y Enter salta a #main-content
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dashboard Operativo' })).toBeVisible();
    await page.keyboard.press('Tab');
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    expect(focusedText).toContain('Saltar al contenido principal');
    await expect(page.getByRole('link', { name: 'Saltar al contenido principal' })).toBeFocused();
    await page.keyboard.press('Enter');
    const activeIdAfterSkip = await page.evaluate(() => document.activeElement?.id ?? '');
    expect(activeIdAfterSkip).toBe('main-content');

    // Colapsar sidebar en desktop -> ~72px icon-rail + tooltip accesible
    const toggleBtn = page.getByRole('button', { name: 'Colapsar barra lateral' });
    await toggleBtn.click();
    await expect(page.getByRole('button', { name: 'Expandir barra lateral' })).toBeVisible();
    await page.waitForTimeout(200);

    const collapsedBox = await sidebar.boundingBox();
    expect(collapsedBox).not.toBeNull();
    expect(collapsedBox!.width).toBeGreaterThanOrEqual(68);
    expect(collapsedBox!.width).toBeLessThanOrEqual(76);
    await assertNoHorizontalOverflow(page, 'Desktop 1440x900 colapsado');

    // Hover/focus sobre ícono colapsado muestra tooltip flotante accesible
    const usersCollapsedLink = sidebar.getByRole('link', { name: /Usuarios/ });
    await usersCollapsedLink.focus();
    const tooltip = page.getByRole('tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Usuarios');
    await maybeScreenshot(page, '02-desktop-1440-collapsed.png');

    // Expandir de nuevo y probar navegación por rutas + breadcrumb dinámico
    await page.getByRole('button', { name: 'Expandir barra lateral' }).click();
    await page.waitForTimeout(200);

    // Navegar a /users y /audit y validar breadcrumb
    await sidebar.getByRole('link', { name: /Usuarios/ }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole('navigation', { name: 'Ruta de navegación' })).toContainText('Usuarios');

    await sidebar.getByRole('link', { name: /Auditoría/ }).click();
    await expect(page).toHaveURL(/\/audit$/);
    await expect(page.getByRole('navigation', { name: 'Ruta de navegación' })).toContainText('Auditoría');

    // Desktop 1366x768: sidebar expandido sin overflow
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(200);
    const box1366 = await sidebar.boundingBox();
    expect(box1366).not.toBeNull();
    expect(box1366!.width).toBeGreaterThanOrEqual(256);
    await assertNoHorizontalOverflow(page, 'Desktop 1366x768');
    await maybeScreenshot(page, '03-desktop-1366.png');

    // Laptop 1024x768: inicia automáticamente en modo icon-rail (~72px) y permite expandir
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(250);
    const box1024 = await sidebar.boundingBox();
    expect(box1024).not.toBeNull();
    expect(box1024!.width).toBeGreaterThanOrEqual(68);
    expect(box1024!.width).toBeLessThanOrEqual(76);
    await assertNoHorizontalOverflow(page, 'Laptop 1024x768 icon-rail');
    await maybeScreenshot(page, '04-laptop-1024-rail.png');

    await page.getByRole('button', { name: 'Expandir barra lateral' }).click();
    await page.waitForTimeout(200);
    const expanded1024 = await sidebar.boundingBox();
    expect(expanded1024!.width).toBeGreaterThanOrEqual(256);
    await assertNoHorizontalOverflow(page, 'Laptop 1024x768 expandido');

    expect(pageErrors).toEqual([]);
    expect(authenticatedConsoleErrors).toEqual([]);
  });

  test('3. Tablet (768x1024) y Móvil (390x844, 375x812): drawer, Escape, backdrop, cambio de ruta, bloqueo scroll y cero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    // Tablet 768x1024: sidebar persistente oculto, botón drawer visible
    await expect(page.locator('#cge-backoffice-sidebar')).toBeHidden();
    const openMenuBtn = page.getByRole('button', { name: 'Abrir menú de navegación' });
    await expect(openMenuBtn).toBeVisible();
    await assertNoHorizontalOverflow(page, 'Tablet 768x1024 cerrado');

    const drawer = page.locator('#cge-backoffice-drawer');
    const main = page.locator('#main-content');

    // Abrir drawer -> open=true y main overflow-y hidden (scroll de fondo bloqueado)
    await openMenuBtn.click();
    await expect(drawer).toHaveJSProperty('open', true);
    const mainOverflowOpen = await main.evaluate((el) => getComputedStyle(el).overflowY);
    expect(mainOverflowOpen).toBe('hidden');
    await maybeScreenshot(page, '05-tablet-768-drawer.png');

    // Cierre mediante Escape
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveJSProperty('open', false);
    const mainOverflowClosed = await main.evaluate((el) => getComputedStyle(el).overflowY);
    expect(mainOverflowClosed).toBe('auto');

    // Cierre al pulsar fuera del panel (sobre backdrop)
    await openMenuBtn.click();
    await expect(drawer).toHaveJSProperty('open', true);
    await page.mouse.click(650, 400);
    await expect(drawer).toHaveJSProperty('open', false);

    // Cierre automático al cambiar de ruta
    await openMenuBtn.click();
    await expect(drawer).toHaveJSProperty('open', true);
    await drawer.getByRole('link', { name: /Usuarios/ }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(drawer).toHaveJSProperty('open', false);

    // Móvil 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Móvil 390x844');
    await maybeScreenshot(page, '06-mobile-390.png');

    // Móvil 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(150);
    await assertNoHorizontalOverflow(page, 'Móvil 375x812 cerrado');
    await maybeScreenshot(page, '07-mobile-375.png');

    await openMenuBtn.click();
    await expect(drawer).toHaveJSProperty('open', true);
    await maybeScreenshot(page, '08-mobile-375-drawer.png');

    // Cerrar sesión desde footer del drawer
    await drawer.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('4. ACCOUNTING: sidebar filtrado por RBAC y acceso directo a /audit, /settings, /catalog bloqueado con 403', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const sidebar = page.locator('#cge-backoffice-sidebar');
    await expect(sidebar.getByRole('link', { name: /Usuarios/ })).toBeVisible();
    await expect(sidebar.getByText('Catálogo y Precios')).toHaveCount(0);
    await expect(sidebar.getByText('Auditoría')).toHaveCount(0);
    await expect(sidebar.getByText('Configuraciones')).toHaveCount(0);

    // Acceso directo a /audit -> 403 Acceso restringido
    await page.goto('/audit');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();
    await expect(page.getByText('audit.logs.read')).toBeVisible();
    await maybeScreenshot(page, '09-accounting-403-audit.png');

    // Acceso directo a /settings y /catalog -> 403 Acceso restringido
    await page.goto('/settings');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();
    await page.goto('/catalog');
    await expect(page.getByText('Acceso restringido (403)')).toBeVisible();

    // Acceso directo a /users -> permitido por iam.users.read
    await page.goto('/users');
    await expect(page.getByRole('heading', { name: 'Gestión de Usuarios' })).toBeVisible();
  });

  test('5. DRIVER no puede entrar al backoffice (/dashboard, /users redirigen a /driver) y /driver sin overflow en 375x812', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);
    await assertNoHorizontalOverflow(page, 'DRIVER 375x812');

    // Intento directo de entrar al backoffice
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/driver$/);
    await expect(page.locator('#cge-backoffice-sidebar')).toHaveCount(0);

    await page.goto('/users');
    await expect(page).toHaveURL(/\/driver$/);
  });

  test('6. Usuario con mustChangePassword redirige a /change-password y no puede eludir el control en acceso directo ni recarga', async ({
    page,
    request,
  }) => {
    // Fixture creado por la API real en la base E2E: usuario nuevo con mustChangePassword=true
    // y contraseña temporal de un solo uso. No se mutan usuarios del seed ni de desarrollo.
    const fixture = await createTemporaryUserWithForcedPasswordChange(request);
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await loginAs(page, fixture.username, fixture.temporaryPassword);
      await expect(page).toHaveURL(/\/change-password$/);
      await expect(page.getByRole('heading', { name: 'Actualiza tu contraseña' })).toBeVisible();
      await maybeScreenshot(page, '10-must-change-password.png');

      // Intento de eludir yendo directo a /dashboard
      await page.goto('/dashboard');
      await expect(page).toHaveURL(/\/change-password$/);
      await expect(page.locator('#cge-backoffice-sidebar')).toHaveCount(0);

      // Recarga y acceso directo a /users siguen bloqueados
      await page.reload();
      await expect(page).toHaveURL(/\/change-password$/);
      await page.goto('/users');
      await expect(page).toHaveURL(/\/change-password$/);
    } finally {
      // Limpieza garantizada: la cuenta temporal se desactiva incluso si la aserción falla.
      // La base E2E completa se elimina al finalizar la validación.
      await request
        .patch(`${API_BASE_URL}/users/${fixture.userId}/deactivate`, {
          headers: { Authorization: `Bearer ${fixture.adminToken}` },
          data: { reason: 'Limpieza automática E2E' },
        })
        .catch(() => undefined);
    }
  });
});
