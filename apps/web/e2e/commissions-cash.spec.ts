import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR = process.env.E2E_3B_SCREENSHOT_DIR ?? '';
const API_BASE_URL = process.env.E2E_API_URL ?? 'http://localhost:3011/api/v1';
const RUN = Date.now().toString(36).toUpperCase();

const FORBIDDEN_JARGON =
  /\b(DRAFT|SETTLED|VOIDED|ACCRUED|CASH_NIO|CASH_USD|DEBIT_POS_NIO|DEBIT_POS_USD|OPEN|CLOSED|PAN|DEC-\d+|PROP-[A-Z0-9-]+|OQ-\d+|RF-\d+|RNF-\d+|expectedCashNio|netPayableNio|posReference)\b/;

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

async function assertNoTechnicalJargon(
  page: Page,
  label: string,
): Promise<void> {
  const visibleText = await page.evaluate(() => document.body.innerText);
  const match = visibleText.match(FORBIDDEN_JARGON);
  expect(
    match,
    `Jerga técnica visible en ${label}: "${match?.[0] ?? ''}"`,
  ).toBeNull();
}

async function apiLogin(username: string, password: string) {
  const res = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  expect(res.ok, `API login failed for ${username}`).toBe(true);
  const body = (await res.json()) as {
    data: {
      accessToken: string;
      establishments: Array<{ id: string }>;
    };
  };
  return {
    token: body.data.accessToken,
    establishmentId: body.data.establishments[0].id,
  };
}

