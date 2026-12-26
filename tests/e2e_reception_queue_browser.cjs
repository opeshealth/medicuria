#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
// SYNTHETIC-DATA ONLY browser evidence for the drawn Reception queue pages (docs/drawings/4-reception.INTEGRATION.md; ReceptionDesk.tsx,
// ReceptionPages.tsx, ReceptionWorkflows.tsx, ReceptionOutputs.tsx, components/check-in/SelfRegistration.tsx). Journeys:
//  - Today's queue (/workforce?desk=queue): by service, Call next, print the queue list preview -> M31 print-release row.
//  - Waiting room screen (?desk=screen): opens, shows called numbers, voice toggle EN/FR.
//  - Check-in points (?desk=points): five-step New point wizard -> consultation_points row; Edit; Poster and Door card previews;
//    block/floor choices come from the reception settings.
//  - Patient phone self check-in (/check-in?point=<QR token>, public): name, phone optional, questions, Get my queue number ->
//    consultation_arrivals row with a number; replay of the same command makes no duplicate.
//  - Patients (?desk=patients): recent rows, Show more, Health ID "—" unless issued; Patient documents (?desk=documents): patient card,
//    appointment slip, registration form print -> print-release rows.
// Reload persistence, no-duplicate retries (database counts), wrong role refused. EN+FR x desktop 1280x800 + phone 375x812.
// Every case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. Nothing here is a clinical, security or production acceptance.
// Usage: node tests/e2e_reception_queue_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { proveIdentity } = require("./helpers/prove-identity.cjs");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const { releaseArrival } = require("./helpers/release-arrival.cjs");
const settingsKit = require("./helpers/reception-settings.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const e2eEnv = require("./helpers/e2e-env.cjs");
const WEB = e2eEnv.WEB_ORIGIN; // E2E_WEB_ORIGIN, default the CI host
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-reception-queue-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
const desk = p => `/workforce?desk=${p}`;
const CLIN = "clinical_synthetic_test", OPS = "operations_synthetic_test";

// Evidence reads through the stack's own postgres container as admin; the app itself uses restricted roles.
function sql(db, query) {
  return e2eEnv.sql(db, query); // E2E_PG_EXEC: CI compose postgres by default, "demo" for the Patroni leader
}
const newUuid = () => e2eEnv.newUuid();
// The drawn print previews record through POST M31/print-releases (components/print/print-release.ts), stored in m31_print_releases (V960);
// document_print_releases is the older rendition table (V146) and never sees these prints.
const printCount = () => Number(sql(OPS, "SELECT count(*) FROM medicuria_operations.m31_print_releases"));
// Every staff context runs on the hospital clock (Africa/Douala), as a desk PC in the hospital does: the booking form matches slot times
// on that clock.
const HOSPITAL_TZ = "Africa/Douala";

// Visible words pinned from ReceptionPages.tsx / ReceptionDesk.tsx text tables.
const T = {
  en: { showMore: "Show more", consentPending: /consent/i, getNumber: /queue number/i },
  fr: { showMore: "Afficher plus", consentPending: /consentement/i, getNumber: /numéro/i },
};

const { Blocked, NotVerified } = drawnNav;
let report = () => {};
const missing = new Set();
function record(lang, screen, id, status, detail) { report(screen, lang, id, status, detail); }
async function step(page, lang, screen, id, fn) {
  try { await fn(); record(lang, screen, id, "PASS", ""); }
  catch (e) {
    const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
    record(lang, screen, id, status, String(e.message).slice(0, 300));
  }
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen}-${id}.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
}
// A selector the journey needs: when absent it is recorded in the missing-selector list and the step is NOT_VERIFIED.
async function need(page, selector, timeout = 15000) {
  const l = page.locator(selector).first();
  try { await l.waitFor({ state: "attached", timeout }); } catch { missing.add(selector); throw new NotVerified(`selector not found: ${selector}`); }
  return l;
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };
const isPost = (r, re) => r.request().method() === "POST" && re.test(new URL(r.url()).pathname);

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname.startsWith("/workforce"), { timeout: 30000 }), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.querySelector("main")?.lang === l, lang, 10000);
}
async function open(page, lang, p) {
  await page.goto(WEB + desk(p), { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
}
async function bffPost(page, url, body, key) {
  return page.evaluate(async ([u, b, k]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const r = await fetch(u, { method: "POST", cache: "no-store", body: JSON.stringify(b),
      headers: { accept: "application/json", "Content-Type": "application/json", "x-synq-ops-csrf": csrf, ...(k ? { "Idempotency-Key": k } : {}) } });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [url, body, key]);
}
// The drawn print preview: press its print button (window.print stubbed) and wait for the M31 print-release POST.
async function printFromPreview(page, what) {
  const before = printCount();
  // Sheet previews (SheetDialog) and page previews (PrintPreview with an iframe) are both [data-reception-print-preview] dialogs.
  const dialog = await need(page, '[data-reception-print-preview], [role=dialog]:has([data-reception-sheet])');
  await page.evaluate(() => { window.print = () => {}; for (const f of document.querySelectorAll("iframe")) { try { f.contentWindow.print = () => {}; } catch {} } });
  const pr = awaitResponse(page, r => isPost(r, /print-releases/));
  const confirm = dialog.locator("[data-reception-print-confirm]");
  const btn = (await confirm.count()) ? confirm.first() : page.locator('[role=dialog] button.button-primary').last();
  if (!(await btn.count())) { missing.add(`${what}: print button in preview`); throw new NotVerified("no print button in the preview"); }
  await btn.click();
  const r = await pr;
  if (!r) throw new Error(`${what}: no POST to print-releases after printing`);
  if (![200, 201].includes(r.status())) throw new Error(`${what}: print release answered ${r.status()}`);
  const after = printCount();
  if (after !== before + 1) throw new Error(`${what}: print-release rows ${before} -> ${after}, expected +1`);
  await page.keyboard.press("Escape").catch(() => {});
  return dialog;
}

const uniq = Date.now().toString(36);


// ---- Preconditions the test makes for itself ------------------------------------------------------------------------------------
// Words of the drawn Appointments forms (same as tests/e2e_nav_m02_browser.cjs).
const AP = {
  en: { slots: "Clinic slots", proof: "Identity checked with", proofDob: "Date of birth told by the patient", service: "Service", date: "Date", time: "Time", reason: "Reason" },
  fr: { slots: "Créneaux de consultation", proof: "Identité contrôlée avec", proofDob: "Date de naissance dite par le patient", service: "Service", date: "Date", time: "Heure", reason: "Motif" },
};
const DOB = "1980-01-01";
const facilityDate = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + n * 86400e3));
async function bffGet(page, url) {
  return page.evaluate(async u => { const r = await fetch(u, { cache: "no-store" }); let json = null; try { json = await r.json(); } catch {} return { status: r.status, json }; }, url);
}
// Blocks, floors and departments for the point wizard come from reception settings; when empty the facility administrator sets
// synthetic ones by posting the full current object back with only those lists filled (as ReceptionSettingsForm does).
async function ensurePlaces(page) {
  await signIn(page, "registrar");
  const r = await bffGet(page, "/api/registry/proxy/reception-settings");
  if (r.status !== 200 || !Array.isArray(r.json?.settings)) throw new Blocked(`reception settings unreadable (${r.status})`);
  const val = k => r.json.settings.find(x => x.key === "m01.reception." + k)?.value;
  const lines = v => Array.isArray(v) ? v.join("\n") : String(v ?? "");
  const have = k => lines(val(k)).trim().length > 0;
  if (have("pointBlocks") && have("pointFloors") && have("pointDepartments")) return "present";
  // Empty lists on a fresh stack: the reception settings administrator (helpers/reception-settings.cjs RECEPTION_ADMIN) fills synthetic
  // ones and they are kept (the wizard needs them for the rest of the run). The helper posts the whole object, as ReceptionSettingsForm does.
  const fill = {};
  if (!have("pointBlocks")) fill.pointBlocks = "A|Block A|Bloc A\nB|Block B|Bloc B";
  if (!have("pointFloors")) fill.pointFloors = "0|Ground floor|Rez-de-chaussée\n1|First floor|Premier étage";
  if (!have("pointDepartments")) fill.pointDepartments = "OPD|Outpatients|Consultations externes";
  const admin = await page.context().browser().newContext({ ignoreHTTPSErrors: true });
  try {
    const p = await admin.newPage();
    await signIn(p, settingsKit.RECEPTION_ADMIN);
    const w = await settingsKit.writeReception(p, fill);
    if (![200, 201].includes(w.status)) throw new Blocked(`could not set reception places as ${settingsKit.RECEPTION_ADMIN} (${w.status} ${JSON.stringify(w.json).slice(0, 120)})`);
  } finally { await admin.close().catch(() => {}); }
  await signIn(page, "registrar");
  return "set";
}
// A synthetic patient with a booked appointment tomorrow: registrar registers, scheduler makes a resource, scheduler publishes a
// slot (API), registrar books it through the drawn form (the booking needs the desk's identity proof, which only the form makes).
async function ensureAppointment(page, lang, s) {
  const t = AP[lang];
  // The triage nurse registers: whoever registered a provisional patient may not also prove that patient's identity
  // (PatientIdentityProofService, second_person_required), and the receptionist proves it in the booking form below.
  await signIn(page, "triagenurse");
  s.legalName = `SYNTHETIC-E2E docs ${s.label}`;
  const cid = newUuid();
  const reg = await bffPost(page, "/api/registry/proxy/register", { commandId: cid, legalName: s.legalName, dateOfBirth: DOB, estimatedAgeYears: null,
    birthInformation: "KNOWN", language: lang, administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE" }, cid);
  if (reg.status !== 201 || !reg.json?.patientId) throw new Blocked(`registration ${reg.status}`);
  s.patient = reg.json.patientId;
  await signIn(page, "scheduler");
  const code = `SYN_DOCS_${s.label}`.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 40);
  const res = await bffPost(page, "/api/scheduling/proxy/resources", { resourceCode: code, resourceType: "CLINIC" }, newUuid());
  if (![200, 201].includes(res.status) || !res.json?.id) throw new Blocked(`resource ${res.status}`);
  const day = facilityDate(2);
  // The scheduler publishes the slot, not the registrar: publishing needs m02:slot_publish, which the receptionist persona does not hold
  // (secrets.sh, pilot-roles.catalog), so the Reception "Publish slot" form is not this setup's path. 09:00 at the hospital is 08:00 UTC
  // (Africa/Douala is UTC+1 all year, no daylight saving), the time the booking form below asks for.
  const slot = await bffPost(page, "/api/scheduling/proxy/slots", { resourceId: res.json.id, startsAt: `${day}T08:00:00.000Z`, endsAt: `${day}T08:30:00.000Z` }, newUuid());
  if (![200, 201].includes(slot.status)) throw new Blocked(`slot publish ${slot.status}`);
  await signIn(page, "registrar");
  await page.goto(WEB + desk("appointments") + "&book=" + encodeURIComponent(s.patient), { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const f = page.locator('[data-reception-form="book"]');
  await f.waitFor({ timeout: 15000 });
  await proveIdentity(f, t, DOB);
  await f.getByLabel(t.service, { exact: true }).selectOption(res.json.id);
  await f.getByLabel(t.date, { exact: true }).fill(day);
  await f.getByLabel(t.time, { exact: true }).selectOption("09:00");
  await f.getByLabel(t.reason, { exact: true }).fill("SYNTHETIC-E2E documents");
  const bk = awaitResponse(page, r => isPost(r, /\/api\/scheduling\/proxy\/appointments$/));
  await f.locator("[data-reception-run]").click();
  const br = await bk; if (![200, 201].includes(br?.status())) throw new Blocked(`booking ${br?.status()}`);
  s.appointmentId = (await br.json()).id;
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE id='${s.appointmentId}'`) !== "1") throw new Error("appointment not in database");
  await signIn(page, "registrar");
}


// The check-in point lists are settings, proved both ways: custom lists appear in the New point wizard, then the originals come back.
// Changed by the reception settings administrator in its own context (helpers/reception-settings.cjs), restored in finally.
async function pointListsSetting(page, lang) {
  const tag = uniq.toUpperCase().slice(-4);
  const custom = { pointBlocks: `Z${tag}|Block Z${tag}|Bloc Z${tag}`, pointFloors: `9|Floor nine ${tag}|Étage neuf ${tag}`,
    pointDepartments: `SYN${tag}|Synthetic dept ${tag}|Service synthétique ${tag}` };
  const browser = page.context().browser();
  const wizardWords = async () => {
    await open(page, lang, "points");
    await (await need(page, "[data-point-new]")).click();
    await need(page, "[data-reception-point-wizard]");
    // Walk the wizard far enough to see every select (names step, then place step); collect all option words.
    const words = new Set();
    const card = page.locator("[data-reception-point-wizard] .cx-card, main .cx-card").filter({ has: page.locator("h2") }).first();
    for (let k = 0; k < 2; k++) {
      for (const o of await card.locator("select option").allTextContents()) words.add(o.trim());
      await fillStep(card, `settings ${k}`);
      await card.locator("[data-point-wizard-next]").click();
    }
    for (const o of await card.locator("select option").allTextContents()) words.add(o.trim());
    return [...words].join(" | ");
  };
  const set = await settingsKit.withReceptionSettings({ browser, signIn, changes: custom, Blocked });
  try {
    await signIn(page, "registrar");
    const shown = await wizardWords();
    for (const w of lang === "fr" ? [`Bloc Z${tag}`, `Étage neuf ${tag}`, `Service synthétique ${tag}`] : [`Block Z${tag}`, `Floor nine ${tag}`, `Synthetic dept ${tag}`])
      if (!shown.includes(w)) throw new Error(`custom setting value "${w}" not offered in the wizard (saw: ${shown.slice(0, 200)})`);
  } finally {
    const warn = await set.restore();
    if (warn) record(lang, "reception-settings", "restore-originals", "BROKEN", warn);
  }
  // Restored: the custom block is no longer offered.
  const back = await wizardWords();
  if (back.includes(`Z${tag}`)) throw new Error("custom block still offered after the originals were restored");
}
// Display locale (m01.facility.displayLocaleFr/En, reception-kit useDisplayLocale): the consent follow-up "Due by" date on Tasks carries
// data-reception-date (ISO) and data-reception-locale. The administrator sets another locale; the date must then be formatted with it
// (compared with Intl in the page), and the original comes back after the restore.
async function displayLocaleSetting(page, lang) {
  const key = lang === "fr" ? "displayLocaleFr" : "displayLocaleEn";
  const other = lang === "fr" ? "fr-CA" : "en-US";
  const shownDate = async () => {
    await open(page, lang, "tasks");
    const d = page.locator("[data-reception-date]").first();
    try { await d.waitFor({ state: "attached", timeout: 15000 }); }
    catch { throw new NotVerified("no consent follow-up on Tasks, so no date formatted with the display locale is shown"); }
    return d.evaluate(e => {
      const iso = e.getAttribute("data-reception-date"), loc = e.getAttribute("data-reception-locale");
      return { loc, text: (e.textContent || "").trim(), iso };
    });
  };
  const formatted = (iso, loc) => page.evaluate(([i, l]) => new Date(i).toLocaleString(l, { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" }), [iso, loc]);
  await signIn(page, "registrar");
  const before = await shownDate();
  if (before.loc === other) throw new NotVerified(`the display locale is already ${other}; nothing to switch`);
  const set = await settingsKit.withReceptionSettings({ browser: page.context().browser(), signIn, changes: { [key]: other }, Blocked });
  try {
    const after = await shownDate();
    if (after.loc !== other) throw new Error(`display locale ${other} saved but the date is formatted with ${after.loc}`);
    const want = await formatted(after.iso, other);
    if (after.text !== want) throw new Error(`date reads "${after.text}", expected "${want}" in ${other}`);
  } finally {
    const warn = await set.restore();
    if (warn) record(lang, "reception-settings", "restore-display-locale", "BROKEN", warn);
  }
  const restored = await shownDate();
  if (restored.loc !== before.loc) throw new Error(`display locale reads ${restored.loc} after restore, expected ${before.loc}`);
}

// ---- Check-in points -----------------------------------------------------------------------------------------------------------------
// Fill the visible step: empty text inputs get a value, selects get their first real option, the first checkbox is ticked.
async function fillStep(card, label) {
  for (const inp of await card.locator('input[type="text"], input:not([type])').all()) {
    if (!(await inp.isVisible()) || (await inp.inputValue())) continue;
    // A door holds 24 characters at most (QueueCalls.door), a name 60.
    await inp.fill(`SYN ${label}`.slice(0, (await inp.getAttribute("data-point-field")) === "door" ? 24 : 60).trim());
  }
  for (const s of await card.locator("select").all()) {
    if (!(await s.isVisible()) || (await s.inputValue())) continue;
    const v = await s.locator("option").evaluateAll(os => os.map(o => o.value).find(x => x));
    if (v) await s.selectOption(v);
  }
  const box = card.locator('input[type="checkbox"]').first();
  if (await box.count() && !(await box.isChecked())) await box.check().catch(() => {});
}
async function newPoint(page, lang, s) {
  await open(page, lang, "points");
  await (await need(page, "[data-point-new]")).click();
  await need(page, "[data-reception-point-wizard]");
  const card = page.locator("[data-reception-point-wizard] .cx-card, main .cx-card").filter({ has: page.locator("h2") }).first();
  // Step 2 (place): block and floor options must come from the reception settings, not from code.
  const before = Number(sql(CLIN, "SELECT count(*) FROM consultation_points"));
  for (let k = 0; k < 4; k++) {
    if (k === 1) {
      // A door longer than the service accepts is refused here in words, before anything is saved.
      const door = card.locator('[data-point-field="door"]');
      await door.fill("X".repeat(25));
      await fillStep(card, `${s.label} ${k}`);
      await card.locator("button.button-primary").last().click();
      await page.locator("[data-reception-point-wizard] [role=alert]").first().waitFor({ timeout: 5000 }).catch(() => { throw new Error("the wizard accepted a door of 25 characters"); });
      await door.fill("");
    }
    await fillStep(card, `${s.label} ${k}`);
    if (k === 1) {
      const opts = await card.locator("select").first().locator("option").count();
      if (opts < 2) throw new NotVerified("no block choices: reception settings provide no blocks/floors");
    }
    await card.locator("button.button-primary").last().click();
    const err = page.locator("main [role=alert]").first();
    if (await err.count() && await err.isVisible()) throw new Error(`wizard step ${k + 1} refused: ${(await err.textContent()).trim()}`);
  }
  const saved = awaitResponse(page, r => r.request().method() === "POST" && /points/.test(new URL(r.url()).pathname));
  await (await need(page, "[data-reception-save-point]")).click();
  const r = await saved; if (!r || ![200, 201].includes(r.status())) throw new Error(`point save ${r?.status()}`);
  // The place, the staff and the question are saved after the point itself; the wizard closes only when all of them are kept.
  await page.locator("[data-reception-point-wizard]").waitFor({ state: "detached", timeout: 20000 }).catch(async () => {
    throw new Error("the new point was not saved whole: " + ((await page.locator("[data-reception-point-wizard] [role=alert]").allTextContents()).join(" ").trim() || "the wizard stayed open"));
  });
  const after = Number(sql(CLIN, "SELECT count(*) FROM consultation_points"));
  if (after !== before + 1) throw new Error(`consultation_points ${before} -> ${after}, expected +1`);
  const row = sql(CLIN, "SELECT point_id||'|'||qr_token||'|'||name_en FROM consultation_points ORDER BY created_at DESC LIMIT 1").split("|");
  [s.pointId, s.qrToken, s.pointName] = row;
  // Retry the same save (lost reply): replaying the wizard command must not add a second point.
  const body = r.request().postDataJSON(), key = (await r.request().allHeaders())["idempotency-key"];
  if (key) {
    const again = await bffPost(page, new URL(r.url()).pathname, body, key);
    if (again.status >= 500) throw new Error(`replayed point save answered ${again.status}`);
    if (Number(sql(CLIN, "SELECT count(*) FROM consultation_points")) !== after) throw new Error("replayed point save wrote a duplicate");
  } else throw new NotVerified("point save carried no Idempotency-Key to replay");
}
async function pointsReload(page, lang, s) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await need(page, `[data-point="${s.pointId}"]`);
}
async function editPoint(page, lang, s) {
  await open(page, lang, "points");
  const row = await need(page, `[data-point="${s.pointId}"]`);
  await row.locator('[data-point-admin="edit"]').click();
  await need(page, "[data-reception-point-wizard]");
  const rev = sql(CLIN, `SELECT revision FROM consultation_points WHERE point_id='${s.pointId}'`);
  const card = page.locator("[data-reception-point-wizard] .cx-card, main .cx-card").filter({ has: page.locator("h2") }).first();
  const name = card.locator('input[type="text"], input:not([type])').first();
  await name.fill(`SYN edited ${s.label}`.slice(0, 60));
  // Walk to the review step; a step the wizard refuses (door already used, no doctor) is reported with its own words.
  for (let k = 0; k < 4; k++) {
    // The saved block, floor and door arrive after the wizard opens: typing before that would replace the point's own door.
    if (k === 1) await waitUntil(page, () => { const i = document.querySelector('[data-point-wizard-step="1"] input'); return !!i && !!i.value; }, null, 10000)
      .catch(() => { throw new Error("the edit wizard did not show the point's saved door"); });
    await fillStep(card, `edit ${k}`);
    await card.locator("[data-point-wizard-next]").click();
    const err = page.locator("[data-reception-point-wizard] [role=alert]").first();
    if (await err.count() && await err.isVisible() && ((await err.textContent()) || "").trim())
      throw new Error(`edit wizard step ${k + 1} refused: ${(await err.textContent()).trim()}`);
  }
  const saved = awaitResponse(page, r => /points/.test(new URL(r.url()).pathname) && ["POST", "PUT", "PATCH"].includes(r.request().method()));
  await (await need(page, "[data-reception-save-point]")).click();
  const r = await saved; if (!r || r.status() >= 300) throw new Error(`point edit ${r?.status()}`);
  const after = sql(CLIN, `SELECT revision||'|'||name_en FROM consultation_points WHERE point_id='${s.pointId}'`);
  if (after.split("|")[0] === rev) throw new Error("point revision did not change after Edit");
  if (!after.includes("edited")) throw new Error(`edited name not read back: ${after}`);
}
async function posterAndCard(page, lang, s) {
  await open(page, lang, "points");
  const row = await need(page, `[data-point="${s.pointId}"]`);
  for (const sel of ["[data-point-poster]", "[data-point-door-card]"]) {
    const b = row.locator(sel);
    if (await b.isDisabled()) throw new Error(`${sel} disabled on an open point with a QR token`);
    await b.click();
    await need(page, "[role=dialog] img[src^='data:image']");
    await page.keyboard.press("Escape");
    const close = page.locator("[role=dialog] button.button-secondary").last();
    if (await page.locator("[role=dialog]").count() && await close.count()) await close.click().catch(() => {});
  }
}

// ---- Patient phone self check-in (public, no staff session) ---------------------------------------------------------------------
async function selfCheckIn(browser, lang, vp, s) {
  if (!s.qrToken) throw new Blocked("no point was created, so there is no QR token");
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport: VIEWPORTS[vp] });
  const page = await ctx.newPage();
  try {
    await page.goto(`${WEB}/check-in?point=${s.qrToken}&lang=${lang}`, { waitUntil: "domcontentloaded" });
    const before = Number(sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE point_id='${s.pointId}'`));
    await (await need(page, "#self-name")).fill(`SYNTHETIC-E2E self ${s.label}`);
    await page.locator("#self-phone").fill("677 000 001");
    // First question (and any other required ones): first real option or a short text.
    for (const q of await page.locator('[id^="q-"]').all()) {
      if ((await q.evaluate(e => e.tagName)) === "SELECT") { const v = await q.locator("option").evaluateAll(os => os.map(o => o.value).find(x => x)); if (v) await q.selectOption(v); }
      else await q.fill("SYN");
    }
    const sent = awaitResponse(page, r => isPost(r, /\/api\/check-in\/self\/?$/));
    await page.locator('form button[type="submit"]').first().click();
    const r = await sent; if (!r || ![200, 201].includes(r.status())) throw new Error(`self check-in answered ${r?.status()}`);
    const ticket = await r.json();
    await page.locator("[aria-live=polite]").filter({ hasText: String(ticket.queueNumber ?? "") }).first().waitFor({ timeout: 15000 });
    const rows = sql(CLIN, `SELECT count(*)||'|'||max(queue_number) FROM consultation_arrivals WHERE point_id='${s.pointId}' AND channel='SELF'`).split("|");
    if (Number(rows[0]) !== before + 1) throw new Error(`arrivals ${before} -> ${rows[0]}, expected +1`);
    if (!rows[1]) throw new Error("arrival has no queue number in the database");
    // Replay of the same command (lost reply): same arrival, no duplicate.
    const body = r.request().postDataJSON();
    const again = await page.evaluate(async b => (await fetch("/api/check-in/self", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) })).status, body);
    if (again >= 500) throw new Error(`replay answered ${again}`);
    const n = Number(sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE command_id='${body.commandId}'`));
    if (n !== 1) throw new Error(`replay of command ${body.commandId} gave ${n} arrival rows`);
    s.queueNumber = rows[1];
    s.arrivalId = sql(CLIN, `SELECT arrival_id FROM consultation_arrivals WHERE command_id='${body.commandId}'`);
    await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-reception-queue-${vp}-self-check-in-ticket.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
  } finally { await ctx.close(); }
}


// Confirm identity of the self check-in arrival (as tests/e2e_reception_arrivals_browser.cjs confirm-identity-registered), so it can be called.
async function identifyArrival(page, lang, s) {
  if (!s.arrivalId || !s.patient) throw new Blocked("no self check-in arrival or no synthetic patient to identify it with");
  await page.goto(WEB + desk("identify") + `&arrival=${encodeURIComponent(s.arrivalId)}&patient=${encodeURIComponent(s.patient)}`, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const pg = await need(page, "[data-reception-identify-page]");
  await pg.locator("[data-reception-send-queue]").waitFor({ timeout: 20000 });
  // A hospital with one consultation point is not asked which: the list then does not stand on the page.
  if (await pg.locator("[data-reception-service-point]").count()) await pg.locator("[data-reception-service-point]").selectOption(s.pointId);
  await pg.locator("[data-reception-visit-type]").selectOption("NEW_PROBLEM");
  await pg.locator("[data-reception-payment-intent]").selectOption("INSURANCE_CHECKED");
  const sent = awaitResponse(page, r => isPost(r, new RegExp(`/arrivals/${s.arrivalId}/identify$`)));
  await pg.locator("[data-reception-send-queue]").click();
  const r = await sent;
  if (r && r.status() === 404) {
    // covered() (ConsultationArrivalHttpHandler.java) asks for "triage:read" evidence, which the receptionist deliberately does not hold
    // (pilot-roles.catalog): the drawn Identify step then answers not_found. An application defect, so it is BROKEN, not BLOCKED.
    const code = (await r.json().catch(() => null))?.error || "";
    throw new Error(`identify 404 ${code}: covered() needs triage:read evidence, which reception does not hold (patient scope ${process.env.MEDICURIA_SYNTHETIC_PATIENT_SCOPE || "listed"})`);
  }
  if (!r || ![200, 201].includes(r.status())) throw new Error(`identify ${r?.status()}`);
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE arrival_id='${s.arrivalId}' AND state='REGISTERED' AND patient_id='${s.patient}'`) !== "1")
    throw new Error("arrival not REGISTERED for the patient in the database");
  s.identified = true;
}

// ---- Today's queue and waiting room screen ---------------------------------------------------------------------------------------
async function queueByService(page, lang) {
  await open(page, lang, "queue");
  await need(page, "main table.list-rows, main .cx-empty");
  const chips = page.locator("main .cx-chips button");
  if (!(await chips.count())) { missing.add("main .cx-chips button (queue by service)"); throw new NotVerified("no service filter chips on Today's queue"); }
  await chips.nth(Math.min(1, (await chips.count()) - 1)).click();
}
async function callNext(page, lang, s) {
  await open(page, lang, "queue");
  // Prefer the test's own identified arrival; its row carries data-row=<arrivalId> (fallback: the row showing its queue number).
  let row = page.locator(`main tr[data-row="${s.arrivalId}"]`);
  if (!(await row.count()) && s.queueNumber) row = page.locator("main table.list-rows tbody tr").filter({ hasText: new RegExp(`\\b${s.queueNumber}\\b`) });
  let call = row.locator('[data-reception-queue="CALL"]').first();
  if (!(await call.count()) && s.arrivalId) {
    if (!s.identified) throw new Blocked("the arrival was not identified in identify-self-arrival, so the queue gate cannot release it");
    // Option B: the queue gate holds the arrival; release it through the triage/cashier fixtures (tests/helpers/release-arrival.cjs).
    const release = () => releaseArrival({ arrivalId: s.arrivalId, patientId: s.patient, pointId: s.pointId, browser: s.browser, signIn, web: WEB });
    let res = await release();
    for (const x of res.steps || []) record(lang, "reception-queue-release", x.step, x.status, x.detail);
    if (!res.released && /not_configured/i.test(String(res.blockedReason))) {
      // A fresh stack has no currency and no consultation tariff (the fee is the governed TRIAGE_ARRIVAL mapping and price, consultation-fee.json). The
      // hospital's own switch for that is workflowRules.triage.payment_before_consultation: the administrator turns it off for this call
      // only and it is restored at once. What this proves is the Call path, not payment; the payment gate has its own tests.
      const rule = await settingsKit.withWorkflowRule({ browser: s.browser, signIn, key: "triage.payment_before_consultation", enabled: false, Blocked });
      try {
        res = await release();
        for (const x of res.steps || []) record(lang, "reception-queue-release", "payment-off-" + x.step, x.status, x.detail);
      } finally {
        const warn = await rule.restore();
        if (warn) record(lang, "reception-settings", "restore-payment-before-consultation", "BROKEN", warn);
      }
      record(lang, "reception-queue-release", "payment-rule-off-for-call", "NOT_VERIFIED", "no currency or consultation tariff on this stack: released with payment_before_consultation off (restored); payment clearance not proven here");
    }
    if (!res.released) throw new Blocked(`arrival not released: ${res.blockedReason}`);
    await signIn(page, "registrar");
    await open(page, lang, "queue");
    // The list is read after the page opens: wait for the row before deciding that it is not there.
    row = page.locator(`main tr[data-row="${s.arrivalId}"]`);
    await row.first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
    call = row.locator('[data-reception-queue="CALL"]').first();
    await call.waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  }
  if (!(await call.count())) {
    const st = s.arrivalId ? sql(CLIN, `SELECT state FROM consultation_arrivals WHERE arrival_id='${s.arrivalId}'`) : "none";
    const text = (await row.first().textContent().catch(() => "")) || "";
    throw new Blocked(`the identified arrival (state ${st}) offers no Call on Today's queue: row "${text.trim().slice(0, 120)}". If the payment/triage gate holds it, the missing path is a cashier (M19) or triage fixture that releases a SELF arrival in CI; none is used by tests/e2e_reception_arrivals_browser.cjs either`);
  }
  s.calledNumber = ((await call.locator("xpath=ancestor::tr[1]").locator("td").first().textContent()) || "").trim().match(/\d+/)?.[0];
  if (s.queueNumber) s.calledNumber = String(s.queueNumber);
  const before = sql(CLIN, `SELECT count(*) FROM consultation_arrivals a WHERE a.point_id='${s.pointId}'`);
  // The desk calls through the front-desk queue (consultation:arrival), never the clinical queue route.
  const resp = awaitResponse(page, r => r.request().method() === "POST" && /\/api\/clinical\/triage\/arrivals\/queue\/[^/]+$/.test(new URL(r.url()).pathname));
  await call.click();
  const r = await resp; if (!r || r.status() >= 300) throw new Error(`Call answered ${r?.status()}`);
  // Retry of the same Call is answered without a second arrival.
  const key = (await r.request().allHeaders())["idempotency-key"];
  if (key) { const again = await bffPost(page, new URL(r.url()).pathname, r.request().postDataJSON() ?? {}, key); if (again.status >= 500) throw new Error(`replayed Call ${again.status}`); }
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals a WHERE a.point_id='${s.pointId}'`) !== before) throw new Error("calling wrote a new arrival");
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  await need(page, "main table.list-rows");
}
async function printQueue(page, lang) {
  await open(page, lang, "queue");
  await (await need(page, "[data-reception-print]")).click();
  await printFromPreview(page, "queue list");
}
async function waitingScreen(page, lang, s) {
  await open(page, lang, "screen");
  const screen = await need(page, "[data-reception-screen]");
  if (!s.calledNumber) throw new NotVerified("no arrival was called in queue-call-next, so no called number to look for");
  if (!((await screen.textContent()) || "").includes(s.calledNumber)) throw new Error(`called number ${s.calledNumber} not on the waiting room screen`);
  const voice = await need(page, "[data-reception-voice]");
  const a = (await voice.textContent()).trim();
  await voice.click();
  const b = (await voice.textContent()).trim();
  if (a === b) throw new Error("voice toggle did not switch EN/FR");
  await voice.click();
}

// Waiting-room "Earlier · Déjà appelés" count (facility setting m03.queueDisplay.earlierCount, V1154): set as a persona with
// consultation:manage (orgeditor, clinical roster grant 90 in init/secrets.sh) through the BFF; the point's waiting-room screen
// (/queue-display?point=) then lists at most that many numbers, and a dash when it is 0. The original value is restored in finally.
async function earlierCountSetting(page, lang) {
  const URL_ = "/api/clinical/triage/queue-calls/display-settings";
  const pointId = sql(CLIN, "SELECT point_id FROM consultation_points WHERE active ORDER BY created_at LIMIT 1");
  if (!pointId) throw new Blocked("no active consultation point to show a waiting-room screen for");
  await signIn(page, "orgeditor");
  const cur = await bffGet(page, URL_);
  if (cur.status !== 200 || !Number.isInteger(cur.json?.earlierCount)) throw new Blocked(`display settings unreadable as orgeditor (${cur.status})`);
  const original = cur.json.earlierCount;
  let version = cur.json.version;
  const put = async n => {
    const id = newUuid();
    const w = await bffPost(page, URL_, { commandId: id, expectedVersion: version, earlierCount: n, reasonCode: "CORRECTION" }, id);
    if (w.status !== 200 || w.json?.earlierCount !== n) throw new Error(`display setting ${n} answered ${w.status}`);
    version = w.json.version;
    const back = await bffGet(page, URL_);
    if (back.json?.earlierCount !== n) throw new Error(`display setting read back ${back.json?.earlierCount}, expected ${n}`);
  };
  const shown = async () => {
    await page.goto(WEB + "/queue-display?point=" + pointId + "&lang=" + lang, { waitUntil: "domcontentloaded" });
    const line = page.locator("#qd-earlier").locator("xpath=..");
    await line.waitFor({ timeout: 15000 }).catch(() => { throw new Error('the waiting-room screen has no "Earlier" line (#qd-earlier)'); });
    const want = lang === "fr" ? "Déjà appelés" : "Earlier";
    if (!((await line.textContent()) || "").includes(want)) throw new Error(`"Earlier" line is not worded "${want}"`);
    return { numbers: await line.locator("ul li").count(), dash: (await line.locator("p").count()) > 0 && ((await line.locator("p").textContent()) || "").includes("—") };
  };
  try {
    await put(2);
    const a = await shown();
    if (a.numbers > 2) throw new Error(`earlierCount 2 but the screen lists ${a.numbers} earlier numbers`);
    await put(0);
    const b = await shown();
    if (b.numbers !== 0 || !b.dash) throw new Error(`earlierCount 0 but the screen lists ${b.numbers} numbers${b.dash ? "" : " and no dash"}`);
  } finally {
    await put(original).catch(e => record(lang, "reception-settings", "restore-earlier-count", "BROKEN", String(e.message).slice(0, 300)));
    await signIn(page, "registrar").catch(() => {});
  }
}

// ---- Patients and documents ------------------------------------------------------------------------------------------------------
async function patientsList(page, lang) {
  const t = T[lang];
  await open(page, lang, "patients");
  const rows = page.locator("main table.list-rows tbody tr");
  try { await rows.first().waitFor({ timeout: 15000 }); }
  catch {
    // Tell an empty registry from a refused read: the page reads GET /api/registry/proxy/page?order=recent&limit=25 (useRecent).
    const r = await bffGet(page, "/api/registry/proxy/page?order=recent&limit=25");
    if (r.status !== 200) throw new Error(`recent patients read answered ${r.status} ${JSON.stringify(r.json).slice(0, 120)}: the Patients page opens empty`);
    throw new NotVerified("no recent patient rows on open (the registry page read is empty)");
  }
  const n0 = await rows.count();
  const more = page.locator("[data-patients-more]");
  if (await more.count()) {
    await more.click();
    await waitUntil(page, n => document.querySelectorAll("main table.list-rows tbody tr").length > n, n0, 15000)
      .catch(() => { throw new Error("Show more added no rows"); });
  } else missing.add(`[data-patients-more] (${t.showMore})`);
  // Health ID shows "—" unless OHN issued one; never an invented id.
  const ids = await page.locator("main table.list-rows tbody tr").evaluateAll(trs => trs.map(tr => tr.innerText));
  if (!ids.some(x => x.includes("—"))) throw new NotVerified("no row shows the Health ID placeholder —");
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  await rows.first().waitFor({ timeout: 15000 });
  if (!(await page.locator("main").textContent()).match(t.consentPending)) record(lang, "reception-patients", "consent-pending-pill", "NOT_VERIFIED", "no consent pending pill visible on open (data may have none)");
}
async function documents(page, lang, s) {
  if (!s.legalName) throw new Blocked("no synthetic patient from setup-future-appointment to print documents for");
  await open(page, lang, "documents");
  // The document buttons sit on each found patient's row: search the run's own patient first (the list is empty until a search).
  const list = page.locator('[data-reception-list="documents"]');
  await list.waitFor({ timeout: 15000 });
  // Search by the printed record reference (first 8 hex of the patient id): the name search refuses words with digits
  // (lib/registry/patient-search.ts classifyQuery), and the run's SYNTHETIC-E2E name carries some.
  if (!s.patient) throw new Blocked("no synthetic patient id from setup-future-appointment to search for");
  await list.locator("[data-reception-search], .cx-search input").first().fill(String(s.patient).slice(0, 8));
  // The documents list has no row panel, so its rows carry no data-row: the row is the one showing the run's unique name.
  const row = list.locator("tbody tr").filter({ hasText: s.legalName }).first();
  await row.waitFor({ timeout: 15000 }).catch(() => { throw new Error(`the documents search did not find ${s.legalName}`); });
  const docs = row.locator("[data-reception-doc]");
  if (!(await docs.count())) { missing.add("[data-reception-doc] on documents rows"); throw new NotVerified("no document print buttons on the patient's row"); }
  for (const kind of ["patient-card", "registration-form"]) {
    const b = row.locator(`[data-reception-doc="${kind}"]`);
    if (!(await b.count())) { record(lang, "reception-documents", kind, "NOT_VERIFIED", `no ${kind} button on the row (a card needs a record status the card allows)`); continue; }
    await b.click();
    await printFromPreview(page, kind);
    await page.locator("[data-reception-print-preview]").first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  }
  const slip = row.locator("[data-reception-slip]");
  await slip.first().waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  if (await slip.count()) { await slip.first().click(); await printFromPreview(page, "appointment slip"); }
  else throw new NotVerified("no appointment slip button on the patient's row (no future appointment read)");
}

async function wrongRole(page, lang, s) {
  await signIn(page, "labtech");
  for (const p of ["queue", "points", "patients"]) {
    await page.goto(WEB + desk(p), { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    for (const sel of ['[data-reception-queue="CALL"]', "[data-point-new]:not([disabled])", "[data-patients-more]"])
      if (await page.locator(sel).count()) throw new Error(`${sel} shown on ${p} to a role without reception rights`);
  }
  if (s.pointId) {
    const r = await bffPost(page, `/api/clinical/triage/consultation/points/${s.pointId}`, { expectedRevision: 1, active: false }, newUuid());
    if (![401, 403, 404].includes(r.status)) throw new Error(`point change by the wrong role answered ${r.status}`);
  }
}

async function journey(browser, page, lang, vp) {
  const screen = `reception-queue-${vp}`;
  const s = { label: `${lang}-${vp}-${uniq}`, browser };
  try { await signIn(page, "registrar"); }
  catch (e) { record(lang, screen, "setup", e instanceof Blocked ? "BLOCKED" : "BROKEN", String(e.message).slice(0, 300)); return; }
  await step(page, lang, screen, "setup-reception-places", () => ensurePlaces(page));
  await step(page, lang, screen, "setup-future-appointment", () => ensureAppointment(page, lang, s));
  await step(page, lang, screen, "setting-point-lists-both-ways", () => pointListsSetting(page, lang));
  await step(page, lang, screen, "setting-display-locale", () => displayLocaleSetting(page, lang));
  await signIn(page, "registrar").catch(() => {});
  await step(page, lang, screen, "points-new-wizard-db", () => newPoint(page, lang, s));
  await step(page, lang, screen, "points-reload", () => pointsReload(page, lang, s));
  await step(page, lang, screen, "points-edit", () => editPoint(page, lang, s));
  await step(page, lang, screen, "points-poster-door-card", () => posterAndCard(page, lang, s));
  await step(page, lang, screen, "self-check-in-no-duplicate", () => selfCheckIn(browser, lang, vp, s));
  await step(page, lang, screen, "identify-self-arrival", () => identifyArrival(page, lang, s));
  await step(page, lang, screen, "queue-by-service", () => queueByService(page, lang));
  await step(page, lang, screen, "queue-call-next", () => callNext(page, lang, s));
  await step(page, lang, screen, "queue-print-release", () => printQueue(page, lang));
  await step(page, lang, screen, "waiting-room-screen", () => waitingScreen(page, lang, s));
  await step(page, lang, screen, "setting-earlier-count-both-ways", () => earlierCountSetting(page, lang));
  await step(page, lang, screen, "patients-list", () => patientsList(page, lang));
  await step(page, lang, screen, "documents-print-release", () => documents(page, lang, s));
  await step(page, lang, screen, "no-horizontal-overflow", async () => {
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 1) throw new Error(`page overflows horizontally by ${o}px`);
  });
  await step(page, lang, screen, "wrong-role-refused", () => wrongRole(page, lang, s));
  // A doctor may stand at one open point only: this run's point is closed with its own button, or the next run cannot place the same doctor.
  if (s.pointId) await step(page, lang, screen, "points-close", () => closePoint(page, lang, s));
}
async function closePoint(page, lang, s) {
  const active = () => sql(CLIN, `SELECT active FROM consultation_points WHERE point_id='${s.pointId}'`);
  if (active() !== "t") return;
  await signIn(page, "registrar");
  await open(page, lang, "points");
  const row = await need(page, `[data-point="${s.pointId}"]`);
  const saved = awaitResponse(page, r => isPost(r, new RegExp(`/points/${s.pointId}$`)));
  await row.locator('[data-point-admin="toggle"]').click();
  const r = await saved; if (!r || ![200, 201].includes(r.status())) throw new Error(`closing the point answered ${r?.status()}`);
  if (active() !== "f") throw new Error("the point is still open in the database after Close");
}

drawnNav.run({
  module: "M03-reception-queue", out: "e2e-reception-queue-results", failOnBlocked: true,
  api: "/api/clinical/triage/consultation/points", deniedPersona: "dietitian",
  // The clinical-cell BFF answers a session without facility:view as 404 not_found (lib/clinical-cell.mjs admission), never 403.
  deniedStatuses: [401, 403, 404],
  roles: [{ role: "R08", persona: "registrar", items: ["Today's queue", "Waiting room screen", "Check-in points", "Patients", "Patient documents"], screens: true }],
  async extra({ browser, record: rec, OUT: out }) {
    report = rec; OUT = out;
    for (const lang of LANGS) {
      for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", timezoneId: HOSPITAL_TZ, viewport });
        const page = await ctx.newPage();
        page.on("pageerror", e => console.log(`[${lang} ${vp}] pageerror: ${String(e).slice(0, 200)}`));
        await journey(browser, page, lang, vp);
        await ctx.close();
      }
    }
    if (missing.size) console.log("Missing selectors:\n - " + [...missing].join("\n - "));
  },
}).catch(e => { console.error(e); process.exit(2); });
