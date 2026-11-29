// Read-only role-home journeys on the installed synthetic desktop.
const assert = require("node:assert/strict");
const {writeFileSync} = require("node:fs");
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const {DEMO_ROLES} = require("../apps/web/lib/demo-login.mjs");
const catalog = require("../apps/web/lib/app-shell/catalog.json");

const origin = "https://web-synthetic.test:13443";
const roles = {procurement: "M21-S01", stores: "M22-S01", facilities: "M23-S01", dietitian: "M26-S01", doctor: "M05-S01"};
const worklistReads = {procurement: "/api/operations/proxy/M21/items", stores: "/api/operations/proxy/M22/items",
  facilities: "/api/operations/proxy/M23/items", dietitian: "/api/nutrition/proxy/worklist"};
const routes = new Map(catalog.groups.flatMap(group => group.modules.flatMap(module =>
  module.screens.map(screen => [screen.id, screen.route]))));
const observe = process.argv.includes("--observe");

async function signIn(page, role, language) {
  const identity = DEMO_ROLES.find(account => account.id === role);
  await page.goto(origin + "/login?lang=" + language);
  const card = page.locator('button[data-demo-role="' + role + '"]');
  if (!await card.isVisible()) await page.locator("details").filter({has: card}).locator("summary").click();
  await card.click();
  await page.waitForFunction(persona => location.hostname === "web-synthetic.test" && location.pathname.startsWith("/workforce") ||
    location.hostname === "oidc-synthetic.test" && document.querySelector('button[data-persona="' + persona + '"]'), identity.persona);
  if (new URL(page.url()).hostname === "oidc-synthetic.test") {
    const account = page.locator('button[data-persona="' + identity.persona + '"]');
    if (!await account.isVisible()) await page.locator("details").filter({has: account}).locator("summary").click();
    await account.click();
  }
  await page.waitForURL(url => url.origin === origin && url.pathname.startsWith("/workforce"));
}

async function run() {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, headless: true});
  const cases = [], scriptErrors = [], blockedWrites = [];
  try {
    for (const language of ["en","fr"]) for (const [role, screen] of Object.entries(roles)) {
      const width = language === "fr" ? 320 : 1440;
      const context = await browser.newContext({locale: language === "fr" ? "fr-FR" : "en-US", viewport: {width, height: 900}});
      let step = "sign-in";
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on("pageerror", error => scriptErrors.push({role, type: error.name}));
        await context.route("**/*", route => {
          const request = route.request(), url = new URL(request.url());
          if (["GET","HEAD","OPTIONS"].includes(request.method()) ||
            request.method() === "POST" && (url.hostname === "oidc-synthetic.test" ||
            url.origin === origin && url.pathname === "/api/operations/auth/demo-start")) return route.continue();
          blockedWrites.push({role, method: request.method()});
          return route.abort();
        });
        await signIn(page, role, language);
        step = "workspace home";
        const status = (await page.goto(origin + "/workforce")).status();
        const home = page.locator('main[data-shell-home="workforce"]');
        await home.waitFor();
        const target = routes.get(screen);
        const observation = await home.evaluate((main, target) => {
          const tasks = main.querySelector("#workspace-tasks")?.closest("section");
          const overview = main.querySelector("#workspace-overview")?.closest("section");
          const primary = [...tasks.querySelectorAll("ul a")].filter(link => !link.closest("details"));
          const start = primary.find(link => link.getAttribute("href") === target);
          return {language: main.lang, primary: primary.map(link => link.getAttribute("href")),
            startAvailable: !!start, fontPx: start ? getComputedStyle(start).fontSize : null,
            overviewPresent: !!overview, tasksBeforeOverview: !overview || !!(tasks.compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING),
            fits: document.documentElement.scrollWidth <= innerWidth + 1};
        }, target);
        let clicked = false, worklistStatus = null, worklistError = null, refusalPanel = null;
        if (observation.startAvailable) {
          step = "open task";
          const primary = home.locator('a[href="' + target + '"]:not(details a)').first();
          const endpoint = worklistReads[role];
          const read = endpoint ? page.waitForResponse(response => response.request().method() === "GET" &&
            new URL(response.url()).pathname === endpoint).then(async response => {
              const status = response.status();
              const refusal = status >= 400 ? await response.json().catch(() => null) : null;
              const code = typeof refusal?.error === "string" && /^[a-z_]{1,80}$/.test(refusal.error) ? refusal.error : null;
              return {status, code};
            }).catch(() => null) : null;
          await primary.click();
          await page.waitForURL(url => url.origin === origin && url.pathname + url.search === target);
          await page.locator("#app-content h1").first().waitFor();
          const result = await read;
          worklistStatus = result?.status ?? null;
          worklistError = result?.code ?? null;
          if (worklistStatus === 403) {
            const panel = page.locator("#app-content [data-refusal]").first();
            await panel.waitFor();
            refusalPanel = await panel.evaluate(element => ({
              kind: element.dataset.refusal, language: element.lang, title: element.querySelector("h2")?.textContent,
            }));
          }
          clicked = true;
        }
        cases.push({role, screen, expectedLanguage: language, width, status, ...observation, clicked, worklistStatus, worklistError, refusalPanel});
      } catch (error) {
        cases.push({role, screen, expectedLanguage: language, width, failedStep: step, errorType: error.name});
      } finally { await context.close(); }
    }
    const result = {browser: browser.version(), observationOnly: observe, cases, scriptErrors, blockedWrites};
    if (process.env.E2E_HOME_RESULTS) writeFileSync(process.env.E2E_HOME_RESULTS,JSON.stringify(result,null,2));
    console.log(JSON.stringify(result));
    assert.deepEqual(scriptErrors, []);
    assert.deepEqual(blockedWrites, []);
    assert.deepEqual(cases.filter(row => row.failedStep), [], "incomplete role journeys");
    if (!observe) {
      for (const row of cases) {
        assert.equal(row.status, 200);
        assert.equal(row.language, row.expectedLanguage);
        assert.ok(row.fits && row.tasksBeforeOverview, row.role + " task placement");
        assert.ok(row.clicked && row.fontPx === "20px", row.role + " primary start");
        if (row.worklistError === "workforce_shift_inactive") {
          assert.equal(row.refusalPanel?.kind, "shift");
          assert.equal(row.refusalPanel.language, row.expectedLanguage);
          assert.equal(row.refusalPanel.title, row.expectedLanguage === "fr"
            ? "Aucune période de travail active pour cet espace" : "No active shift for this workspace");
        }
      }
      const unavailable = cases.filter(row => worklistReads[row.role] && row.worklistStatus !== 200)
        .map(({role, expectedLanguage, worklistStatus, worklistError}) => ({role, language:expectedLanguage, status:worklistStatus, reason:worklistError}));
      assert.deepEqual(unavailable, [], "positive worklist access requires an active authorized shift");
    }
  } finally { await browser.close(); }
}
run().catch(error => {console.error(error.message); process.exitCode = 1;});
