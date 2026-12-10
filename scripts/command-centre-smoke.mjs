import { chromium } from 'playwright';

const base = process.env.WHITE_LION_SMOKE_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const failures = [];
const check = (name, pass, details = {}) => {
  console.log(JSON.stringify({ name, pass: Boolean(pass), ...details }));
  if (!pass) failures.push(name);
};
page.on('pageerror', error => failures.push('page error: ' + String(error)));
try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('#kltCommandTrigger', { timeout: 20000 });
  check('premium command trigger is present on mobile', await page.locator('#kltCommandTrigger').isVisible());
  await page.locator('#kltCommandTrigger').click();
  await page.waitForSelector('#kltCommandOverlay:not([hidden])', { timeout: 5000 });
  check('command dialog opens and exposes accessible search', await page.locator('#kltCommandInput').isVisible());
  await page.locator('#kltCommandInput').fill('sales');
  const result = page.locator('#kltCommandResults .klt-command-item').first();
  const label = await result.locator('.klt-command-copy b').textContent().catch(() => '');
  check('search filters existing workspace navigation', /sales/i.test(label || ''));
  await page.keyboard.press('Escape');
  check('Escape closes the command dialog', await page.locator('#kltCommandOverlay').isHidden());
  await page.keyboard.press('Control+k');
  check('Ctrl+K opens the command dialog', await page.locator('#kltCommandOverlay').isVisible());
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  check('command trigger remains available on desktop', await page.locator('#kltCommandTrigger').isVisible());
} catch (error) {
  failures.push('command centre smoke exception: ' + String(error.stack || error));
} finally {
  await browser.close();
}
console.log(JSON.stringify({ summary: failures.length ? 'FAIL' : 'PASS', failures }));
if (failures.length) process.exitCode = 1;
