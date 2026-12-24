/**
 * An archived design page opened in a real browser cannot be made to insert foreign content through its address.
 * Needs Chrome or Chromium; no running service.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright');
const html = fileURLToPath(new URL('../docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_UIUX_WP02_Shell_Reference_r0.3.html', import.meta.url));
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] }
  : { headless: true });
let screens = 0;
let attacks = 0;
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const locale of ['en', 'fr']) {
      await page.goto(pathToFileURL(html).href);
      const ids = await page.evaluate(() => data.contracts.map(contract => contract.id));
      for (const id of ids) {
        await page.evaluate(({ id, locale }) => { lang = locale; navigate(id, true); }, { id, locale });
        assert.equal(await page.locator('main h1').count(), 1);
        assert.ok((await page.locator('main h1').textContent()).trim());
        screens++;
      }
      for (const target of ['action', 'navigation', 'contract']) {
        await page.goto(pathToFileURL(html).href);
        const result = await page.evaluate(({ target, locale }) => {
          lang = locale;
          const attack = '\"><img class="injected-preview-node" src="missing-preview-image" onerror="window.__previewXss=1">';
          window.__previewXss = 0;
          if (target === 'action') {
            root.innerHTML = button('Safe label', attack, attack);
            return { action: root.querySelector('button').getAttribute('data-act'), attack };
          }
          if (target === 'navigation') data.nav.physician[0].screen = attack;
          if (target === 'contract') data.contracts.find(contract => contract.id !== 'G-S01').id = attack;
          render();
          // Exercise both reported innerHTML sinks, including the auth-only branch.
          if (target === 'contract') navigate('G-S01', true);
          return { action: null, attack };
        }, { target, locale });
        if (target === 'action') assert.equal(result.action, result.attack);
        assert.equal(await page.locator('.injected-preview-node').count(), 0);
        assert.equal(await page.evaluate(() => window.__previewXss), 0);
        attacks++;
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: 'PASS', screenRenders: screens, injectionCases: attacks, locales: ['en', 'fr'], widths: [390, 1280], pageErrors: errors.length }));
} finally {
  await browser.close();
}
