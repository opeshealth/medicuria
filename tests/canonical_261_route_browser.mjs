/**
 * Opens every registered staff screen in a real browser and checks that its address answers with a page, without a server error or a
 * wrong redirect.
 * Needs a running web app (MEDICURIA_UI_BASE_URL) and Chromium.
 */
import { screenEvidenceName } from "./helpers/screen-evidence-name.cjs";
import {moduleAuthorized} from "../apps/web/lib/issue71-module-gate.mjs";
import {screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {tmpdir} from "node:os";
import {chromium} from "playwright";

const readJSON = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const registry = readJSON("registers/canonical-screens.json").screen_register;
const routeRegister = readJSON("registers/screen-routes.json").screens;
const catalog = readJSON("apps/web/lib/app-shell/catalog.json");
const catalogScreens = [...catalog.shared.screens, ...catalog.groups.flatMap(group => group.modules.flatMap(module => module.screens))];
const destinations = new Map(catalogScreens.map(screen => [screen.id, screen.route]));
const routerSource = readFileSync(new URL("../apps/web/app/workforce/clinical/[screenId]/page.tsx", import.meta.url), "utf8");
// Existing document destinations are declared by the canonical router, not inferred from old implementation counts.
const documentRedirects = new Map([...routerSource.matchAll(/if\(screenId==="([A-Z0-9-]+)"\)redirect\("([^"]+)"\)/g)].map(match => [match[1], match[2]]));
assert.equal(registry.length, 273); // M39 and M40 joined the register after the first 261 screens
for (const rows of [registry.map(screen => screen.id), routeRegister.map(screen => screen.screen_id), catalogScreens.map(screen => screen.id)]) {
  assert.equal(new Set(rows).size, registry.length);
  assert.deepEqual([...rows].sort(), registry.map(screen => screen.id).sort());
}
for (const screen of routeRegister) assert.equal(screen.route, destinations.get(screen.screen_id));

const origin = new URL(process.env.MEDICURIA_UI_BASE_URL || "http://127.0.0.1:3000");
assert.ok(["http:", "https:"].includes(origin.protocol) && !origin.username && !origin.password);
assert.equal(origin.pathname, "/");
const base = origin.origin;
const folder = process.env.MEDICURIA_ROUTE_EVIDENCE_DIR || resolve(tmpdir(), "medicuria-261-route-evidence");
mkdirSync(folder, {recursive: true});
const startedAt = Date.now();
const errors = [], httpResults = [], browserResults = [], viewportResults = [], homeResults = [], samples = [];
let unknownRouteStatus = null, responsiveScreens = [];
const representatives = new Map();
for (const screen of registry) if (!representatives.has(screen.layout)) representatives.set(screen.layout, screen);
// The application under test runs with no module authorised. A screen of a gated module that is switched off is never shown: its address leads to the
// staff home (?refused=1), and nowhere else (operational page, statuses "off"). Every other screen opens at its own address.
const switchedOff = new Set(catalog.groups.flatMap(group => group.modules).filter(module => module.gated && !moduleAuthorized(module.id, {})).flatMap(module => module.screens.map(screen => screen.id)));
assert.equal(switchedOff.size, 86); // M07 to M14, M17 and M20; a new gate decision changes this number on purpose
const REFUSED = "/workforce?refused=1";
const legacyRoute = screen => "/workforce/clinical/" + screen.id;
const publicURL = value => { const url = new URL(value, base); return url.pathname + url.search; };
const safeError = error => String(error.message || error).replace(/[0-9a-f]{8}-(?:[0-9a-f-]{27,})/gi, "[id]").replace(/https?:\/\/[^\s]+/g, "[url]").slice(0, 180);
function validDestination(screen, value) {
  const target = new URL(value, base);
  if (target.origin !== base || target.username || target.password || target.hash) return false;
  if (switchedOff.has(screen.id) && publicURL(target) === REFUSED) return true;
  const allowed = [legacyRoute(screen), destinations.get(screen.id), documentRedirects.get(screen.id)].filter(Boolean);
  return allowed.some(route => publicURL(route) === publicURL(target));
}
function recordFailure(id, issue, extra = {}) { errors.push({id, issue, ...extra}); }

async function checkHTTP(screen) {
  let url = new URL(legacyRoute(screen), base);
  const redirects = [];
  try {
    for (let hop = 0; hop < 4; hop++) {
      const response = await fetch(url, {redirect: "manual", headers: {Accept: "text/html"}, signal: AbortSignal.timeout(10000)});
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        assert.ok(location && validDestination(screen, new URL(location, url)), "redirect must be this screen's same-origin canonical destination");
        redirects.push({status: response.status, location: publicURL(new URL(location, url))});
        url = new URL(location, url);
        continue;
      }
      const type = response.headers.get("content-type") || "";
      assert.ok([200, 401, 403].includes(response.status), "unexpected route HTTP " + response.status);
      assert.ok(type.includes("text/html"), "canonical page returned a non-HTML document");
      const body = await response.text();
      assert.ok(body.length > 20 && body.length < 4 * 1024 * 1024, "empty or oversized route document");
      assert.ok(!/<h1[^>]*>\s*Internal Server Error/i.test(body), "server error document");
      assert.equal(publicURL(url) === REFUSED, switchedOff.has(screen.id), "a switched-off screen, and only that, ends at the staff home");
      httpResults.push({id: screen.id, status: response.status, route: legacyRoute(screen), finalRoute: publicURL(url), redirects});
      return;
    }
    throw Error("redirect chain exceeded bound");
  } catch (error) { recordFailure(screen.id, "http_deep_link", {detail: safeError(error)}); }
}
for (let index = 0; index < registry.length; index += 4) await Promise.all(registry.slice(index, index + 4).map(checkHTTP));

function measureDocument() {
  const body = document.body?.innerText.trim() || "";
  const fallback = document.querySelector("[data-canonical-route][data-domain-state]");
  const actions = [...document.querySelectorAll(".syn-route-action button")];
  const glow = [...document.querySelectorAll(".syn-route button")].filter(element => {
    const style = getComputedStyle(element);
    return style.boxShadow !== "none" || style.textShadow !== "none" || style.filter.includes("drop-shadow");
  });
  return {
    meaningful: body.length >= 20 && !!document.querySelector("main,[role=main],#app-content") && !!document.querySelector("h1,[role=alert]"),
    notFoundDocument: [...document.querySelectorAll("h1")].some(element => element.textContent.trim() === "404") || /This page could not be found/.test(body),
    technicalError: /Application error:|Internal Server Error|Unhandled Runtime Error/.test(body),
    rawDocument: !!document.querySelector("body>pre") && /^\s*[\[{]/.test(body),
    overflow: document.documentElement.scrollWidth > innerWidth + 2,
    fallback: fallback ? {id: fallback.getAttribute("data-canonical-route"), state: fallback.getAttribute("data-domain-state"), buttonCount: actions.length, enabledActions: actions.filter(action => !action.disabled).length, glow: glow.length} : null,
    denialRegions: document.querySelectorAll("[data-refusal],[role=alert]").length
  };
}

async function exerciseFallback(page, screen) {
  assert.equal(await page.locator("[data-domain-state]").getAttribute("data-domain-state"), "unintegrated");
  for (const [name, tab] of [[/workflow and exceptions/i, "workflows"], [/related document samples/i, "documents"], [/required domain data/i, "screen"]]) {
    await page.getByRole("button", {name}).click();
    assert.equal(await page.locator("[data-active-tab]").getAttribute("data-active-tab"), tab);
  }
  await page.getByRole("button", {name: /check current server authorization/i}).click();
  await page.waitForFunction(() => !["not-checked", "checking"].includes(document.querySelector("[data-staff-status]")?.getAttribute("data-staff-status")), undefined, {timeout: 5000});
  assert.ok(["login-required", "not-disclosed", "offline"].includes(await page.locator("[data-staff-status]").getAttribute("data-staff-status")), "unsigned fallback must not become authenticated");
  assert.equal(await page.locator(".syn-route-action button:not([disabled])").count(), 0, screen.id + " fallback actions stay locked");
}

const browser = await chromium.launch({headless: true, ...(process.env.MEDICURIA_CHROMIUM_EXECUTABLE ? {executablePath: process.env.MEDICURIA_CHROMIUM_EXECUTABLE} : {})});
const context = await browser.newContext({locale: "en-CA", viewport: {width: 1440, height: 1000}});
await context.addInitScript(() => localStorage.setItem("synq_lang", "en"));
const blockedMutations = [];
await context.route("**/*", async route => {
  if (!["GET", "HEAD", "OPTIONS"].includes(route.request().method())) {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/[0-9a-f]{8}-(?:[0-9a-f-]{27,})/gi, "[id]");
    let sourceScreen = null;
    try { sourceScreen = screenIdForHref(new URL(request.frame().page().url()).pathname); } catch { /* A detached frame has no source scope. */ }
    blockedMutations.push({method: request.method(), path, sourceScreen});
    return route.abort("blockedbyclient");
  }
  return route.continue();
});
async function checkBrowser(screen, width, collection) {
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(safeError(error)));
  try {
    await page.setViewportSize({width, height: 1000});
    const response = await page.goto(base + legacyRoute(screen), {waitUntil: "domcontentloaded", timeout: 15000});
    await page.locator("h1,[role=alert]").first().waitFor();
    await page.waitForTimeout(100);
    assert.ok(response && [200, 401, 403].includes(response.status()), "invalid rendered route status");
    assert.ok(validDestination(screen, page.url()), "unexpected browser destination");
    assert.equal(publicURL(page.url()) === REFUSED, switchedOff.has(screen.id), "a switched-off screen, and only that, ends at the staff home");
    const view = await page.evaluate(measureDocument);
    assert.ok(view.meaningful && !view.technicalError && !view.rawDocument && !view.notFoundDocument, "route needs a meaningful page or disclosure refusal");
    assert.equal(pageErrors.length, 0, "browser runtime error");
    assert.equal(view.overflow, false, "document overflows viewport");
    if (view.fallback) {
      assert.equal(view.fallback.id, screen.id);
      assert.equal(view.fallback.state, "unintegrated");
      assert.equal(view.fallback.buttonCount, 1);
      assert.equal(view.fallback.enabledActions, 0);
      assert.equal(view.fallback.glow, 0);
      if (width === 320) await exerciseFallback(page, screen);
    }
    if (collection === viewportResults && width !== 768 && [...representatives.values()].some(representative => representative.id === screen.id)) {
      const name = screenEvidenceName(screen.id + "-" + width + ".png");
      const file = resolve(folder, name);
      await page.screenshot({path: file, fullPage: true, timeout: 8000});
      samples.push({id: screen.id, width, file: name, sha256: createHash("sha256").update(readFileSync(file)).digest("hex")});
    }
    collection.push({id: screen.id, layout: screen.layout, width, status: response.status(), finalRoute: publicURL(page.url()), ...view});
  } catch (error) { recordFailure(screen.id, "browser_deep_link", {width, detail: safeError(error), pageErrors}); }
  finally { await page.close(); }
}
try {
  for (const [index, screen] of registry.entries()) {
    await checkBrowser(screen, 1440, browserResults);
    if ((index + 1) % 40 === 0) console.log("CANONICAL_PROGRESS", index + 1, "of", registry.length);
  }
  // Existing fallbacks still exercise their real tabs/auth refusal even when the
  // first canonical screen of that layout is now an implemented workstation.
  const fallbackRepresentatives = new Map();
  for (const result of browserResults.filter(result => result.fallback)) {
    if (!fallbackRepresentatives.has(result.layout)) fallbackRepresentatives.set(result.layout, registry.find(screen => screen.id === result.id));
  }
  responsiveScreens = [...new Map([...representatives.values(), ...fallbackRepresentatives.values()].map(screen => [screen.id, screen])).values()];
  for (const width of [320, 768, 1440]) for (const screen of responsiveScreens) await checkBrowser(screen, width, viewportResults);
  for (const width of [320, 768, 1440]) {
    const page = await context.newPage();
    try {
      await page.setViewportSize({width, height: 1000});
      const response = await page.goto(base + "/workforce/clinical", {waitUntil: "domcontentloaded", timeout: 15000});
      await page.locator("main [data-shell-home=workforce]").waitFor({timeout: 5000});
      assert.equal(response?.status(), 200);
      assert.equal(await page.locator("[data-route-directory]").count(), 0, "workspace is not the old screen directory");
      assert.equal(await page.locator("#app-sidebar a").count(), 0, "an unsigned visitor gets no menu link at all");
      const view = await page.evaluate(measureDocument);
      assert.ok(view.meaningful && !view.rawDocument && !view.technicalError && !view.notFoundDocument && !view.overflow);
      homeResults.push({width, status: response.status(), signedOut: true, meaningful: view.meaningful, overflow: view.overflow});
    } catch (error) { recordFailure("WORKSPACE_HOME", "signed_out_home", {width, detail: safeError(error)}); }
    finally { await page.close(); }
  }
  const unknown = await fetch(base + "/workforce/clinical/M99-S99", {redirect: "manual", signal: AbortSignal.timeout(10000)});
  unknownRouteStatus = unknown.status;
  assert.equal(unknownRouteStatus, 404, "unknown canonical ID must not resolve");
} catch (error) { recordFailure("RUNNER", "check_failed", {detail: safeError(error)}); }
finally { await context.close(); await browser.close(); }

// An unsigned browser has no session for the lock screen to terminate.
const unexpectedMutations = blockedMutations;
const report = {
  startedAt: new Date(startedAt).toISOString(), elapsedMs: Date.now() - startedAt,
  canonicalRoutes: registry.length, visited: httpResults.length, renderedRoutes: browserResults.length,
  actualFallbackRoutes: browserResults.filter(result => result.fallback).length,
  layouts: representatives.size, viewportCases: viewportResults.length, expectedViewportCases: responsiveScreens.length * 3, responsiveRepresentatives: responsiveScreens.length,
  homeViewportCases: homeResults.length, unknownRouteExpectedStatus: 404, unknownRouteActualStatus: unknownRouteStatus, clinicalAccepted: 0,
  samples: samples.length, expectedSamples: representatives.size * 2, screenshotSamples: samples,
  blockedMutations, unexpectedMutations, errors, httpResults, browserResults, viewportResults, homeResults,
  limitations: ["Unsigned isolated application checks only; no clinical write or signed workflow acceptance", "Canonical route presence or a disclosure refusal is not module completion", "Conditional fallback checks do not classify built domain screens as placeholders"]
};
writeFileSync(resolve(folder, "canonical-261-routes-browser.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({canonicalRoutes: report.canonicalRoutes, visited: report.visited, renderedRoutes: report.renderedRoutes, actualFallbackRoutes: report.actualFallbackRoutes, layouts: report.layouts, viewportCases: report.viewportCases, expectedViewportCases: report.expectedViewportCases, homeViewportCases: report.homeViewportCases, samples: report.samples, errors: errors.length}));
if (errors.length) console.error("BROWSER_FINDINGS", JSON.stringify(errors.slice(0, 25)));
assert.equal(httpResults.length, registry.length);
assert.equal(browserResults.length, registry.length);
assert.equal(viewportResults.length, responsiveScreens.length * 3);
assert.equal(homeResults.length, 3);
assert.equal(samples.length, representatives.size * 2);
assert.equal(unexpectedMutations.length, 0, "unexpected write attempt during unsigned read-only route audit");
assert.equal(errors.length, 0);
