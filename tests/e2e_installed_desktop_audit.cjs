#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// Read-only installed/synthetic screen audit. Normal OIDC UI only; no bearer injection.
// --installed-desktop uses native trusted TLS/hosts with no certificate-ignore or resolver flags.
// Rendered is never saved. G-S07 session lock uses a dedicated disposable browser context.
const fs = require("node:fs"), path = require("node:path"), crypto = require("node:crypto"), { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const ROOT = path.join(__dirname, ".."), installed = process.argv.includes("--installed-desktop") || process.env.E2E_INSTALLED_DESKTOP === "1";
if (!installed) throw Error("Run through e2e_every_screen.cjs --installed-desktop.");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const target = new URL(process.env.E2E_WEB_ORIGIN || `https://web-synthetic.test:${WEB_PORT}`);
if (target.protocol !== "https:" || target.hostname !== "web-synthetic.test" || target.username || target.password || target.search || target.hash || target.pathname !== "/")
    throw Error("Use the installed HTTPS synthetic web origin.");
const WEB = target.origin;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(ROOT, "e2e-every-screen-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const modules = arg("modules") ? new Set(arg("modules").split(",")) : null, limit = Number(arg("limit", 0)) || Infinity;
// Desktop-only layout options; default CI entry never imports this helper.
function widthOption(name, fallback) {
    const raw = arg(name, String(fallback));
    if (!/^\d{3,4}$/.test(raw) || Number(raw) < 320 || Number(raw) > 1920)
        throw Error(name + " must be an integer between 320 and 1920");
    return Number(raw);
}
const viewportWidth = widthOption("width", 1440);
const secondWidth = arg("second-width") ? widthOption("second-width", 1440) : null;
const requestedLanguage = arg("lang", "en");
if (!["en", "fr"].includes(requestedLanguage)) throw Error("lang must be en or fr");
const canonical = JSON.parse(fs.readFileSync(path.join(ROOT, "registers/canonical-screens.json"), "utf8")).screen_register;
const catalogText = fs.readFileSync(path.join(ROOT, "apps/web/lib/app-shell/catalog.json"), "utf8"), catalog = JSON.parse(catalogText);
const routes = new Map([...catalog.shared.screens, ...catalog.groups.flatMap(g => g.modules.flatMap(m => m.screens))].map(s => [s.id, s.route]));
const modulePersonas = new Map();
const primary = new Map();
for (const line of fs.readFileSync(path.join(ROOT, "deploy/synthetic/init/personas.catalog"), "utf8").split("\n")) {
    if (!line || line.startsWith("#"))
        continue;
    const [module, key] = line.split("|");
    if (!primary.has(module))
        primary.set(module, key);
    if (!modulePersonas.has(module))
        modulePersonas.set(module, []);
    modulePersonas.get(module).push({ key, evidence: "deploy/synthetic/init/personas.catalog" });
}
const serviceAudienceNames = new Map([...fs.readFileSync(path.join(ROOT, "apps/web/lib/service-token-exchange.mjs"), "utf8").matchAll(/(\w+):"(MEDICURIA_[A-Z_]+_AUDIENCE)"/g)].map(m => [m[1], m[2]]));
const fixtureAudienceValues = new Map([...fs.readFileSync(path.join(ROOT, "deploy/synthetic/compose.e2e.yaml"), "utf8").matchAll(/^\s*(MEDICURIA_[A-Z_]+_AUDIENCE):\s*["']?([A-Za-z0-9_.:-]+)/gm)].map(m => [m[1], m[2]]));
const expectedAudience = new Map(catalog.groups.flatMap(g => g.modules).map(module => [module.id, fixtureAudienceValues.get(serviceAudienceNames.get(module.service))]));
const seedSource = process.env.E2E_INSTALLED_SEED_SOURCE || "C:/medicuria/local/deploy/synthetic/init/secrets.sh";
if (installed && fs.existsSync(seedSource)) {
    const source = fs.readFileSync(seedSource, "utf8"), variables = new Map();
    for (const line of source.split("\n")) {
        const m = /^([A-Z][A-Z0-9_]*)=(?:"([^"\r\n]*)"|([^#\r\n]+))$/.exec(line);
        if (m)
            variables.set(m[1], m[2] ?? m[3]);
    }
    for (const [i, line] of source.split("\n").entries()) {
        const parts = line.split("|");
        if (parts.length !== 7 || !/^[a-z][a-z0-9-]*$/.test(parts[0]))
            continue;
        const rights = parts[6].replace(/\$([A-Z][A-Z0-9_]*)/g, (_, key) => variables.get(key) || "");
        const modules = [...rights.matchAll(/\bm(\d{2}):/g)].map(m => "M" + m[1]);
        for (const module of new Set(modules)) {
            if (!expectedAudience.get(module) || !rights.startsWith(expectedAudience.get(module) + "="))
                continue;
            if (!modulePersonas.has(module))
                modulePersonas.set(module, []);
            if (!modulePersonas.get(module).some(p => p.key === parts[0]))
                modulePersonas.get(module).push({ key: parts[0], evidence: seedSource + ":" + (i + 1), sourceSHA256: crypto.createHash("sha256").update(source).digest("hex"), audience: expectedAudience.get(module) });
        }
    }
}
const previous = process.argv.includes("--resume") && fs.existsSync(path.join(OUT, "every-screen.json")) ? JSON.parse(fs.readFileSync(path.join(OUT, "every-screen.json"), "utf8")) : null;
const failedSignIns = new Map();
const startedAt = previous?.startedAt || new Date().toISOString(), results = previous?.results || [], priorAttempts = previous?.priorAttempts || [];
let runtimeSnapshot = previous?.runtimeSnapshot || null;
const safePath = value => String(value).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi, ":id");
const safeError = value => safePath(String(value).split("\n")[0].replace(/(https?:\/\/[^\s?]+)\?[^\s]*/g, "$1?[redacted]")).slice(0, 220);
const bounded = (promise, ms, label) => { let timer; return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(label)), ms); })]).finally(() => clearTimeout(timer)); };
const head = () => { try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
}
catch {
    return null;
} };
const sourceHead = head();
fs.mkdirSync(OUT, { recursive: true });
function report() { const totals = {}; for (const row of results)
    totals[row.status] = (totals[row.status] || 0) + 1; const doc = { startedAt, generatedAt: new Date().toISOString(), web: WEB, installedDesktop: installed, strictTLS: installed, sourceHead, sourceHeadAtReport: head(), catalogSHA256: crypto.createHash("sha256").update(catalogText).digest("hex"), runtimeSnapshot, scope: "READ_ONLY_RENDER_AND_LAYOUT_NOT_SAVE_ACCEPTANCE", maximumBrowserContexts: 1, screenCount: results.length, expectedCanonicalScreens: 261, totals, priorAttempts, results }; fs.writeFileSync(path.join(OUT, "every-screen.json"), JSON.stringify(doc, null, 2)); let md = "# Installed screen audit\n\nRead-only rendering/layout only. No actual save is verified. HTTP denial, outage and gated states are separate from rendered content. A role denial is not automatically a product defect. No gate status is inferred from this test process environment.\n\n" + JSON.stringify(totals) + "\n\n| Screen | Persona | Status | Detail |\n|---|---|---|---|\n"; for (const row of results)
    md += `| ${row.id} | ${row.persona} | ${row.status} | ${row.detail.replace(/\|/g, "/")} |\n`; fs.writeFileSync(path.join(OUT, "every-screen.md"), md); }
