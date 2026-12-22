// Real, unsigned browser against an isolated Next application. Never run against a hospital.
const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright");
const catalog = require("../apps/web/lib/app-shell/catalog.json");
const origin = new URL(process.env.MEDICURIA_UI_BASE_URL || "http://127.0.0.1:3000");
assert.equal(origin.hostname, "127.0.0.1");
// Old addresses with a path of their own. The 16 billing and portal ones choose a tab with "?screen=" and are checked by
// tests/human_readable_workforce_routes.browser.mjs and tests/legacy_coded_redirect_matrix.test.mjs.
const screens = catalog.groups.flatMap(group => group.modules.flatMap(module => module.screens)).filter(screen => screen.legacyRoute && !screen.legacyRoute.includes("?"));
assert.equal(screens.length, 45);
// Blood bank (M15) and devices (M36) are on by the owner's order of 11 December 2026 (issue71-module-gate.mjs); specialties (M17) and insurance (M20) are not.
// This job starts the application with no module authorised. A gated module that is switched off is never shown: its plain address leads to the
// staff home. Its old address must still lead, in one step, to the plain address. The other screens open.
let gated = new Set();
const api = ["/api/blood-bank/proxy/units", "/api/specialty/proxy/list", "/api/insurance/proxy/claims", "/api/devices-and-gateways/proxy/devices", "/api/identity-and-access/screens/audit", "/api/offline/proxy/status", "/api/fleet/proxy/cells", "/api/reliability/proxy/health-board"];

async function run() {
  const {moduleAuthorized} = await import("../apps/web/lib/issue71-module-gate.mjs");
  gated = new Set(catalog.groups.flatMap(group => group.modules).filter(module => module.gated && !moduleAuthorized(module.id, {})).flatMap(module => module.screens.map(screen => screen.id)));
  assert.equal(screens.filter(screen => gated.has(screen.id)).length, 11);
  const executablePath = process.env.MEDICURIA_CHROMIUM_EXECUTABLE;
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
          assert.doesNotMatch(screen.route, /^\/workforce\/clinical\//, screen.id + " has a plain-word address");
          if (gated.has(screen.id)) {
            const step = await page.request.get(origin.origin + screen.legacyRoute + "?lang=" + language, {maxRedirects: 0});
            assert.equal(step.status(), 307, screen.id);
            const to = new URL(step.headers().location, origin.origin);
            assert.equal(to.pathname, screen.route, screen.id);
            assert.equal(to.searchParams.get("lang"), language);
            await page.goto(to.href);
            await page.waitForURL(url => url.pathname === "/workforce");
            await page.locator('[data-shell-home="workforce"]').first().waitFor();
            assert.equal(await page.locator('#app-content [data-screen-id="' + screen.id + '"]:not(a)').count(), 0, screen.id + " is switched off and must not be shown");
            continue;
          }
          const response = await page.goto(origin.origin + screen.legacyRoute + "?lang=" + language);
          assert.equal(response.status(), 200, screen.id);
          const hop = response.request().redirectedFrom();
          assert.ok(hop && !hop.redirectedFrom(), screen.id + " must redirect exactly once");
          assert.equal((await hop.response()).status(), 307, screen.id);
          const final = new URL(page.url());
          assert.equal(final.pathname, screen.route, screen.id);
          assert.equal(final.searchParams.get("lang"), language);
          const marker = page.locator('#app-content [data-screen-id="' + screen.id + '"]:not(a)');
          await marker.waitFor({state: "visible"});
          // One shell (32b074062): a page no longer repeats the menu, so the workstation has no link to itself and no second menu of its own.
          assert.equal(await page.locator('#app-content a[aria-current="page"]').count(), 0, screen.id + " repeats the menu inside the page");
          assert.equal(await page.locator(".syn-route-lang").count(), 0, screen.id);
          await page.waitForFunction(lang => document.documentElement.lang === lang, language);
          const title = await page.locator("#app-content h1").first().innerText();
          assert.ok(title.trim(), screen.id);
          if (language === "fr") assert.notEqual(title, titles.get(screen.id), screen.id + " must use the French title");
          titles.set(screen.id, title);
        }
        for (const directory of ["blood-bank", "specialties", "insurance", "access-admin", "devices"]) {
          const response = await page.goto(origin.origin + "/workforce/" + directory + "/M99-S01");
          assert.equal(response.status(), 404, directory + " must refuse an unknown screen");
        }
        const episode = "17200000-0000-4000-8000-000000000001";
        await page.goto(origin.origin + "/workforce/specialties/M17-S03?episode=" + episode + "&lang=" + language);
        await page.waitForURL(url => url.pathname === "/workforce");
        assert.ok(!page.url().includes(episode), "a refused old link does not leave the episode in the address");
        for (const path of api) {
          const {status, error} = await page.evaluate(async path => {
            const result = await fetch(path, {cache: "no-store"});
            return {status: result.status, error: (await result.json()).error};
          }, path);
          assert.ok([401, 403, 503].includes(status) && typeof error === "string", path + " must refuse the unsigned request");
        }
        await page.goto(origin.origin + "/workforce/workspace/session-locked");
        await page.getByText(language === "fr" ? "Aucune session du personnel n’a été trouvée dans ce navigateur." : "No staff session was found in this browser.").waitFor();
        assert.deepEqual(writes, []);
        assert.deepEqual(errors, []);
        console.log(language + " passed: 34 workstations open, 11 switched-off ones refused, 45 single redirects with query, unknown screens refused, a refused old episode link leaves no episode in the address, eight service refusals, unsigned session lock");
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
