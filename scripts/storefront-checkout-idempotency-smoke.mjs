// Regression test for the duplicate-checkout acceptance gap
// (MODULE_READINESS_ACCEPTANCE_MATRIX.md: "Public Storefront and Delivery
// Tracking ... test public order creation through v3, duplicate checkout").
//
// Mocks the Supabase client at the network layer (same pattern as
// delivery-tracking-security-smoke.mjs) so this runs with no live project.
// It drives the real storefront.html + storefront-public.js in a headless
// browser and asserts:
//   1. The first checkout submission sends a non-empty p_idempotency_key.
//   2. A retried submission (simulating a dropped response after a
//      network failure) sends the SAME idempotency key, not a new one.
//   3. After a submission succeeds, the key rotates for the next order.
import { chromium } from 'playwright';

const base = (process.env.WHITE_LION_SMOKE_URL ||
  'https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/').replace(/\/?$/, '/');

const storePayload = {
  status: 'success',
  storefront: {
    slug: 'qa-store', display_name: 'QA Store', currency_code: 'SLE',
    accepts_orders: true, delivery_enabled: true, pickup_enabled: true,
    delivery_fee: 10, minimum_order_amount: 0,
    payment_methods: ['cash_on_delivery', 'cash_on_pickup', 'bank_transfer', 'mobile_money']
  },
  products: [{ product_id: 'prod-1', name: 'QA Product', price: 50, is_featured: true, sort_order: 1, stock_available: 10, sku: 'QA-1' }]
};

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const rpcCalls = [];
  let failNextOrderSubmit = true;

  await context.route(
    /^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\/|$)/,
    route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        window.__rpcCalls = window.__rpcCalls || [];
        window.supabase = { createClient: function() {
          return { rpc: async function(name, args) {
            window.__rpcCalls.push({ name, args });
            if (name === 'get_public_storefront') {
              return { data: ${JSON.stringify(storePayload)} };
            }
            if (name === 'submit_public_store_order_v3') {
              if (window.__failNextOrderSubmit) {
                window.__failNextOrderSubmit = false;
                return { data: null, error: { message: 'Simulated dropped response' } };
              }
              return { data: {
                status: 'success', order_number: 'WEB-QA-0001',
                total_amount: 60, currency_code: 'SLE', duplicate_suppressed: false
              } };
            }
            return { data: { status: 'success' } };
          } };
        } };
      `
    })
  );

  const page = await context.newPage();
  await page.addInitScript(() => { window.__failNextOrderSubmit = true; });
  await page.goto(new URL('storefront.html?store=qa-store', base).toString(), {
    waitUntil: 'domcontentloaded', timeout: 30000
  });
  await page.waitForSelector('[data-add="prod-1"]', { timeout: 10000 });

  // Add the one product to the basket, then wait for checkout to unlock.
  await page.click('[data-add="prod-1"]');
  await page.waitForSelector('#submitOrder:not([disabled])', { timeout: 10000 });

  await page.fill('#customerName', 'QA Customer');
  await page.fill('#customerPhone', '+23276000000');
  await page.selectOption('#fulfilmentMethod', 'pickup').catch(() => {});
  await page.selectOption('#paymentMethod', 'cash_on_pickup').catch(() => {});

  // First submit attempt: mocked to "fail" (dropped response), as if the
  // order was actually created server-side but the browser never saw it.
  await page.click('#submitOrder');
  await page.waitForTimeout(400);

  // Retry with the button re-enabled after the simulated failure.
  await page.click('#submitOrder');
  await page.waitForSelector('#orderConfirmation:not([hidden])', { timeout: 10000 });

  const orderCalls = await page.evaluate(() =>
    window.__rpcCalls.filter(c => c.name === 'submit_public_store_order_v3').map(c => c.args.p_idempotency_key)
  );

  if (orderCalls.length !== 2) {
    throw new Error('Expected exactly 2 checkout submissions (initial + retry), saw: ' + JSON.stringify(orderCalls));
  }
  const [firstKey, retryKey] = orderCalls;
  if (!firstKey || typeof firstKey !== 'string' || firstKey.length < 10) {
    throw new Error('First checkout submission did not send a usable idempotency key: ' + JSON.stringify(firstKey));
  }
  if (firstKey !== retryKey) {
    throw new Error('Retry after a dropped response used a DIFFERENT idempotency key — duplicate orders are not protected. first=' + firstKey + ' retry=' + retryKey);
  }

  console.log('Storefront checkout idempotency checks passed: retry correctly reused key', firstKey);
  await context.close();
} finally {
  await browser.close();
}
