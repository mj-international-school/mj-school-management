import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";

const server = spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], {
  cwd: process.cwd(), stdio: "ignore"
});
let browser;
try {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try { const response = await fetch("http://127.0.0.1:4173/erp/"); if (response.ok) { ready = true; break; } } catch {}
    await delay(250);
  }
  assert.equal(ready, true, "local app server should start");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:4173/erp/", { waitUntil: "domcontentloaded" });
  await page.locator("#pageTitle").waitFor({ state: "attached" });
  assert.equal(await page.locator("#pageTitle").textContent(), "Overview");
  await page.getByText("Independent ERP · Secure sign in").waitFor();
  await page.locator("#login input[name=email]").waitFor();
  await page.locator("#login input[name=password]").waitFor();
  await page.locator("#login button[type=submit]").waitFor();

  for (const width of [360, 390, 560, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(50);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
      login: document.querySelector("#login").getBoundingClientRect().width
    }));
    assert.ok(dimensions.document <= dimensions.viewport + 1,
      `horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`);
    assert.ok(dimensions.login > 0 && dimensions.login <= width,
      `login panel should fit viewport at ${width}px`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator("#login").isVisible(), true);
  assert.equal(await page.locator("#workspace").isVisible(), false);
  console.log("Browser smoke tests passed: app entry, sign-in controls, and responsive layout at 360, 390, 560, 768, 1024 and 1366px.");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
