// Exercise the normal language controls and inspect the HTML received before React runs.
const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const {writeFileSync} = require("node:fs");
const catalog = require("../apps/web/lib/app-shell/catalog.json");

const origin = new URL(process.env.E2E_WEB_ORIGIN || "https://web-synthetic.test:13443");
const screens = [...catalog.shared.screens, ...catalog.groups.flatMap(group => group.modules.flatMap(module => module.screens))];
const ids = ["G-S01", "M01-S05", "M04-S06", "M05-S01", "M06-S03", "M06-S05", "M10-S01", "M11-S01", "M13-S01", "M02-S01", "M03-S01", "M31-S01"];
const paths = ["/login", "/workforce", "/platform", ...ids.map(id => {
  const screen = screens.find(item => item.id === id);
  assert.ok(screen, id);
  return screen.route;
})];
// This lane has no sign-in service: the home says so. It has no switched-on nursing, laboratory or pharmacy either, so those three
// addresses lead to that home (a page that is off is not shown), which must also arrive in the saved language.
const homeWithoutSignIn = "La connexion hospitalière doit être configurée";
const frenchHeadings = ["Se connecter", homeWithoutSignIn, homeWithoutSignIn,
  "Connexion", "Doublons possibles", "Planification de la sortie",
  "Espace clinique", "Vérification des observations", "Correction d’observation",
  homeWithoutSignIn, homeWithoutSignIn, homeWithoutSignIn,
  "Calendrier des rendez-vous", "File de triage", "Catalogue des modèles"];

/** Waits until the page says it is in this language. Asked from here again and again: the site's own security rule refuses the polling of waitForFunction. */
async function waitForLanguage(page, language) {
  const until = Date.now() + 10000;
  for (;;) {
    const now = await page.evaluate(() => document.documentElement.lang).catch(() => null); // null: the page is just being replaced
    if (now === language) return;
    if (Date.now() > until) throw Error(`the page stayed in "${now}" instead of "${language}"`);
    await new Promise(done => setTimeout(done, 100));
  }
}

async function scanCatalogue(page, language) {
  const entries = screens.map(({id, route}) => ({id, route}));
  return page.evaluate(async ({entries, language}) => {
    let cursor = 0;
    const result = [];
    async function readNext() {
      while (cursor < entries.length) {
        const {id, route} = entries[cursor++];
        const url = new URL(route, location.origin);
        if (url.origin !== location.origin) throw Error("Unexpected catalogue origin");
        const response = await fetch(url, {credentials: "same-origin", cache: "no-store", headers: {Accept: "text/html"}});
        const markup = new DOMParser().parseFromString(await response.text(), "text/html");
        const regions = [...new Set([...markup.querySelectorAll("main[lang],section[lang],[data-refusal][lang]")]
          .map(node => node.lang))];
        result.push({id, language, status: response.status, html: response.headers.get("content-type")?.includes("text/html") === true,
          document: markup.documentElement.lang, regions});
      }
    }
    await Promise.all([readNext(), readNext()]);
    return result.sort((a,b) => a.id.localeCompare(b.id));
  }, {entries, language});
}

async function scan(page, language, results) {
  for (const path of paths) {
    const response = await page.goto(new URL(path, origin).href, {waitUntil: "domcontentloaded"});
    const markup = await response.text();
    const observed = await page.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const main = doc.querySelector("main");
      const shell = doc.querySelector("#app-content");
      return {
        document: doc.documentElement.lang,
        shell: shell?.closest("[lang]")?.lang || null,
        content: main?.closest("[lang]")?.lang || null,
        regions: [...doc.querySelectorAll("main[lang], section[lang], [data-refusal][lang]")].map(el => el.lang),
        // The first heading of the sign-in page is the hospital's name; its form has the translated one.
        heading: (main?.querySelector("[data-login-gate] .gform h2") ?? main?.querySelector("h1"))?.textContent?.trim() || null
      };
    }, markup);
    await waitForLanguage(page, language).catch(() => {});
    const hydrated = await page.evaluate(() => document.documentElement.lang);
    // A large drawn page is sent in parts: its heading is outside <main> in the first answer and takes its place once the page runs.
    if (!observed.heading) observed.heading = (await page.locator("main h1").first().textContent({timeout: 10000}).catch(() => null))?.trim() || null;
    results.push({path, language, status: response.status(), ...observed, hydrated});
  }
}