async function apiJson<T>(
  path: string,
  init: {
    method: 'GET' | 'POST';
    token: string;
    establishmentId: string;
    body?: unknown;
    idempotencyKey?: string;
  },
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${init.token}`,
      'X-Establishment-Id': init.establishmentId,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init.idempotencyKey ? { 'Idempotency-Key': init.idempotencyKey } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T };
  return { status: res.status, data: (json.data ?? json) as T };
}

test.describe('Ola 3B.2 — Comisiones (SCR-13), Caja Multimoneda (SCR-14A), Cierre Físico (SCR-14B), SCR-06 y SCR-20', () => {
  test.describe.configure({ mode: 'serial' });

  let orderCashNioId = '';
  let orderCashNioNumber = '';
  let orderCashUsdNumber = '';
  let orderPosNioNumber = '';
  let draftSettlementNumber = '';

  test.beforeAll(async () => {
    const admin = await apiLogin('admin.sutiaba', 'CgeAdmin2026!');
    const driver = await apiLogin('motorizado.sutiaba', 'CgeMoto2026!');
    const estId = admin.establishmentId;

    // 1) Obtener catálogo, barrio y motorizado MOT-001
    const [productsRes, nbRes, driversRes] = await Promise.all([
      apiJson<Array<{ id: string; sku: string }>>('/catalog/products?limit=50', {
        method: 'GET',
        token: admin.token,
        establishmentId: estId,
      }),
      apiJson<Array<{ id: string }>>('/neighborhoods?limit=20', {
        method: 'GET',
        token: admin.token,
        establishmentId: estId,
      }),
      apiJson<Array<{ id: string; driverCode: string }>>('/drivers', {
        method: 'GET',
        token: admin.token,
        establishmentId: estId,
      }),
    ]);

    const gasTg25 = productsRes.data.find((p) => p.sku === 'GAS-TG-25');
    const drv1 = driversRes.data.find((d) => d.driverCode === 'MOT-001');
    expect(gasTg25).toBeTruthy();
    expect(drv1).toBeTruthy();

    // 2) Asegurar existencias en bodega y custodia para MOT-001 (3 cilindros)
    const adjRes = await apiJson('/inventory/adjustments', {
      method: 'POST',
      token: admin.token,
      establishmentId: estId,
      idempotencyKey: `e2e-3b-adj-${RUN}-${randomUUID()}`,
      body: {
        productId: gasTg25!.id,
        stockCondition: 'FULL',
        quantityDelta: 10,
        reason: `Stock inicial prueba E2E Ola 3B.2 ${RUN}`,
      },
    });
    expect(adjRes.status).toBe(201);

    const loadRes = await apiJson('/inventory/driver-custody/load', {
      method: 'POST',
      token: admin.token,
      establishmentId: estId,
      idempotencyKey: `e2e-3b-load-${RUN}-${randomUUID()}`,
      body: {
        driverId: drv1!.id,
        items: [{ productId: gasTg25!.id, quantity: 3 }],
        confirmCapacityOverride: true,
      },
    });
    expect(loadRes.status).toBe(201);

    // 3) Crear ubicación + cliente dedicado para la suite 3B.2
    const locRes = await apiJson<{ id: string }>('/locations', {
      method: 'POST',
      token: admin.token,
      establishmentId: estId,
      idempotencyKey: `e2e-3b-loc-${RUN}-${randomUUID()}`,
      body: {
        neighborhoodId: nbRes.data[0]?.id,
        primaryAddress: `Del parque Sutiaba 2 cuadras oeste casa 3B2-${RUN}`,
        additionalReferences: 'Portón azul esquina',
      },
    });
    expect(locRes.status).toBe(201);

    const custRes = await apiJson<{ id: string }>('/customers', {
      method: 'POST',
      token: admin.token,
      establishmentId: estId,
      idempotencyKey: `e2e-3b-cust-${RUN}-${randomUUID()}`,
      body: {
        fullName: `Cliente Caja E2E ${RUN}`,
        locations: [{ locationId: locRes.data.id, isPrimary: true }],
      },
    });
    expect(custRes.status).toBe(201);

    // Helper para crear y entregar pedido estándar (genera comisión + queda pendiente de cobro)
    async function createAndDeliver(params: {
      tag: string;
      expectedPaymentMethod?: string;
      expectedTenderAmount?: string;
    }) {
      const ordRes = await apiJson<{
        id: string;
        orderNumber: string;
        activeDelivery: { id: string };
      }>('/orders', {
        method: 'POST',
        token: admin.token,
        establishmentId: estId,
        idempotencyKey: `e2e-3b-ord-${params.tag}-${RUN}-${randomUUID()}`,
        body: {
          customerId: custRes.data.id,
          locationId: locRes.data.id,
          items: [
            {
              productId: gasTg25!.id,
              fulfillmentMode: 'EXCHANGE',
              quantity: 1,
            },
          ],
          assignDriverIds: [drv1!.id],
          confirmCapacityOverride: true,
          ...(params.expectedPaymentMethod
            ? { expectedPaymentMethod: params.expectedPaymentMethod }
            : {}),
          ...(params.expectedTenderAmount
            ? { expectedTenderAmount: params.expectedTenderAmount }
            : {}),
        },
      });
      expect(ordRes.status).toBe(201);

      const delId = ordRes.data.activeDelivery.id;
      const t1 = await apiJson(`/deliveries/${delId}/transition`, {
        method: 'POST',
        token: driver.token,
        establishmentId: estId,
        idempotencyKey: `e2e-3b-tr1-${params.tag}-${RUN}-${randomUUID()}`,
        body: { toStatus: 'IN_TRANSIT' },
      });
      expect(t1.status).toBe(200);

      const t2 = await apiJson(`/deliveries/${delId}/transition`, {
        method: 'POST',
        token: driver.token,
        establishmentId: estId,
        idempotencyKey: `e2e-3b-tr2-${params.tag}-${RUN}-${randomUUID()}`,
        body: { toStatus: 'DELIVERED' },
      });
      expect(t2.status).toBe(200);

      return { id: ordRes.data.id, orderNumber: ordRes.data.orderNumber };
    }

    const o1 = await createAndDeliver({
      tag: 'nio',
      expectedPaymentMethod: 'CASH_NIO',
      expectedTenderAmount: '1000.00',
    });
    orderCashNioId = o1.id;
    orderCashNioNumber = o1.orderNumber;

    const o2 = await createAndDeliver({
      tag: 'usd',
      expectedPaymentMethod: 'CASH_USD',
      expectedTenderAmount: '20.00',
    });
    orderCashUsdNumber = o2.orderNumber;

    const o3 = await createAndDeliver({
      tag: 'pos',
      expectedPaymentMethod: 'DEBIT_POS_NIO',
    });
    orderPosNioNumber = o3.orderNumber;

    // Retornar a bodega los 3 cilindros vacíos recolectados para dejar a MOT-001 con 0 en custodia (hermético para suites posteriores)
    const retRes = await apiJson('/inventory/driver-custody/return', {
      method: 'POST',
      token: admin.token,
      establishmentId: estId,
      idempotencyKey: `e2e-3b-ret-${RUN}-${randomUUID()}`,
      body: {
        driverId: drv1!.id,
        items: [
          {
            productId: gasTg25!.id,
            stockCondition: 'EMPTY',
            quantity: 3,
          },
        ],
        notes: 'Retorno hermético de envases vacíos al cierre de setup E2E 3B.2',
      },
    });
    expect(retRes.status).toBe(201);
  });

  test('1. ACCOUNTING: abre caja, cobra con pre-llenado DEC-014 y Efectivo USD (vuelto C$), verifica SCR-06, cierra caja en SCR-14B y prepara borrador en SCR-13 sin acciones exclusivas de Admin', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'contabilidad.sutiaba', 'CgeContab2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    // 1) Sidebar: los 3 módulos Ola 3B navegables sin badge "Ola 3"; Reportes conserva "Ola 4"
    const sidebar = page.locator('#cge-backoffice-sidebar');
    for (const label of [
      /Comisiones y Liquidaciones/,
      /Caja Multimoneda/,
      /Cierre Físico de Caja/,
    ]) {
      const link = sidebar.getByRole('link', { name: label });
      await expect(link).toBeVisible();
      await expect(link.getByText(/^Ola /)).toHaveCount(0);
    }
    await expect(sidebar.getByText('Ola 4')).toBeVisible();

    // 2) Navegar a SCR-14A (/cash) y probar ModalDialog blindado (clic en backdrop NO cierra)
    await sidebar.getByRole('link', { name: /Caja Multimoneda/ }).click();
    await expect(page).toHaveURL(/\/cash$/);
    await expect(
      page.getByRole('heading', { name: 'Caja Multimoneda' }),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-14A sin sesión');

    await page.getByTestId('open-cash-session-btn').click();
    const openDialog = page.locator('dialog[open]');
    await expect(openDialog).toBeVisible();

    // Clic en el fondo gris (esquina superior izquierda del viewport) -> NO cierra el modal
    await page.mouse.click(12, 12);
    await expect(openDialog).toBeVisible();

    await page.getByTestId('open-session-nio').fill('1000.00');
    await page.getByTestId('open-session-usd').fill('0.00');
    await page.getByTestId('open-session-notes').fill('Turno E2E Ola 3B.2');
    await page.getByTestId('open-session-submit').click();

    await expect(page.getByTestId('cash-active-session-panel')).toBeVisible();
    await expect(page.getByTestId('cash-kpi-expected-nio')).toContainText(
      'C$ 1,000.00',
    );

    // 3) Cobro Pedido 1 verificando pre-llenado automático desde pago previsto (Efectivo C$ 1,000.00)
    await page.getByTestId(`collect-order-btn-${orderCashNioNumber}`).click();
    await expect(page.getByTestId('payment-prefill-banner')).toBeVisible();
    await expect(page.getByTestId('payment-amount-input')).toHaveValue(
      '1000.00',
    );
    await expect(page.getByTestId('payment-live-change')).toContainText('C$');
    await page.getByTestId('record-payment-submit').click();
    await expect(page.getByTestId('cash-feedback')).toContainText(
      orderCashNioNumber,
    );

    // 4) Cobro Pedido 2 en Efectivo USD (pre-llenado 20.00 -> calcula vuelto en C$ al TC vigente)
    await page.getByTestId(`collect-order-btn-${orderCashUsdNumber}`).click();
    await expect(page.getByTestId('payment-amount-input')).toHaveValue('20.00');
    await expect(page.getByTestId('payment-usd-rate')).toContainText('36.6200');
    await expect(page.getByTestId('payment-usd-equivalent')).toContainText(
      'C$ 732.40',
    );
    await expect(page.getByTestId('payment-live-change')).toContainText('C$');
    await page.getByTestId('record-payment-submit').click();
    await expect(page.getByTestId('cash-kpi-expected-usd')).toContainText(
      'USD 20.00',
    );

    // Verificar RBAC ACCOUNTING: botón "Anular cobro" NO existe en DOM
    await expect(
      page.getByRole('button', { name: /Anular cobro/i }),
    ).toHaveCount(0);

    // 5) Movimiento de efectivo (gasto operativo) y Rendición de motorizado
    await page.getByTestId('open-cash-movement-btn').click();
    await page.getByTestId('cash-movement-amount').fill('100.00');
    await page
      .getByTestId('cash-movement-notes')
      .fill('Combustible moto turno prueba');
    await page.getByTestId('cash-movement-submit').click();
    await expect(page.getByTestId('cash-feedback')).toContainText(
      'Gasto operativo',
    );

    await page.getByTestId('open-driver-settlement-btn').click();
    await page.getByTestId('driver-settlement-cash-nio').fill('500.00');
    await page.getByTestId('driver-settlement-cash-usd').fill('20.00');
    await page.getByTestId('driver-settlement-submit').click();
    await expect(page.getByTestId('cash-feedback')).toContainText(
      'Rendición registrada',
    );

    // Volver a pestaña Cobros y capturar SCR-14A en 1440px y 768px
    await page.getByTestId('cash-tab-payments').click();
    await assertNoHorizontalOverflow(page, 'SCR-14A 1440px');
    await assertNoTechnicalJargon(page, 'SCR-14A 1440px');
    await maybeScreenshot(page, '01-scr14a-cash-1440.png', true);

    await page.setViewportSize({ width: 768, height: 1024 });
    await assertNoHorizontalOverflow(page, 'SCR-14A 768px');
    await maybeScreenshot(page, '02-scr14a-cash-768.png', false);

    // 6) Verificar SCR-06 (/orders/[id]) muestra el cobro real registrado
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/orders/${orderCashNioId}`);
    await expect(page.getByTestId('detail-real-payment-card')).toBeVisible();
    await expect(page.getByTestId('detail-payment-paid-badge')).toHaveText(
      'Cobrado',
    );
    await expect(page.getByTestId('detail-real-payment-card')).toContainText(
      'Efectivo C$',
    );
    await expect(page.getByTestId('detail-real-payment-card')).toContainText(
      'C$ 1,000.00',
    );
    await page.getByTestId('detail-real-payment-card').scrollIntoViewIfNeeded();
    await assertNoTechnicalJargon(page, 'SCR-06 con cobro real');
    await maybeScreenshot(page, '03-scr06-order-paid-1440.png', false);

    // 7) Ir a SCR-14B (/cash/close): verificar arqueo físico separado sin denominaciones y cerrar sesión
    await page.goto('/cash/close');
    await expect(
      page.getByTestId('cash-close-reconciliation-card'),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-14B antes de cierre');

    const expNioText = (
      await page.getByTestId('close-expected-nio').innerText()
    )
      .replace(/[^\d.-]/g, '');
    const expUsdText = (
      await page.getByTestId('close-expected-usd').innerText()
    )
      .replace(/[^\d.-]/g, '');
    const expPosNioText = (
      await page.getByTestId('close-expected-pos-nio').innerText()
    )
      .replace(/[^\d.-]/g, '');
    const expPosUsdText = (
      await page.getByTestId('close-expected-pos-usd').innerText()
    )
      .replace(/[^\d.-]/g, '');

    await page.getByTestId('close-input-nio').fill(expNioText);
    await page.getByTestId('close-input-usd').fill(expUsdText);
    await page.getByTestId('close-input-pos-nio').fill(expPosNioText);
    await page.getByTestId('close-input-pos-usd').fill(expPosUsdText);
    await page.getByTestId('close-notes-input').fill('Cierre E2E cuadrado');

    await expect(page.getByTestId('close-diff-consolidated')).toHaveText(
      'Cuadrado',
    );
    await assertNoHorizontalOverflow(page, 'SCR-14B 1440px');
    await maybeScreenshot(page, '04-scr14b-cash-close-1440.png', true);

    await page.getByTestId('open-confirm-cash-close-btn').click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.getByTestId('confirm-close-submit').click();
    await expect(page.getByTestId('cash-close-feedback')).toContainText(
      'Cierre físico registrado definitivamente',
    );
    await expect(page.getByTestId('cash-close-empty')).toBeVisible();

    // 8) Ir a SCR-13 (/commissions) como ACCOUNTING: preparar borrador y validar RBAC DEC-012
    await page.goto('/commissions');
    await expect(
      page.getByRole('heading', { name: 'Comisiones y Liquidaciones' }),
    ).toBeVisible();
    await expect(
      page.getByTestId(`commission-entry-row-${orderCashNioNumber}`),
    ).toBeVisible();
    await assertNoTechnicalJargon(page, 'SCR-13 ACCOUNTING');

    // ACCOUNTING NO ve "Registrar nota de ajuste"
    await expect(page.getByTestId('open-adjustment-modal-btn')).toHaveCount(0);

    await page.getByTestId('open-prepare-settlement-btn').click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.getByTestId('prepare-settlement-submit').click();

    await expect(page.getByTestId('commissions-feedback')).toContainText(
      'creada en borrador',
    );
    const feedbackText = await page
      .getByTestId('commissions-feedback')
      .innerText();
    const matchLiq = feedbackText.match(/LIQ-\d{6}/);
    expect(matchLiq).not.toBeNull();
    draftSettlementNumber = matchLiq![0];

    await expect(
      page.getByTestId(`settlement-row-${draftSettlementNumber}`),
    ).toBeVisible();
    // ACCOUNTING NO ve "Aprobar y liquidar" ni botón "Ajuste" en la fila del borrador
    await expect(
      page.getByTestId(`settle-btn-${draftSettlementNumber}`),
    ).toHaveCount(0);
    await expect(
      page.getByTestId(`adjust-settlement-btn-${draftSettlementNumber}`),
    ).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('2. GENERAL_ADMIN: aprueba y liquida en SCR-13, registra nota de ajuste, cobra POS y anula cobro en SCR-14A', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    // 1) SCR-13 como GENERAL_ADMIN: captura + aprobación definitiva + nota de ajuste
    await page.goto('/commissions');
    await page.getByTestId('tab-commissions-settlements').click();
    await expect(
      page.getByTestId(`settle-btn-${draftSettlementNumber}`),
    ).toBeVisible();
    await expect(page.getByTestId('open-adjustment-modal-btn')).toBeVisible();
    await assertNoHorizontalOverflow(page, 'SCR-13 1440px');
    await assertNoTechnicalJargon(page, 'SCR-13 GENERAL_ADMIN');
    await maybeScreenshot(page, '05-scr13-commissions-1440.png', true);

    await page.getByTestId(`settle-btn-${draftSettlementNumber}`).click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.getByTestId('confirm-settle-submit').click();
    await expect(page.getByTestId('commissions-feedback')).toContainText(
      'aprobada y cerrada definitivamente',
    );
    await expect(
      page.getByTestId(`settlement-row-${draftSettlementNumber}`),
    ).toContainText('Liquidada');

    // Nota de ajuste negativa auditada sobre el corte liquidado
    await page
      .getByTestId(`adjust-settlement-btn-${draftSettlementNumber}`)
      .click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page.getByTestId('adjustment-amount').fill('-15.00');
    await page
      .getByTestId('adjustment-reason')
      .fill('Ajuste auditado de prueba E2E');
    await page.getByTestId('adjustment-submit').click();
    await expect(page.getByTestId('commissions-feedback')).toContainText(
      'Nota de ajuste auditada registrada',
    );
    await expect(page.getByText('Ajuste auditado de prueba E2E')).toBeVisible();

    // 2) SCR-14A como GENERAL_ADMIN: abrir sesión, cobrar Pedido 3 con Tarjeta POS C$ y anular cobro
    await page.goto('/cash');
    await page.getByTestId('open-cash-session-btn').click();
    await page.getByTestId('open-session-nio').fill('500.00');
    await page.getByTestId('open-session-usd').fill('0.00');
    await page.getByTestId('open-session-submit').click();
    await expect(page.getByTestId('cash-active-session-panel')).toBeVisible();

    await page.getByTestId(`collect-order-btn-${orderPosNioNumber}`).click();
    // Pre-llenado en Tarjeta POS C$: muestra campo de referencia voucher, SIN campo de monto efectivo
    await expect(page.getByTestId('payment-pos-reference-input')).toBeVisible();
    await expect(page.getByTestId('payment-amount-input')).toHaveCount(0);
    await page.getByTestId('payment-pos-reference-input').fill('AUT-3B2026');
    await page.getByTestId('record-payment-submit').click();
    await expect(page.getByTestId('cash-feedback')).toContainText(
      orderPosNioNumber,
    );

    // Anular cobro (exclusivo GENERAL_ADMIN)
    await page.getByTestId(`void-payment-btn-${orderPosNioNumber}`).click();
    await expect(page.locator('dialog[open]')).toBeVisible();
    await page
      .getByTestId('void-payment-reason')
      .fill('Corrección de prueba en comprobante');
    await page.getByTestId('void-payment-submit').click();
    await expect(page.getByTestId('cash-feedback')).toContainText(
      'anulado correctamente',
    );
    await expect(
      page.getByTestId(`payment-row-${orderPosNioNumber}`),
    ).toContainText('Anulado');

    // Cerrar sesión limpiamente para dejar la base E2E sin sesiones colgadas
    await page.goto('/cash/close');
    await page.getByTestId('close-input-nio').fill('500.00');
    await page.getByTestId('close-input-usd').fill('0.00');
    await page.getByTestId('close-input-pos-nio').fill('0.00');
    await page.getByTestId('close-input-pos-usd').fill('0.00');
    await page.getByTestId('open-confirm-cash-close-btn').click();
    await page.getByTestId('confirm-close-submit').click();
    await expect(page.getByTestId('cash-close-empty')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('3. DRIVER (375×812): ve comisiones reales propias en SCR-20 y queda bloqueado en /commissions, /cash y /cash/close', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'motorizado.sutiaba', 'CgeMoto2026!');
    await expect(page).toHaveURL(/\/driver$/);

    // Bloqueo RBAC: intentar acceder a rutas de Finanzas redirige a /driver
    for (const forbiddenRoute of ['/commissions', '/cash', '/cash/close']) {
      await page.goto(forbiddenRoute);
      await expect(page).toHaveURL(/\/driver$/);
    }

    // SCR-20 (/driver/history) muestra comisiones reales propias
    await page.goto('/driver/history');
    await expect(
      page.getByTestId('driver-history-commissions-card'),
    ).toBeVisible();
    await expect(
      page.getByTestId('driver-history-total-commission'),
    ).not.toHaveText('C$ 0.00');
    await expect(
      page.getByTestId(`driver-history-item-${orderCashNioNumber}`),
    ).toContainText('Liquidada');
    await assertNoHorizontalOverflow(page, 'SCR-20 móvil 375x812');
    await assertNoTechnicalJargon(page, 'SCR-20 móvil 375x812');
    await maybeScreenshot(page, '06-scr20-driver-history-375.png', false);

    expect(pageErrors).toEqual([]);
  });

  test('4. Responsive y copy limpio: 0 overflow horizontal y 0 jerga técnica en los 6 viewports (/commissions, /cash, /cash/close)', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAs(page, 'admin.sutiaba', 'CgeAdmin2026!');
    await expect(page).toHaveURL(/\/dashboard$/);

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 375, height: 812 },
    ];

    for (const route of ['/commissions', '/cash', '/cash/close']) {
      await page.goto(route);
      for (const vp of viewports) {
        await page.setViewportSize(vp);
        await assertNoHorizontalOverflow(
          page,
          `${route} @ ${vp.width}x${vp.height}`,
        );
      }
      await assertNoTechnicalJargon(page, `${route} final`);
    }

    expect(pageErrors).toEqual([]);
  });
});
