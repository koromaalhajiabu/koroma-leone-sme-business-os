import { chromium } from 'playwright';

const base = (process.env.WHITE_LION_SMOKE_URL ||
  'https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/').replace(/\/?$/, '/');

const xssPayload = '<svg onload=window.__trackingXss=true>';
const privateAddress = 'PRIVATE-ADDRESS-MUST-NOT-RENDER';
const privateRider = 'PRIVATE-RIDER-NAME-MUST-NOT-RENDER';
const privatePhone = '+23200000000';
const privateNote = 'PRIVATE-EVENT-NOTE-MUST-NOT-RENDER';
const payload = {
  status: 'success',
  tracking: {
    order_number: 'SECURITY-QA ' + xssPayload,
    delivery_status: 'in_transit',
    tracking_code: 'QA-TRACKING-CODE',
    rider_assigned: true,
    delivery_address: privateAddress,
    rider_name: privateRider,
    rider_phone: privatePhone,
    events: [{
      status: 'delivered',
      at: '2026-11-25T12:00:00Z',
      note: privateNote
    }]
  }
};

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => { window.__trackingXss = false; });
  await context.route(
    /^https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2(?:\/|$)/,
    route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: 'window.supabase={createClient:function(){return {rpc:async function(){return {data:' +
        JSON.stringify(payload) + '};}};}};'
    })
  );
  const page = await context.newPage();
  await page.goto(new URL('delivery-tracking.html?code=SECURITY-QA', base).toString(), {
    waitUntil: 'domcontentloaded',
    timeout: 30000
  });
  await page.waitForSelector('#result h2', { timeout: 10000 });
  const result = await page.evaluate(() => {
    const rendered = document.querySelector('#result')?.textContent || '';
    return {
      executed: window.__trackingXss,
      injectedElements: document.querySelectorAll('#result img, #result svg, #result script').length,
      literalXssPayloadRenderedAsText: rendered.includes('<svg onload=window.__trackingXss=true>'),
      orderRendered: document.querySelector('#result h2')?.textContent === 'Order SECURITY-QA <svg onload=window.__trackingXss=true>',
      riderAssignmentRendered: rendered.includes('A delivery rider has been assigned.'),
      privateAddressRendered: rendered.includes('PRIVATE-ADDRESS-MUST-NOT-RENDER'),
      privateRiderRendered: rendered.includes('PRIVATE-RIDER-NAME-MUST-NOT-RENDER'),
      privatePhoneRendered: rendered.includes('+23200000000'),
      privateNoteRendered: rendered.includes('PRIVATE-EVENT-NOTE-MUST-NOT-RENDER')
    };
  });
  if (result.executed || result.injectedElements !== 0 ||
      !result.literalXssPayloadRenderedAsText || !result.orderRendered ||
      !result.riderAssignmentRendered || result.privateAddressRendered ||
      result.privateRiderRendered || result.privatePhoneRendered || result.privateNoteRendered) {
    throw new Error('Delivery tracking privacy/XSS regression detected: ' + JSON.stringify(result));
  }
  console.log('Delivery tracking privacy and XSS checks passed:', JSON.stringify(result));
  await context.close();
} finally {
  await browser.close();
}