function record(screen, persona, status, detail, extra = {}) { const row = { id: screen.id, module: screen.module, persona, route: routes.get(screen.id), status, detail, observedAt: new Date().toISOString(), saveVerification: "NOT_EXECUTED_READ_ONLY", ...extra }; const existing = results.findIndex(r => r.id === row.id); if (existing >= 0) {
    priorAttempts.push(results[existing]);
    results[existing] = row;
}
else
    results.push(row); console.log(`${row.id} [${persona}]: ${status} - ${detail}`); report(); }
async function contextFor(browser) {
    const context = await browser.newContext({ locale: requestedLanguage === "fr" ? "fr-CA" : "en-CA", viewport: { width: viewportWidth, height: 1000 } });
    // Existing non-sensitive shell preference; no identity/session data is injected.
    await context.addInitScript(language => localStorage.setItem("synq_lang", language), requestedLanguage);
    return context;
}
async function chooseAccount(page, persona) { const button = page.locator(`button[data-persona="${persona}"]`); await button.waitFor({ state: "attached", timeout: 15000 }); if (!await button.isVisible()) {
    const details = page.locator("details").filter({ has: button }).first();
    if (await details.count())
        await details.locator("summary").click();
} await button.waitFor({ state: "visible", timeout: 10000 }); await Promise.all([page.waitForURL(u => u.origin === WEB && /^\/(workforce|platform|portal)(?:\/|$)/.test(u.pathname), { timeout: 45000 }), button.click()]); }
async function signIn(context, persona, module) { const page = await context.newPage(); try {
    const response = await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded", timeout: 45000 });
    const offered = await page.locator("button[data-persona]").evaluateAll(buttons => buttons.map(button => button.getAttribute("data-persona")));
    let selected = { key: persona, evidence: "primary persona from repository catalog" };
    if (offered.length && !offered.includes(persona)) {
        selected = (modulePersonas.get(module) || []).find(candidate => offered.includes(candidate.key));
        if (!selected) {
            const error = Error("No offered account explicitly mapped to this module: " + module);
            error.authDiagnostic = { documentHTTP: response?.status(), pathname: new URL(page.url()).pathname, offeredAccountKeys: offered };
            throw error;
        }
    }
    await chooseAccount(page, selected.key);
    return { persona: selected.key, requestedPersona: persona, evidence: selected.evidence, sourceSHA256: selected.sourceSHA256, audience: selected.audience };
}
catch (error) {
    if (!error.authDiagnostic)
        error.authDiagnostic = { pathname: new URL(page.url()).pathname, offeredAccountKeys: await page.locator("button[data-persona]").evaluateAll(buttons => buttons.map(button => button.getAttribute("data-persona"))).catch(() => []) };
    throw error;
}
finally {
    await bounded(page.close(), 5000, "audit_signin_close_timeout").catch(() => { });
} }
async function patientSignIn(context) { const page = await context.newPage(); try {
    await page.goto(WEB + "/login", { waitUntil: "domcontentloaded", timeout: 45000 });
    const form = page.locator("form").filter({ has: page.locator('input[name="role"][value="patient"]') }).first();
    if (!await form.count())
        return { available: false, reason: "Normal gated Patient card is not offered on installed /login" };
    if (!await form.isVisible())
        await page.locator("details").filter({ has: form }).locator("summary").click();
    await form.getByRole("button").click();
    await page.waitForLoadState("domcontentloaded");
    if (new URL(page.url()).origin !== WEB && await page.locator('button[data-persona="patient"]').count())
        await chooseAccount(page, "patient");
    await page.waitForURL(u => u.origin === WEB && (u.pathname.startsWith("/portal") || u.pathname === "/login" || u.pathname.includes("/callback")), { timeout: 30000 }).catch(() => { });
    const location = new URL(page.url());
    return location.origin === WEB && location.pathname.startsWith("/portal") ? { available: true, normalFlow: "visible Patient card -> OIDC -> existing callback" } : { available: false, reason: "Patient card normal callback declined or did not reach portal", finalPath: location.pathname };
}
finally {
    await bounded(page.close(), 5000, "audit_patient_close_timeout").catch(() => { });
} }
async function load(context, screen, persona, authAudit = {}) {
    const page = await context.newPage(), responses = [], pendingResponses = [], clientErrors = [], blockedWrites = [];
    await page.setViewportSize({width: viewportWidth, height: 1000});
    let stage = "start", auditTimedOut = false;
    const deadline = setTimeout(() => { auditTimedOut = true; console.log("AUDIT_TIMEOUT", screen.id, stage); void page.close().catch(() => { }); }, 65000);
    await page.route("**/*", async (route) => { const r = route.request(), u = new URL(r.url()); if (u.origin === WEB && u.pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(r.method()) && !/\/auth\//.test(u.pathname)) {
        blockedWrites.push({ path: safePath(u.pathname), method: r.method() });
        await route.abort("blockedbyclient");
        return;
    } await route.continue(); });
    page.on("pageerror", e => clientErrors.push(safeError(e.message)));
    page.on("response", response => { const u = new URL(response.url()); if (u.origin !== WEB || !u.pathname.startsWith("/api/") || u.pathname.includes("/auth/"))
        return; pendingResponses.push((async () => { let code = ""; if (response.status() >= 400) {
        try {
            const body = await bounded(response.json(), 2000, "audit_response_body_timeout"), candidate = body.error || body.code;
            code = typeof candidate === "string" && /^[a-zA-Z0-9_.:-]{1,100}$/.test(candidate) ? candidate : "";
        }
        catch { }
    } responses.push({ path: safePath(u.pathname), status: response.status(), code }); })()); });
    try {
        stage = "document";
        const response = await page.goto(WEB + routes.get(screen.id), { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => { });
        await page.waitForTimeout(300);
        stage = "response-bodies";
        await bounded(Promise.allSettled(pendingResponses), 5000, "audit_response_settle_timeout");
        const http = response?.status() || 0, contentType = response?.headers()["content-type"] || "", finalPath = new URL(page.url()).pathname;
        // Settings has its own explicit presentation preference, independent of shell language.
        // Change only its visible preview; never submit or persist its form.
        let languageControl = "existing shell preference";
        if (screen.id === "G-S06") {
            const languageSelect = page.locator("main.syn-settings select").first();
            if (await languageSelect.count()) {
                await languageSelect.selectOption(requestedLanguage);
                languageControl = "visible settings language preview; not saved";
            }
        }
        stage = "layout-measurement";
        const measureView = () => { const visible = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.display !== "none" && s.visibility !== "hidden" && s.opacity !== "0" && !e.closest('sup,sub,[hidden],[aria-hidden="true"],.sr-only,.visually-hidden,[data-screen-reader-only],.print-page,.document-sheet,[data-print-document],.syn-print-sheet,.print-document'); }; const below = {}, headings = new Set(); for (const e of document.querySelectorAll("h1,h2,h3,h4,h5,h6,p,label,button,input,select,textarea,th,td,a,span,small,dt,dd,li")) {
            if (!visible(e) || e.matches('input[type="checkbox"],input[type="radio"],input[type="hidden"]'))
                continue;
            const ownText = [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
            if (!ownText && !e.matches("input,select,textarea"))
                continue;
            const size = parseFloat(getComputedStyle(e).fontSize);
            if (size < 19.95) {
                // One small heading is one finding, whether its text is a direct node or sits in a translated wrapper.
                const heading = e.closest("h1,h2,h3,h4,h5,h6");
                if (heading && headings.has(heading))
                    continue;
                if (heading)
                    headings.add(heading);
                const key = (heading || e).tagName.toLowerCase() + ":" + size;
                below[key] = (below[key] || 0) + 1;
            }
        } const body = document.body?.innerText.trim() || "", navs = [...document.querySelectorAll("nav")].filter(visible); return { language: {requested: null, document: document.documentElement.lang, fallbackMarkers: document.querySelectorAll("[data-i18n-fallback=true],.ops-lang-notice").length, regions: [...document.querySelectorAll("main [lang],#app-content [lang]")].map(e=>({tag:e.tagName.toLowerCase(),lang:e.lang,className:typeof e.className==="string"?e.className.slice(0,180):"",role:e.getAttribute("role")})), declaredContentLanguages: [...new Set([...document.querySelectorAll("main [lang],#app-content [lang]")].map(e=>e.lang))]}, bodyLength: body.length, unintegrated: !!document.querySelector(".syn-route-lang") || body.includes("Route mounted · domain backend not integrated") || body.includes("Page accessible · service métier non intégré"), portalSignIn: /Patient sign-in is not configured|Patient sign-in is provided|Aucune session patient|connexion patient.*configure/i.test(body), technical: /Application error:|Internal Server Error|Unhandled Runtime Error/i.test(body), rawJSON: document.querySelectorAll("body>pre").length > 0 && /^\s*[\[{]/.test(body), layout: { overflow: document.documentElement.scrollWidth > innerWidth + 1, overflowElements: [...document.querySelectorAll("main *,#app-content *")].filter(e=>visible(e)&&e.getBoundingClientRect().right>innerWidth+1).slice(0,20).map(e=>({tag:e.tagName.toLowerCase(),role:e.getAttribute("role"),width:Math.round(e.getBoundingClientRect().width),right:Math.round(e.getBoundingClientRect().right)})), viewportWidth: innerWidth, documentWidth: document.documentElement.scrollWidth, visibleTextBelow20px: below, sidebarCount: document.querySelectorAll("#app-sidebar").length, primaryNavCount: navs.filter(n => !!n.closest("#app-sidebar")).length, contentNavCount: navs.filter(n => !!n.closest("#app-content")).length, mainCount: document.querySelectorAll("main").length, nestedMainCount: document.querySelectorAll("main main").length }, scripts: [...document.scripts].map(s => s.src).filter(Boolean).map(s => new URL(s).pathname).filter(s => s.includes("/_next/")).slice(0, 10) }; };
        const view = await bounded(page.evaluate(measureView), 15000, "audit_layout_timeout");
        const layouts = [view.layout];
        if (secondWidth && secondWidth !== viewportWidth) {
            await page.setViewportSize({width: secondWidth, height: 1000});
            await page.waitForTimeout(200);
            const second = await bounded(page.evaluate(measureView), 15000, "audit_second_layout_timeout");
            layouts.push(second.layout);
        }
        if (!runtimeSnapshot)
            runtimeSnapshot = { firstScreen: screen.id, documentHTTP: http, contentType, etag: response?.headers().etag || null, scripts: view.scripts, measuredAt: new Date().toISOString() };
        let status = "rendered", detail = `document HTTP${http}; ${responses.length} observed API responses`;
        if (http === 404) {
            status = "not-found";
            detail = "document HTTP404";
        }
        else if (http === 403) {
            status = "permission-denied";
            detail = "document HTTP403";
        }
        else if (http >= 500 || !http) {
            status = "outage";
            detail = `document HTTP${http}`;
        }
        else if (finalPath.includes("/auth/") || finalPath === "/login") {
            status = "signin-required";
            detail = "Normal sign-in redirect";
        }
        else if (/application\/(json|pdf)|text\/plain/.test(contentType) || view.rawJSON) {
            status = "raw-document";
            detail = `Raw/technical document (${contentType}); not an interactive workspace`;
        }
        else if (view.unintegrated) {
            status = "unintegrated";
            detail = "UnintegratedScreen placeholder";
        }
        else if (view.technical || clientErrors.length) {
            status = "technical-error";
            detail = `${clientErrors.length} client errors; technical content=${view.technical}`;
        }
        else if (view.bodyLength < 20) {
            status = "empty";
            detail = "Empty or noninteractive document";
        }
        else if (responses.some(r => r.code === "module_not_authorized")) {
            status = "gated";
            detail = "Actual API module_not_authorized response";
        }
        else if (responses.some(r => r.status >= 500)) {
            status = "outage";
            detail = "Actual API5xx (see apiResponses)";
        }
        else if (view.portalSignIn && screen.module === "M18" && screen.id !== "M18-S07") {
            status = "patient-signin-required";
            detail = "Portal correctly refuses absent/unconfigured patient session; staff session is insufficient";
        }
        else if (responses.some(r => r.status === 401)) {
            status = "signin-required";
            detail = "API401 observed";
        }
        else if (responses.some(r => r.status === 403)) {
            status = "rendered-permission-denial";
            detail = "Page rendered; one or more scoped API403 responses (role-specific, not a workflow pass)";
        }
        if (authAudit.unavailable && status === "rendered") {
            status = "rendered-without-approved-account";
            detail = "Unsigned document visit; approved module account unavailable; no authorised workflow claimed";
        }
        const extra = { authAudit, assetSignature: crypto.createHash("sha256").update(JSON.stringify(view.scripts)).digest("hex"), assetScripts: view.scripts, documentHTTP: http, contentType, finalPath, apiResponses: responses, clientErrors, blockedMutationRequests: blockedWrites, layout: view.layout, layouts, language: {...view.language, requested: requestedLanguage, control: languageControl, preference: "existing synq_lang setting; content translation not inferred from browser locale"}, renderedContent: view.bodyLength >= 20 && !view.unintegrated && !view.rawJSON };
        if (!["rendered", "rendered-permission-denial", "patient-signin-required", "rendered-without-approved-account"].includes(status)) {
            try {
                await page.screenshot({ path: path.join(OUT, screenEvidenceName(screen.id + ".png")), fullPage: false, timeout: 8000 });
                extra.screenshot = screenEvidenceName(screen.id + ".png");
            }
            catch { }
        }
        record(screen, persona, status, detail, extra);
    }
    catch (error) {
        let documentProbe = null;
        if (String(error.message).includes("ERR_HTTP_RESPONSE_CODE_FAILURE")) {
            try {
                await page.goto(WEB + "/", { waitUntil: "domcontentloaded", timeout: 15000 });
                documentProbe = await bounded(page.evaluate(async (route) => { const response = await fetch(route, { credentials: "same-origin", cache: "no-store", redirect: "manual" }); return { status: response.status, contentType: response.headers.get("content-type"), attachment: /attachment/i.test(response.headers.get("content-disposition") || "") }; }, routes.get(screen.id)), 15000, "audit_document_probe_timeout");
            }
            catch { }
        }
        record(screen, persona, auditTimedOut || /audit_.*timeout/.test(error.message) ? "audit-timeout" : "navigation-error", safeError(error.message) + "; stage=" + stage, { documentProbe, apiResponses: responses, clientErrors, blockedMutationRequests: blockedWrites });
    }
    finally {
        clearTimeout(deadline);
        await bounded(page.close(), 5000, "audit_page_close_timeout").catch(() => { });
    }
}
(async () => {
    const launch = { headless: true, executablePath: CHROME };
    const browser = await chromium.launch(launch);
    let context = null, current = null, contextAudit = {}, actualPersona = null;
    try {
        const onlyScreens = arg("screens") ? new Set(arg("screens").split(",")) : null;
        let selected = canonical.filter(s => (!modules || modules.has(s.module)) && (!onlyScreens || onlyScreens.has(s.id)) && (!previous || !results.some(row => row.id === s.id) || (process.argv.includes("--retry-signin") && results.some(row => row.id === s.id && row.status === "signin-error")))).slice(0, limit);
        selected = [...selected.filter(s => s.id !== "G-S07"), ...selected.filter(s => s.id === "G-S07")];
        for (const screen of selected) {
            const patient = screen.module === "M18" && screen.id !== "M18-S07", unsigned = screen.id === "G-S01" || screen.id === "G-S02", persona = unsigned ? "unsigned" : patient ? "patient-normal-signin" : screen.module === "SHARED" ? "registrar" : primary.get(screen.module);
            if (!routes.has(screen.id)) {
                record(screen, "-", "missing-route", "No canonical catalog destination");
                continue;
            }
            if (!persona) {
                record(screen, "-", "missing-persona", "No approved primary synthetic account for module");
                continue;
            }
            if (failedSignIns.has(persona)) {
                const failed = failedSignIns.get(persona);
                if (current !== "unsigned:" + persona) {
                    if (context)
                        await context.close();
                    context = await contextFor(browser);
                    current = "unsigned:" + persona;
                }
                await load(context, screen, "unsigned", { unavailable: true, requestedPersona: persona, reason: failed.message, diagnostic: failed.diagnostic });
                continue;
            }
            const key = screen.id === "G-S07" ? "isolated-session-lock" : persona;
            if (key !== current) {
                if (context)
                    await context.close();
                context = await contextFor(browser);
                current = key;
                contextAudit = {};
                actualPersona = persona;
                try {
                    if (patient) {
                        const sign = await patientSignIn(context);
                        contextAudit = { patientNormalFlow: sign };
                        if (!sign.available)
                            console.log("PATIENT_SIGNIN_BLOCKER", sign.reason);
                    }
                    else if (!unsigned) {
                        contextAudit = await signIn(context, persona, screen.module);
                        actualPersona = contextAudit.persona;
                    }
                }
                catch (error) {
                    failedSignIns.set(persona, { message: safeError(error.message), diagnostic: error.authDiagnostic });
                    await context.close();
                    context = await contextFor(browser);
                    current = "unsigned:" + persona;
                    await load(context, screen, "unsigned", { unavailable: true, requestedPersona: persona, reason: safeError(error.message), diagnostic: error.authDiagnostic });
                    continue;
                }
            }
            await load(context, screen, actualPersona || persona, contextAudit);
        }
    }
    finally {
        if (context)
            await context.close();
        await browser.close();
        report();
    }
    const failures = results.filter(r => ["outage", "technical-error", "navigation-error", "not-found", "empty", "unintegrated", "missing-route"].includes(r.status));
    console.log("SUMMARY", JSON.stringify({ screens: results.length, failures: failures.length, saved: 0, strictTLS: installed }));
    process.exitCode = failures.length && !process.argv.includes("--report-only") ? 1 : 0;
})().catch(error => { console.error(String(error.message).split("\n")[0]); report(); process.exitCode = 2; });