async function readPreferenceCases(browser, page) {
  const requests = [["/login?lang=fr","fr"], ["/portal?lang=fr","fr"], ["/login?lang=unknown","en"], ["/login?lang=fr&lang=en","en"]];
  const explicit = await page.evaluate(async requests => {
    const results = [];
    for (const [path, expected] of requests) {
      const response = await fetch(path, {cache: "no-store"});
      const doc = new DOMParser().parseFromString(await response.text(), "text/html");
      results.push({path, expected, document: doc.documentElement.lang, content: doc.querySelector("main")?.lang, status: response.status});
    }
    return results;
  }, requests);
  const cookie = (await page.context().cookies(origin.origin)).find(item => item.name === "synq_lang");
  const unchangedAfterPrefetch = cookie?.value === "en" && cookie.path === "/" && cookie.sameSite === "Lax" &&
    cookie.secure === (origin.protocol === "https:") && cookie.domain === origin.hostname;
  const patientEntries = [];
  for (const [query, expected] of [["lang=fr&lang=en","en"],["lang=fr","fr"]]) {
    const response = await page.goto(new URL("/portal/patient?" + query, origin).href, {waitUntil: "networkidle"});
    const server = await page.evaluate(text => new DOMParser().parseFromString(text, "text/html").documentElement.lang, await response.text());
    patientEntries.push({query, expected, status: response.status(), server, loaded: await page.locator("html").getAttribute("lang"),
      content: await page.locator("main").getAttribute("lang")});
  }
  const legacy = await browser.newContext({locale: "en-US", storageState: {
    cookies: [], origins: [{origin: origin.origin, localStorage: [{name: "synq_lang", value: "fr"}]}]
  }});
  try {
    const oldPage = await legacy.newPage();
    await oldPage.goto(new URL("/workforce/workspace/sign-in", origin).href);
    await waitForLanguage(oldPage, "fr");
    const markup = await (await oldPage.reload()).text();
    const migrated = await oldPage.evaluate(html => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      return doc.documentElement.lang === "fr" && doc.querySelector("main h1")?.textContent === "Connexion";
    }, markup);
    return {explicit, unchangedAfterPrefetch, migrated, patientEntries};
  } finally {
    await legacy.close();
  }
}

async function run() {
  assert.ok(origin.protocol === "https:" || origin.hostname === "127.0.0.1");
  assert.ok(!origin.username && !origin.password);
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, headless: true});
  const context = await browser.newContext({locale: "en-US"});
  const page = await context.newPage();
  const errors = [], cases = [], writes = [], catalogue = [];
  page.on("pageerror", error => errors.push(error.name));
  await context.route("**/*", route => {
    const method = route.request().method();
    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
      writes.push(method);
      return route.abort();
    }
    return route.continue();
  });
  try {
    await page.goto(new URL("/login", origin).href);
    await page.getByRole("link", {name: "Passer en français"}).click();
    await waitForLanguage(page, "fr");
    // The page saves the choice once it runs. Leaving in the same instant would lose it, and every page below would rightly arrive in English.
    // Asked from outside the page: its security rules refuse a check that is sent in as text.
    for (let i = 0; i < 120 && (await page.context().cookies(origin.origin)).find(c => c.name === "synq_lang")?.value !== "fr"; i++) await page.waitForTimeout(250);
    await scan(page, "fr", cases);
    if (process.argv.includes("--all-routes")) catalogue.push(...await scanCatalogue(page, "fr"));
    await page.goto(new URL("/workforce", origin).href, {waitUntil: "networkidle"});
    // One menu in the bar holds both languages.
    const languages = page.locator("header details").filter({has: page.locator('button[lang="en"]')});
    await languages.locator("summary").click();
    await languages.locator('button[lang="en"]').click();
    await waitForLanguage(page, "en");
    await scan(page, "en", cases);
    if (process.argv.includes("--all-routes")) catalogue.push(...await scanCatalogue(page, "en"));
    const preferences = await readPreferenceCases(browser, page);
    const failures = cases.filter(r => r.status !== 200 || !r.heading || r.document !== r.language ||
      r.content !== r.language || (r.shell && r.shell !== r.language) || r.regions.some(lang => lang !== r.language) ||
      r.hydrated !== r.language || (r.language === "fr" && r.heading !== frenchHeadings[paths.indexOf(r.path)]));
    const catalogueFailures = catalogue.filter(r => !r.html || r.status !== 200 || r.document !== r.language || r.regions.some(lang => lang !== r.language));
    const result = {browser: browser.version(), cases, catalogue, preferences, failures: failures.map(({path, language}) => ({path, language})), catalogueFailures, errors, writes};
    if (process.env.E2E_LANGUAGE_RESULTS) writeFileSync(process.env.E2E_LANGUAGE_RESULTS, JSON.stringify(result, null, 2));
    console.log(JSON.stringify({cases: cases.length, catalogue: catalogue.length, preferences, failures: result.failures, catalogueFailures, errors, writes}, null, 2));
    assert.deepEqual(result.failures, [], "the document, shell and translated workspace must arrive in the saved language");
    assert.deepEqual(catalogueFailures, [], "registered routes must respect the server-rendered language");
    assert.ok(preferences.explicit.every(r => r.status === 200 && r.content === r.expected && r.document === r.expected));
    assert.ok(preferences.unchangedAfterPrefetch, "a prefetched language link cannot change the saved choice");
    assert.ok(preferences.migrated, "a previously stored choice must reach the next server-rendered page");
    assert.ok(preferences.patientEntries.every(r => r.status === 200 && r.server === r.expected &&
      r.loaded === r.expected && r.content === r.expected), "patient entry must keep the server's language after loading");
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
