// Real, unsigned browser against an isolated Next application. Never run against a hospital.
const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright");
const catalog = require("../apps/web/lib/app-shell/catalog.json");
const origin = new URL(process.env.SYNQORIA_UI_BASE_URL || "http://127.0.0.1:3000");
assert.equal(origin.hostname, "127.0.0.1");
const screens = catalog.groups.flatMap(group => group.modules.flatMap(module => module.screens)).filter(screen => screen.legacyRoute);
assert.equal(screens.length, 23);
const api = ["/api/m33/screens/audit", "/api/offline/proxy/status", "/api/fleet/proxy/cells", "/api/reliability/proxy/health-board"];

async function run() {
  const executablePath = process.env.SYNQORIA_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({headless: true, ...(executablePath ? {executablePath} : {})});
  const titles = new Map();
  try {
    for (const language of ["en", "fr"]) {
      const context = await browser.newContext({locale: language, viewport: {width: language === "fr" ? 375 : 1440, height: 900}});
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", error => errors.push(error.name));
        const writes = [];
        page.on("request", request => { if (new URL(request.url()).origin === origin.origin && request.method() === "POST") writes.push(new URL(request.url()).pathname); });
        for (const screen of screens) {
          assert.equal(screen.route, "/workforce/clinical/" + screen.id);
          const response = await page.goto(origin.origin + screen.legacyRoute + "?lang=" + language);
          assert.equal(response.status(), 200, screen.id);
          const final = new URL(page.url());
          assert.equal(final.pathname, screen.route, screen.id);
          assert.equal(final.searchParams.get("lang"), language);
          const marker = page.locator('#app-content [data-screen-id="' + screen.id + '"]:not(a)');
          await marker.waitFor({state: "visible"});
          await page.locator('#app-content a[aria-current="page"][href="' + screen.route + '"]').waitFor({state: "visible"});
          assert.equal(await page.locator(".syn-route-lang").count(), 0, screen.id);
          await page.waitForFunction(lang => document.documentElement.lang === lang, language);
          const title = await page.locator("#app-content h1").first().innerText();
          assert.ok(title.trim(), screen.id);
          if (language === "fr") assert.notEqual(title, titles.get(screen.id), screen.id + " must use the French title");
          titles.set(screen.id, title);
        }
        for (const path of api) {
          const {status, error} = await page.evaluate(async path => {
            const result = await fetch(path, {cache: "no-store"});
            return {status: result.status, error: (await result.json()).error};
          }, path);
          assert.ok([401, 403, 503].includes(status) && typeof error === "string", path + " must refuse the unsigned request");
        }
        await page.goto(origin.origin + "/workforce/clinical/G-S07");
        await page.getByText(language === "fr" ? "Aucune session du personnel n’a été trouvée dans ce navigateur." : "No staff session was found in this browser.").waitFor();
        assert.deepEqual(writes, []);
        assert.deepEqual(errors, []);
        console.log(language + " passed: 23 canonical workstations, 23 redirects with query, four service refusals, unsigned session lock");
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });

