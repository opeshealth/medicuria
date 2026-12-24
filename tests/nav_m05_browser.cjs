#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const crypto = require("node:crypto");
// M05 clinical notes and diagnoses - NAVIGATION browser evidence. SYNTHETIC DATA ONLY.
// Since 13 Dec 2026 the doctor (R01, persona clinician) sees the drawn sidebar (apps/web/lib/app-shell/role-nav.json drawn.R01): one
// "Consultations" item covers M05-S01..S05, and each consultation screen other than S01 carries the drawn "Back to consultations" bar
// (data-consultation-jump). This runner drives that menu: sidebar click, deep link, refresh, Back/Forward, one active drawn item,
// then the M04 -> M05 journey through the same BFF calls the screens make (provision, check-in, activate, draft, write, readback,
// replay without duplicate, diagnosis lineage), role refusal, expired session, offline, EN/FR and 375px.
// Each case reports PASS, FAIL or BLOCKED with its reason.
// Start an isolated stack with MEDICURIA_M05_TEST_CHARTER=1 before running node tests/nav_m05_browser.cjs [--lang en|fr|both].
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m05-results");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/catalog.json"), "utf8"));
const group = catalog.groups.find(g => g.modules.some(m => m.id === "M05"));
const M05 = group.modules.find(m => m.id === "M05");
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function sql(db, q) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${q}"`], { encoding: "utf8" }).trim();
}
class Blocked extends Error {}
const results = [];
function record(lang, id, status, detail, extra = {}) { results.push({ lang, id, status, detail, ...extra }); console.log(`[${lang}] ${id}: ${status}${detail ? " - " + detail : ""}`); }
async function step(lang, id, page, fn) {
  const network = [];
  const onResp = async r => { const u = new URL(r.url()); if (!u.pathname.startsWith("/api/")) return;
    let code = ""; if (r.status() >= 400) { try { const j = await r.json(); code = " " + String(j.error || j.code || "").slice(0, 60); } catch {} }
    network.push(`${r.request().method()} ${u.pathname.replace(new RegExp(UUID, "gi"), "{uuid}")} ${r.status()}${code}`); };
  page?.on("response", onResp);
  try { const detail = await fn(); record(lang, id, "PASS", detail || "", { network }); }
  catch (e) { record(lang, id, e instanceof Blocked ? "BLOCKED" : "FAIL", String(e.message).slice(0, 300), { network }); }
  finally {
    page?.off("response", onResp);
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${id}.png`)), fullPage: true }).catch(() => {});
  }
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({state: "attached", timeout: 10000});
  if (!(await button.isVisible())) {
    await page.locator("details").filter({has: button}).locator("summary").click();
  }
  await button.waitFor({state: "visible", timeout: 10000});
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function shellLang(page, lang) {
  await setShellLanguage(page, lang);
}
// The drawn R01 item that covers the M05 screens ("Consultations").
const DRAWN = (() => {
  const items = JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/role-nav.json"), "utf8")).drawn.R01.sections.flatMap(s => s.items);
  const item = items.find(i => (i.ids || []).includes("M05-S01"));
  if (!item || !M05.screens.every(s => item.ids.includes(s.id))) throw new Error("drawn R01 menu has no item covering M05-S01..S05");
  return item;
})();
const sidebarItem = (page, lang) => page.locator("#app-sidebar").getByRole("link", {name: DRAWN[lang], exact: true});
const MARKER = {
  "M05-S01": '#app-content [data-real-screen-id="M05-S01"]',
  "M05-S03": '#app-content section[data-screen-id="M05-S03"]',
};
const marker = id => MARKER[id] || `#app-content section[data-real-screen-id="${id}"]`;
// The drawn page: the screen's own root, exactly one active drawn item (Consultations), the drawn consultation bar on S02..S05.
// drawnMenu false: the CI charting clinician (chartclinician, MEDICURIA_M05_TEST_CHARTER) is not mapped to R01 in role-nav.json "personas" and
// holds none of the R01 rules' permissions, so its session has no drawn doctor menu and no consultation bar; only the screen itself is checked.
// Polls a predicate with page.evaluate. page.waitForFunction evaluates its predicate as a string inside the page, which the
// product's Content Security Policy (no 'unsafe-eval') rightly refuses; the policy stays as it is.
async function waitUntil(page, fn, arg, timeout = 15000) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await page.evaluate(fn, arg).catch(() => false)) return;
    if (Date.now() > end) throw new Error("waitUntil: timed out after " + timeout + "ms");
    await new Promise(r => setTimeout(r, 100));
  }
}
async function assertActive(page, screen, lang, drawnMenu = true) {
  const s = M05.screens.find(x => x.id === screen);
  await waitUntil(page, r => location.pathname === r, s.route, 15000);
  await page.locator(marker(screen)).first().waitFor({ timeout: 15000 });
  if (UUID.test(page.url())) throw new Error("identifier in URL");
  if (!drawnMenu) return;
  const active = page.locator('#app-sidebar a[aria-current="page"]');
  if (await active.count() !== 1 || ((await active.textContent()) || "").trim() !== DRAWN[lang]) throw new Error(`active drawn item is not ${DRAWN[lang]} for ${screen}`);
  if (screen !== "M05-S01") {
    const jump = page.locator("#app-content [data-consultation-jump]");
    await jump.waitFor({ timeout: 10000 });
    if (!(await jump.getByRole("button", { name: lang === "fr" ? "Retour aux consultations" : "Back to consultations", exact: true }).count())) throw new Error("no Back to consultations on " + screen);
  }
  if (await page.getByText(lang === "fr" ? "Tous les espaces de travail" : "All work areas", { exact: true }).count()) throw new Error("All work areas is shown; the drawing has none");
  if (UUID.test(page.url())) throw new Error("identifier in URL");
}
const jumpSelect = page => page.locator("#app-content [data-consultation-jump] select");

async function clickThrough(page, lang) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  await sidebarItem(page, lang).click();
  await assertActive(page, "M05-S01", lang);
  // S02..S05: reached by address (the drawn menu has one item), then moved between with the drawn Screen list, then Back to consultations.
  await page.goto(WEB + M05.screens[1].route, { waitUntil: "domcontentloaded" });
  await assertActive(page, M05.screens[1].id, lang);
  let viaJump = 0;
  for (const s of M05.screens.slice(2)) {
    const select = jumpSelect(page);
    if (await select.count() && await select.locator(`option[value="${s.id}"]`).count()) { await select.selectOption(s.id); viaJump++; }
    else await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await page.locator("#app-content [data-consultation-jump]").getByRole("button", { name: lang === "fr" ? "Retour aux consultations" : "Back to consultations", exact: true }).click();
  await assertActive(page, "M05-S01", lang);
  return `drawn Consultations -> S01; S02..S05 with one active drawn item (${viaJump} through the drawn Screen list); Back to consultations -> S01`;
}
// 2. Deep link, refresh, Back/Forward.
async function deepLinkHistory(page, lang) {
  for (const s of M05.screens) {
    await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await shellLang(page, lang);
    await assertActive(page, s.id, lang);
    await page.reload({ waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await page.goto(WEB + M05.screens[1].route, { waitUntil: "domcontentloaded" });
  await assertActive(page, "M05-S02", lang);
  await page.goto(WEB + M05.screens[3].route, { waitUntil: "domcontentloaded" });
  await assertActive(page, "M05-S04", lang);
  await page.goBack(); await assertActive(page, "M05-S02", lang);
  await page.goForward(); await assertActive(page, "M05-S04", lang);
  return "deep link + refresh on 5/5; Back/Forward S02<->S04";
}
async function csrfPost(page, url, body) {
  return page.evaluate(async ([u, b]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=")[1] || "";
    const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(b) });
    return { status: r.status, text: await r.text() };
  }, [url, body]);
}
// The synthetic patient's disclosure directive, through the real M32 create/verify/activate API with three separate synthetic actors (as tests/e2e_synthetic_browser.cjs
// does). Only the authority evidence row is seeded by the stack; without an active directive every encounter read is refused, which is the correct consent behaviour.
async function directive(page) {
  if (sql("privacy_synthetic_test", "SELECT count(*) FROM medicuria_privacy.directives WHERE status='ACTIVE'") !== "0") return "already active";
  const [subjectRef, evidenceId] = sql("privacy_synthetic_test", "SELECT subject_ref||'|'||proof_id FROM medicuria_privacy.authority_evidence LIMIT 1").split("|");
  const answer = (name, r, want) => { if (r.status !== want) throw new Blocked(`directive ${name} answered ${r.status}`); return JSON.parse(r.text); };
  await signIn(page, "directivemaker");
  const d = answer("create", await csrfPost(page, "/api/privacy/proxy/directives", { subjectRef, purpose: "SYNTHETIC_E2E_CARE", recipient: "SYNTHETIC_CARE_TEAM", operation: "READ", effectiveAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }), 201);
  await signIn(page, "directivechecker");
  const v = answer("verify", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/verify`, { expectedVersion: d.version, evidenceId }), 200);
  await signIn(page, "directiveactivator");
  answer("activate", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/activate`, { expectedVersion: v.version }), 200);
  return "activated";
}
const base = ctx => "/api/clinical/longitudinal/" + ctx.patient + "/" + ctx.encounter;
async function summary(page, ctx) {
  const r = await page.evaluate(async u => { const x = await fetch(u, { cache: "no-store", headers: { Accept: "application/json" } }); let b = null; try { b = await x.json(); } catch {} return { status: x.status, body: b }; }, base(ctx) + "/summary");
  if (r.status !== 200 || r.body?.patientId !== ctx.patient || r.body?.encounterId !== ctx.encounter || !Number.isSafeInteger(r.body?.data?.revision)) throw new Error("encounter summary answered " + r.status);
  return r.body.data;
}
// One command with a fixed commandId, as the screens send it (a lost reply is replayed with the same id).
async function command(page, ctx, route, operation, inputs, revision, commandId = crypto.randomUUID()) {
  const r = await csrfPost(page, base(ctx) + "/" + route, { commandId, expectedRevision: revision, operation, inputs });
  let body = null; try { body = JSON.parse(r.text); } catch {}
  return { status: r.status, body, commandId };
}
// Encounter for the M04 -> M05 journey, through the M04 BFF the encounter worklist and the check-in panel call.
async function encounterFromM04(page, lang) {
  const patient = sql("privacy_synthetic_test", "SELECT subject_ref FROM medicuria_privacy.authority_evidence LIMIT 1").toLowerCase();
  if (!patient) throw new Blocked("no seeded synthetic patient");
  const ctx = { patient, encounter: crypto.randomUUID() };
  await signIn(page, "wardclerk");
  await page.goto(WEB + "/workforce/admissions/encounter-worklist", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  const pr = await csrfPost(page, base(ctx) + "/provision", {});
  if (pr.status !== 200) throw new Blocked(`M04 provision answered ${pr.status}`);
  const receipt = JSON.parse(pr.text);
  if (receipt.provisioned !== true || receipt.patientId !== ctx.patient || receipt.encounterId !== ctx.encounter) throw new Error("provision receipt does not match the request");
  await signIn(page, "wardmanager");
  const denied = await page.evaluate(async patientId =>
    (await fetch("/api/beds/proxy/encounter-worklist-patient/" + patientId, {cache: "no-store"})).status, ctx.patient);
  if (denied !== 403) throw new Error("ward manager without encounter.worklist received HTTP " + denied);
  await signIn(page, "chartclinician");
  await page.goto(WEB + M05.screens[0].route, { waitUntil: "domcontentloaded" });
  for (const operation of ["encounter.checkin", "encounter.activate"]) {
    const { revision } = await summary(page, ctx);
    const r = await command(page, ctx, "encounter-commands", operation, {}, revision);
    if (r.status !== 200) throw new Blocked(`M04 ${operation} answered ${r.status}`);
  }
  if ((await summary(page, ctx)).stage !== "ACTIVE") throw new Error("encounter is not ACTIVE after activation");
  return ctx;
}
// 3. Draft -> write -> persisted readback -> replay without duplicate -> the note screens open on the drawn menu.
async function journey(page, lang, ctx) {
  const noteId = crypto.randomUUID();
  const body = `SYNTHETIC-NAV ${lang} ${Date.now().toString(36)}`;
  let { revision } = await summary(page, ctx);
  const created = await command(page, ctx, "commands", "note.create_draft", { noteId }, revision);
  if (created.status !== 200 || created.body?.revision !== revision + 1) throw new Error(`note.create_draft answered ${created.status}`);
  revision = created.body.revision;
  // A retry after a lost reply (same commandId) must not create a second draft or advance the record.
  const replay = await command(page, ctx, "commands", "note.create_draft", { noteId }, revision - 1, created.commandId);
  if (![200, 409].includes(replay.status)) throw new Error("replayed create_draft answered " + replay.status);
  if ((await summary(page, ctx)).revision !== revision) throw new Error("a replayed command advanced the record");
  const written = await command(page, ctx, "commands", "note.write_draft", { noteId, body }, revision);
  if (written.status !== 200) throw new Error(`note.write_draft answered ${written.status}`);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id='${ctx.patient}' AND encounter_id='${ctx.encounter}'`) !== "1") throw new Error("case row not in database");
  const read = await readRecord(page, ctx, "notes", noteId);
  if (read.status !== 200 || !JSON.stringify(read.body).includes(body)) throw new Error(`note readback ${read.status} did not return the saved text`);
  const index = await readRecord(page, ctx, "note-index");
  if (index.status !== 200 || JSON.stringify(index.body).split(noteId).length - 1 > 1) throw new Error("note index lists the draft more than once");
  for (const id of ["M05-S04", "M05-S05", "M05-S02"]) {
    await page.goto(WEB + M05.screens.find(s => s.id === id).route, { waitUntil: "domcontentloaded" });
    await shellLang(page, lang);
    await assertActive(page, id, lang, false);
  }
  ctx.note = noteId;
  ctx.title = body;
  return `M04 encounter -> draft -> write -> readback; replay made no duplicate; S04/S05/S02 open; note ${noteId.slice(0, 8)}`;
}
// 3b. Diagnoses for the same encounter: the diagnosis read is answered by the server and the drawn S03 opens.
async function toDiagnoses(page, lang, ctx) {
  const lineage = await page.evaluate(async u => (await fetch(u, { cache: "no-store", headers: { Accept: "application/json" } })).status, "/api/diagnoses/proxy/lineage/" + ctx.encounter);
  if (lineage !== 200) throw new Error(`diagnosis lineage answered ${lineage}`);
  await page.goto(WEB + M05.screens[2].route, { waitUntil: "domcontentloaded" });
  await assertActive(page, "M05-S03", lang, false);
  return "diagnosis lineage 200 for the journey's encounter; S03 opens";
}
// 4. Refusals: another role, expired session and offline, each on a real screen with real identifiers.
async function readRecord(page, ctx, ...segments) {
  const path = "/api/clinical/longitudinal/" + [ctx.patient, ctx.encounter, ...segments].map(encodeURIComponent).join("/");
  return page.evaluate(async url => {
    const response = await fetch(url, {credentials: "same-origin", cache: "no-store", redirect: "error"});
    return {status: response.status, body: await response.json()};
  }, path);
}
async function requireNoteDenials(browser, lang, ctx, persona, allowedStatuses) {
  const session = await browser.newContext({ignoreHTTPSErrors: true});
  try {
    const page = await session.newPage();
    await signIn(page, persona);
    await page.goto(WEB + "/workforce/clinical-notes/note-signing-review");
    await shellLang(page, lang);
    if (persona === "wardclerk") {
      const worklist = await page.evaluate(async patient => {
        const response = await fetch("/api/beds/proxy/encounter-worklist-patient/" + patient, {cache: "no-store"});
        return response.status;
      }, ctx.patient);
      if (worklist !== 200) throw new Error("ward clerk clinical worklist returned " + worklist);
    }
    for (const segments of [["notes", ctx.note], ["note-index"]]) {
      const reply = await readRecord(page, ctx, ...segments);
      if (!allowedStatuses.includes(reply.status)) throw new Error(persona + " " + segments[0] + " returned " + reply.status);
      if (reply.body?.status !== reply.status || typeof reply.body.code !== "string"
          || Object.keys(reply.body).some(key => !["status", "code"].includes(key))
          || [ctx.title, ctx.note, ctx.patient, ctx.encounter].some(value => reply.body.code.includes(value))) {
        throw new Error(persona + " denial did not return the private error envelope");
      }
    }
    if ((await page.locator("main").innerText()).includes(ctx.title)) throw new Error(persona + " rendered the private note title");
  } finally {
    await session.close();
  }
}
async function refusals(browser, lang, ctx) {
  if (!ctx.note) throw new Blocked("no saved note for the access checks");
  const route = WEB + "/workforce/clinical-notes/note-signing-review";
  await requireNoteDenials(browser, lang, ctx, "procurement", [401]);
  await requireNoteDenials(browser, lang, ctx, "wardclerk", [403, 404]);
  const authorized = await browser.newContext({ignoreHTTPSErrors: true});
  try {
    const page = await authorized.newPage();
    await signIn(page, "chartclinician");
    await page.goto(route, { waitUntil: "domcontentloaded" });
    await assertActive(page, "M05-S04", lang, false);
    if ((await readRecord(page, ctx, "notes", ctx.note)).status !== 200) throw new Error("authorized note missing before the checks");
    await authorized.setOffline(true);
    const offline = await page.evaluate(u => fetch(u, { cache: "no-store" }).then(() => "answered", () => "failed"), base(ctx) + "/notes/" + ctx.note);
    await authorized.setOffline(false);
    if (offline !== "failed") throw new Error("an offline note read was answered");
    const {status: unknown} = await readRecord(page, ctx, "notes", crypto.randomUUID());
    if (unknown !== 404) throw new Error("unknown note returned " + unknown);
    await authorized.clearCookies();
    const {status: signedOut} = await readRecord(page, ctx, "notes", ctx.note);
    if (signedOut !== 401) throw new Error("signed-out note read returned " + signedOut);
    await page.reload({ waitUntil: "domcontentloaded" });
    if ((await page.locator("body").innerText()).includes(ctx.title)) throw new Error("private note still rendered after sign-out");
    return "procurement denied at clinical admission; admitted ward clerk denied note and index; offline, unknown note and signed-out read verified";
  } finally {
    await authorized.close();
  }
}
// 5. Keyboard and mobile: skip link, drawer open/Escape/focus return, no horizontal scroll at 375 px.
async function keyboardMobile(browser, lang) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, "clinician");
    for (const s of M05.screens) {
      await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
      await shellLang(page, lang);
      await assertActive(page, s.id, lang);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) throw new Error(`${s.id} scrolls horizontally by ${over}px at 375px`);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#app-sidebar").waitFor({ state: "attached" });
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.activeElement?.getAttribute("href") === "#app-content"))) throw new Error("first Tab is not the skip link");
    // The skip link shows over the corner that holds Menu while it has the focus: the next Tab moves on, as a keyboard user does (as nav_m08_browser.cjs).
    await page.keyboard.press("Tab");
    const menu = await shellControls.openPhoneMenu(page);
    if ((await menu.getAttribute("aria-expanded")) === "true") await menu.click();
    await menu.focus(); await page.keyboard.press("Enter");
    await waitUntil(page, () => Boolean(document.activeElement?.closest("#app-sidebar")), null, 5000);
    await page.keyboard.press("Escape");
    await waitUntil(page, () => document.activeElement?.getAttribute("aria-controls") === "app-sidebar", null, 5000);
    await shellControls.openPhoneMenu(page);
    await sidebarItem(page, lang).click();
    await assertActive(page, "M05-S01", lang);
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-mobile-M05-S01.png`)), fullPage: true });
    return "375px: 5/5 screens without horizontal scroll; skip link, drawer Escape focus return, drawn Consultations from the phone menu";
  } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  { const c = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await c.newPage();
    await step("seed", "M32-directive", p, () => directive(p)); await c.close(); }
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-CA" : "en-CA" });
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
    let encounter = null;
    await step(lang, "M05-signin", page, () => signIn(page, "clinician"));
    await step(lang, "M05-click-through", page, () => clickThrough(page, lang));
    await step(lang, "M05-deep-link-history", page, () => deepLinkHistory(page, lang));
    await step(lang, "M04-to-M05-encounter", page, async () => { encounter = await encounterFromM04(page, lang); return "provisioned, checked in and activated through M04 screens"; });
    await step(lang, "M05-journey", page, () => { if (!encounter) throw new Blocked("no encounter from M04 in this run"); return journey(page, lang, encounter); });
    await step(lang, "M05-S04-to-S03", page, () => { if (!encounter?.note) throw new Blocked("no note from the journey in this run"); return toDiagnoses(page, lang, encounter); });
    await step(lang, "M05-refusals", null, () => { if (!encounter) throw new Blocked("no encounter from M04 in this run"); return refusals(browser, lang, encounter); });
    await step(lang, "M05-keyboard-mobile", null, () => keyboardMobile(browser, lang));
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { module: "M05", head: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID || null, steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked}`);
  process.exitCode = summary.failed || summary.blocked ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
