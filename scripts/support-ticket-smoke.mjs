import { chromium } from 'playwright';

const base = process.env.WHITE_LION_SMOKE_URL || 'https://koromaalhajiabu.github.io/koroma-leone-sme-business-os/';
const supportUrl = new URL('customer-support/index.html', base.endsWith('/') ? base : base + '/').href;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const pageErrors = [];
page.on('pageerror', error => pageErrors.push(String(error)));

try {
  const response = await page.goto(supportUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(1200);
  const result = await page.evaluate(() => ({
    title: document.title,
    ticketCentre: !!document.querySelector('#support-ticket-centre'),
    requestForm: !!document.querySelector('#st-new-ticket'),
    customerTicketList: !!document.querySelector('#st-customer-list'),
    customerConversation: !!document.querySelector('#st-customer-thread'),
    developerQueue: !!document.querySelector('#st-developer-list'),
    developerConversation: !!document.querySelector('#st-developer-thread'),
    authGate: !!document.querySelector('#st-auth-gate'),
    scriptIncluded: [...document.scripts].some(script => script.src.includes('/support-tickets.js')),
    supportScriptBootstrapped: !!window.__koromaSupportTicketsLoaded,
    pageStatus: document.querySelector('#st-app-status')?.textContent || ''
  }));

  const checks = {
    httpResponseOk: !!response && response.ok(),
    allTicketInterfaceSectionsPresent: result.ticketCentre && result.requestForm &&
      result.customerTicketList && result.customerConversation &&
      result.developerQueue && result.developerConversation,
    supportScriptLoadedAndBootstrapped: result.scriptIncluded && result.supportScriptBootstrapped,
    noUncaughtPageErrors: pageErrors.length === 0
  };
  const failed = Object.entries(checks).filter(([, pass]) => !pass);
  console.log(JSON.stringify({ summary: failed.length ? 'FAIL' : 'PASS', supportUrl, checks, result, pageErrors }, null, 2));
  if (failed.length) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ summary: 'FAIL', supportUrl, error: String(error), pageErrors }, null, 2));
  process.exitCode = 1;
} finally {
  await browser.close();
}
