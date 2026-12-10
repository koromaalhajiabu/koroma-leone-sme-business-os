import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base = process.env.WHITE_LION_SMOKE_URL || 'http://127.0.0.1:4173/';
const errors = [];
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));

  // Keep this a deterministic interface smoke test: backend authentication and
  // student data are validated separately against Supabase's row-level policies.
  await page.route('**/academy.js*', route => route.fulfill({
    status: 200, contentType: 'application/javascript; charset=utf-8', body: ''
  }));
  const studentResponse = await page.goto(new URL('academy.html', base).href, { waitUntil: 'domcontentloaded' });
  assert.equal(studentResponse?.status(), 200, 'student academy page should load');
  await page.locator('.hero h1').waitFor();
  assert.match(await page.locator('.hero h1').innerText(), /Build knowledge/i);
  assert.equal(await page.locator('#courseCatalogue').count(), 1);
  assert.equal(await page.locator('#accountButton').count(), 1);
  assert.equal(await page.locator('a[href="./academy-admin.html"]').count(), 1);
  const studentOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(studentOverflow, false, 'student academy should not overflow at mobile width');

  await page.route('**/academy-admin.js*', route => route.fulfill({
    status: 200, contentType: 'application/javascript; charset=utf-8', body: ''
  }));
  const adminResponse = await page.goto(new URL('academy-admin.html', base).href, { waitUntil: 'domcontentloaded' });
  assert.equal(adminResponse?.status(), 200, 'administrator portal should load');
  assert.match(await page.locator('.hero h1').innerText(), /Digital Academy Administration/i);
  assert.equal(await page.locator('#loginPanel').count(), 1);
  assert.equal(await page.locator('#loginForm input[name="email"]').count(), 1);
  const adminOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(adminOverflow, false, 'administrator portal should not overflow at mobile width');
  assert.deepEqual(errors, [], 'academy pages should not raise browser runtime errors');

  console.log(JSON.stringify({
    studentPage: 'passed',
    administratorPage: 'passed',
    viewport: '390x844',
    horizontalOverflow: false,
    pageErrors: errors
  }, null, 2));
} finally {
  await browser.close();
}
