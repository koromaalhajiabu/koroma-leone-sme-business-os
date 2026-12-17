import { chromium } from "playwright";

const base = process.env.WHITE_LION_SMOKE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({ headless: true });
const errors = [];
const failedAssets = [];

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    const url = response.url();
    if (url.startsWith(base) && response.status() >= 400 &&
        (url.includes("bookkeeping.js") || url.includes("bookkeeping.css"))) {
      failedAssets.push({ url, status: response.status() });
    }
  });

  const response = await page.goto(base, { waitUntil: "domcontentloaded" });
  if (!response || !response.ok()) throw new Error("SME Business OS page did not load successfully.");
  await page.waitForFunction(
    () => typeof window.KoromaBookkeeping?.render === "function",
    { timeout: 15000 }
  );

  const nav = await page.locator('[data-page="bookkeeping"]').count();
  if (nav !== 1) throw new Error("Expected exactly one Bookkeeping & Accounting navigation entry.");

  const assets = await page.evaluate(async () => {
    const js = await fetch("./bookkeeping.js?v=2", { cache: "no-store" });
    const css = await fetch("./bookkeeping.css?v=1", { cache: "no-store" });
    return { js: js.status, css: css.status };
  });
  if (assets.js !== 200 || assets.css !== 200) {
    throw new Error("Bookkeeping assets did not load: " + JSON.stringify(assets));
  }

  await page.evaluate(async () => {
    if (typeof window.KoromaBookkeeping?.render !== "function") {
      throw new Error("Bookkeeping render entry point is not available.");
    }
    await window.KoromaBookkeeping.render();
  });
  await page.waitForFunction(
    () => document.querySelector(".klt-bk") !== null,
    { timeout: 10000 }
  );

  const layout = await page.evaluate(() => {
    const root = document.querySelector(".klt-bk");
    const style = getComputedStyle(root);
    return {
      viewport: { width: innerWidth, height: innerHeight },
      rootWidth: root.getBoundingClientRect().width,
      overflowX: document.documentElement.scrollWidth > innerWidth,
      font: style.fontFamily
    };
  });
  if (layout.overflowX) throw new Error("Bookkeeping screen creates horizontal page overflow on a mobile viewport.");
  if (errors.length) throw new Error("Browser JavaScript errors: " + errors.join(" | "));
  if (failedAssets.length) throw new Error("Bookkeeping asset failures: " + JSON.stringify(failedAssets));

  console.log(JSON.stringify({ result: "passed", assets, navigationEntries: nav, layout }, null, 2));
} finally {
  await browser.close();
}
