#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M02 (worker w2). Since 13 Dec 2026 staff see the drawn job menus (role-nav.json drawn.<role>;
// no breadcrumbs, undrawn pages hidden): navigation is walked on the drawn items that hold M02 pages (scheduler R09: "Doctor and room
// availability", "Waiting list and moves"; reception R08: "Appointments", which replaces the old M02 pages; doctor R01: "Appointments",
// "Follow-ups") through tests/helpers/drawn-module-nav.cjs. The record journey runs on the drawn Reception Appointments page
// (Calendar / Waiting list / Clinic slots; BookForm, WaitForm, SlotForm in ReceptionWorkflows.tsx) at 1280x800 and 375x812. Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml).
// Every case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. Nothing here is a clinical, security or production acceptance.
// Usage: node tests/e2e_nav_m02_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { proveIdentity } = require("./helpers/prove-identity.cjs");
const {revealAccount} = require("../deploy/synthetic/e2e/reveal-account.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const settingsKit = require("./helpers/reception-settings.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const e2eEnv = require("./helpers/e2e-env.cjs");
const WEB = e2eEnv.WEB_ORIGIN; // E2E_WEB_ORIGIN, default the CI host
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m02-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
// The drawn Reception desk (apps/web/components/dashboards/office/ReceptionPages.tsx, AppointmentsPage) at its plain address.
const DESK = "/workforce?desk=appointments";
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };

function sql(db, query) {
  // Evidence reads (and the one synthetic proof seed) through the stack's own postgres container as admin; the app itself uses restricted roles.
  return e2eEnv.sql(db, query); // E2E_PG_EXEC: CI compose postgres by default, "demo" for the Patroni leader
}
const newUuid = () => e2eEnv.newUuid();

// Visible words of the drawn Reception Appointments page (ReceptionPages.tsx P.en/P.fr and ReceptionWorkflows.tsx workflowText).
const T = {
  en: { printToday: "Print today's list", calendar: "Calendar", waitList: "Waiting list", slots: "Clinic slots", proof: "Identity checked with", proofDob: "Date of birth told by the patient",
    service: "Service", date: "Date", time: "Time", reason: "Reason", priority: "Priority (1 is first)", from: "Wanted from", until: "Wanted until",
    slotFrom: "From", slotTo: "To", visitLen: "Length of each visit", apConfirm: "Confirm", confirmed: "Confirmed", taken: "No open clinic slot of this service starts at that time" },
  fr: { printToday: "Imprimer la liste du jour", calendar: "Calendrier", waitList: "Liste d’attente", slots: "Créneaux de consultation", proof: "Identité contrôlée avec", proofDob: "Date de naissance dite par le patient",
    service: "Service", date: "Date", time: "Heure", reason: "Motif", priority: "Priorité (1 passe en premier)", from: "Souhaité à partir du", until: "Souhaité jusqu’au",
    slotFrom: "De", slotTo: "À", visitLen: "Durée de chaque visite", apConfirm: "Confirmer", confirmed: "Confirmé", taken: "Aucun créneau ouvert de ce service ne commence à cette heure" },
};
// Labels whose exact words are not pinned here are reached by position inside the drawn form (data-reception-form) instead.
const DOB = "1980-01-01";
// The publish form asks the length of each visit (required): "0" is one visit over the whole time, so 10:00 to 10:30 stays one slot.
const ONE_VISIT = "0";

const { Blocked, NotVerified } = drawnNav;
let report = () => {};
function record(lang, screen, id, status, detail) { report(screen, lang, id, status, detail); }
async function step(page, lang, screen, id, fn) {
  try { await fn(); record(lang, screen, id, "PASS", ""); }
  catch (e) {
    const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
    record(lang, screen, id, status, String(e.message).slice(0, 300));
  }
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen}-${id}.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };
const isPost = (r, re) => r.request().method() === "POST" && re.test(new URL(r.url()).pathname);

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname.startsWith("/workforce"), {timeout:30000}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.querySelector("main")?.lang === l, lang, 10000);
}
async function openDesk(page, lang, extra = "") {
  await page.goto(WEB + DESK + extra, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await page.locator("main [role=tablist] [role=tab]").first().waitFor({ timeout: 15000 });
}
async function tab(page, name) {
  const t = page.locator("main [role=tablist] [role=tab]", { hasText: name }).first();
  await t.click();
  if ((await t.getAttribute("aria-selected")) !== "true") throw new Error(`tab ${name} did not open`);
}
// One BFF call from the signed-in page, with the session's CSRF header and an idempotency key (as the desk's own client sends).
async function bffPost(page, url, body, key) {
  return page.evaluate(async ([u, b, k]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const r = await fetch(u, { method: "POST", cache: "no-store", body: JSON.stringify(b),
      headers: { accept: "application/json", "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": k } });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [url, body, key]);
}
// Hospital date (Africa/Douala, the default facility time zone) n days from now, as yyyy-mm-dd.
const facilityDate = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + n * 86400e3));
const uniq = Date.now().toString(36);

async function registerPatient(page, label) {
  // Registered through the same registry BFF the reception desk calls, by the triage nurse: whoever registered a provisional patient may not also
  // prove that patient's identity (PatientIdentityProofService, second_person_required), and the receptionist proves it in the booking form.
  await signIn(page, "triagenurse");
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  const legalName = `SYNTHETIC-E2E appt ${label} ${uniq}`;
  const commandId = newUuid();
  const resp = await bffPost(page, "/api/registry/proxy/register", { commandId, legalName, dateOfBirth: DOB, estimatedAgeYears: null, birthInformation: "KNOWN",
    language: label.startsWith("fr") ? "fr" : "en", administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE" }, commandId);
  if (resp.status !== 201 || !resp.json?.patientId) throw new Blocked(`M01 registration unavailable (${resp.status})`);
  // The hospital patient number (SPH-0000123; the prefix is a setting), as every list and form shows it.
  const read = await page.evaluate(async u => { const r = await fetch(u, { cache: "no-store" }); return { status: r.status, json: await r.json().catch(() => null) }; }, "/api/registry/proxy/read/" + resp.json.patientId);
  const number = read.json?.patientNumber;
  if (!/^[A-Z0-9]{1,6}-\d{5,18}$/.test(number || "")) throw new Error(`the registered patient has no hospital number (${read.status} ${number})`);
  return { patient: resp.json.patientId, legalName, number };
}
// A scheduling resource (the desk's "Service") made by the scheduler through the scheduling BFF; the desk has no resource form.
async function makeResource(page, code) {
  await signIn(page, "scheduler");
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  const r = await bffPost(page, "/api/scheduling/proxy/resources", { resourceCode: code, resourceType: "CLINIC" }, newUuid());
  if (![200, 201].includes(r.status) || !r.json?.id) throw new Blocked(`resource create ${r.status}`);
  return r.json.id;
}

// Clinic slots tab: publish two slots tomorrow through the drawn SlotForm, then block the second one from its row.
async function publishSlots(page, lang, s) {
  const t = T[lang];
  await openDesk(page, lang);
  await tab(page, t.slots);
  for (const [from, to] of [["10:00", "10:30"], ["11:00", "11:30"]]) {
    await page.locator('[data-reception-form-open="slotadd"]').click();
    const form = page.locator('[data-reception-form="slotadd"]');
    await form.getByLabel(t.service, { exact: true }).selectOption(s.resourceId);
    await form.getByLabel(t.date, { exact: true }).fill(s.day);
    await form.locator('input[type="time"]').nth(0).fill(from);
    await form.locator('input[type="time"]').nth(1).fill(to);
    await form.getByLabel(t.visitLen, { exact: true }).selectOption(ONE_VISIT);
    const pub = awaitResponse(page, r => isPost(r, /\/api\/scheduling\/proxy\/slots$/));
    await form.locator("[data-reception-run]").click();
    const pr = await pub; if (![200, 201].includes(pr?.status())) throw new Error(`slot publish ${pr?.status()}`);
  }
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.slots WHERE resource_id='${s.resourceId}' AND status='OPEN'`) !== "2") throw new Error("published slots not OPEN in database");
  const list = page.locator('[data-reception-list="slots"]');
  await list.locator(".cx-search input").fill(s.code);
  const row = list.locator("tbody tr", { hasText: "11:00" }).first();
  const blocked = awaitResponse(page, r => isPost(r, /\/slots\/[^/]+\/block$/));
  await row.locator("button").last().click();
  const br = await blocked; if (![200, 201].includes(br?.status())) throw new Error(`slot block ${br?.status()}`);
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.slots WHERE resource_id='${s.resourceId}' AND status='BLOCKED'`) !== "1") throw new Error("blocked slot not read back in database");
}

// Hospital setting m02.reception.mayPublishSlots (default ON, V566; owner decision 20 Dec 2026). Changed by the persona holding
// m02:facility_settings (synthetic "scheduler", deploy/synthetic/init/secrets.sh) in its own browser context; restore() puts the value
// read before back and never throws. GET answers {configured, mode, version, viewerMayPublish}; POST {mode, reasonCode, expectedVersion}.
const PUBLISH_SETTING_URL = "/api/scheduling/proxy/reception-publish-settings";
const PUBLISH_ADMIN = process.env.E2E_SCHEDULING_ADMIN_PERSONA || "scheduler";
async function withReceptionPublish(page, mode) {
  const ctx = await page.context().browser().newContext({ ignoreHTTPSErrors: true });
  const admin = await ctx.newPage();
  const read = async () => admin.evaluate(async u => { const r = await fetch(u, { cache: "no-store", headers: { accept: "application/json" } }); return { status: r.status, json: await r.json().catch(() => null) }; }, PUBLISH_SETTING_URL);
  const write = async m => { const cur = await read(); if (cur.status !== 200) return cur;
    return bffPost(admin, PUBLISH_SETTING_URL, { mode: m, reasonCode: "HOSPITAL_POLICY", expectedVersion: Number(cur.json?.version ?? 0) }, newUuid()); };
  try {
    await signIn(admin, PUBLISH_ADMIN);
    const before = await read();
    if (before.status !== 200) throw new Blocked(`${PUBLISH_ADMIN} cannot read m02.reception.mayPublishSlots (${before.status})`);
    const original = before.json?.mode || "ON";
    const w = await write(mode);
    if (![200, 201].includes(w.status)) throw new Blocked(`${PUBLISH_ADMIN} could not set m02.reception.mayPublishSlots=${mode} (${w.status})`);
    return { async restore() {
      try { const b = await write(original); return [200, 201].includes(b.status) ? null : `WARNING: m02.reception.mayPublishSlots not restored to ${original} (${b.status})`; }
      catch (e) { return `WARNING: m02.reception.mayPublishSlots not restored: ${e.message}`; }
      finally { await ctx.close().catch(() => {}); } } };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}
// Both ways: ON -> the registrar sees Publish slot and publishes (row stamped published_by_reception); OFF -> button hidden and the
// server refuses a direct publish (403). Setting restored in finally.
async function receptionMayPublishBothWays(page, lang, s) {
  const t = T[lang];
  let h = await withReceptionPublish(page, "ON");
  try {
    await signIn(page, "registrar");
    await openDesk(page, lang); await tab(page, t.slots);
    await page.locator('[data-reception-form-open="slotadd"]').click();
    const form = page.locator('[data-reception-form="slotadd"]');
    await form.getByLabel(t.service, { exact: true }).selectOption(s.resourceId);
    await form.getByLabel(t.date, { exact: true }).fill(s.day);
    await form.locator('input[type="time"]').nth(0).fill("15:00");
    await form.locator('input[type="time"]').nth(1).fill("15:30");
    await form.getByLabel(t.visitLen, { exact: true }).selectOption(ONE_VISIT);
    const pub = awaitResponse(page, r => isPost(r, /\/api\/scheduling\/proxy\/slots$/));
    await form.locator("[data-reception-run]").click();
    const pr = await pub; if (![200, 201].includes(pr?.status())) throw new Error(`reception publish with setting ON: ${pr?.status()}`);
    if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.slots WHERE resource_id='${s.resourceId}' AND published_by_reception AND reception_setting_version IS NOT NULL`) === "0")
      throw new Error("reception publish not stamped in database");
  } finally { const w = await h.restore(); if (w) console.log(w); }
  h = await withReceptionPublish(page, "OFF");
  try {
    await signIn(page, "registrar");
    await openDesk(page, lang); await tab(page, t.slots);
    await page.waitForTimeout(1500);
    if (await page.locator('[data-reception-form-open="slotadd"]').count()) throw new Error("Publish slot shown while the setting is OFF");
    const at = new Date(Date.now() + 3 * 86400e3).toISOString();
    const r = await bffPost(page, "/api/scheduling/proxy/slots", { resourceId: s.resourceId, startsAt: at, endsAt: new Date(Date.parse(at) + 1800e3).toISOString() }, newUuid());
    if (r.status !== 403) throw new Error(`registrar publish with setting OFF answered ${r.status}, expected 403`);
  } finally { const w = await h.restore(); if (w) console.log(w); }
}

// The drawn Patient field: one search-and-pick combobox (PatientCombobox). #<id>-name is the box, #<id> the hidden field with the chosen id,
// and each entry is [role=option][data-patient-id]. Chosen by keyboard alone; an entry stays aria-disabled until its name has been read.
async function pickPatient(form, id, s) {
  const box = form.locator(`#${id}-name`);
  await box.fill(s.number); // the hospital patient number: the search does not take a name with digits, as this synthetic one has
  await box.press("Enter");
  const option = form.locator(`[role=option][data-patient-id="${s.patient}"]:not([aria-disabled])`);
  await option.waitFor({ timeout: 15000 }).catch(async e => {
    // Still a failure; it now says what the person saw: the words in the box, the list, and the field's own message (searching, failed, none found).
    const seen = await form.evaluate((f, k) => { const b = f.querySelector(`#${k}-name`), l = f.querySelector(`#${k}-list`);
      return { box: b?.value, focused: document.activeElement === b, listOpen: b?.getAttribute("aria-expanded"), entries: l?.children.length, says: f.querySelector(`#${k}-status`)?.textContent }; }, id).catch(() => null);
    throw new Error(`the patient is no choice in the form; seen: ${JSON.stringify(seen)}; ${e.message}`);
  });
  const total = await form.locator(`#${id}-list [role=option]`).count();
  for (let i = 0; i < total && (await box.getAttribute("aria-activedescendant")) !== `${id}-opt-${s.patient}`; i++) await box.press("ArrowDown");
  await box.press("Enter");
  if ((await form.locator(`#${id}`).inputValue()) !== s.patient) throw new Error("the patient was not chosen with the keyboard");
  const said = await box.inputValue();
  if (!said.includes(s.legalName) || !said.includes(s.number)) throw new Error("the chosen patient does not read name and record number");
}
// Calendar tab: book through the drawn BookForm (patient preselected by the patient row's Book appointment link, ?book=<id>), reload, retry.
async function book(page, lang, s) {
  const t = T[lang];
  await openDesk(page, lang, "&book=" + encodeURIComponent(s.patient));
  const form = page.locator('[data-reception-form="book"]');
  await form.waitFor({ timeout: 15000 });
  if ((await form.locator("#rx-book-patient").inputValue()) !== s.patient) throw new Error("the patient was not carried into the booking form");
  await proveIdentity(form, t, DOB);
  await form.getByLabel(t.service, { exact: true }).selectOption(s.resourceId);
  await form.getByLabel(t.date, { exact: true }).fill(s.day);
  await form.getByLabel(t.time, { exact: true }).selectOption("10:00");
  await form.getByLabel(t.reason, { exact: true }).fill("SYNTHETIC-E2E follow-up");
  const booked = awaitResponse(page, r => isPost(r, /\/api\/scheduling\/proxy\/appointments$/));
  await form.locator("[data-reception-run]").click();
  const br = await booked; if (![200, 201].includes(br?.status())) throw new Error(`booking ${br?.status()}`);
  s.appointmentId = (await br.json()).id;
  s.bookRequest = { body: br.request().postDataJSON(), key: (await br.request().allHeaders())["idempotency-key"] };
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE id='${s.appointmentId}' AND patient_ref='${s.patient}'`) !== "1") throw new Error("booked appointment not read back from database");
  await form.waitFor({ state: "detached", timeout: 15000 });
}
async function reloadSeesIt(page, lang, s) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await tab(page, T[lang].calendar);
  const list = page.locator('[data-reception-list="calendar"]');
  await list.locator(".cx-search input").fill(s.appointmentId);
  await list.locator(`tbody tr[data-row="${s.appointmentId}"]`).waitFor({ timeout: 15000 });
}
async function retryNoDuplicate(page, lang, s) {
  const t = T[lang];
  // A lost reply: the same command replayed with the same idempotency key answers the same appointment.
  if (!s.bookRequest?.key) throw new NotVerified("the booking request carried no idempotency key to replay");
  const again = await bffPost(page, "/api/scheduling/proxy/appointments", s.bookRequest.body, s.bookRequest.key);
  if (![200, 201].includes(again.status) || again.json?.id !== s.appointmentId) throw new Error(`replayed booking answered ${again.status} ${again.json?.id ?? ""}`);
  // The same booking again from the screen: the slot is taken, so its time is no longer offered and nothing new is written.
  await page.locator('[data-reception-form-open="book"]').click();
  const form = page.locator('[data-reception-form="book"]');
  await pickPatient(form, "rx-book-patient", s);
  await proveIdentity(form, t, DOB);
  await form.getByLabel(t.service, { exact: true }).selectOption(s.resourceId);
  const times = awaitResponse(page, r => r.request().method() === "GET" && r.url().includes(`/resources/${s.resourceId}/availability`));
  await form.getByLabel(t.date, { exact: true }).fill(s.day);
  if ((await times)?.status() !== 200) throw new Error("the free times of the day were not read");
  await page.waitForTimeout(500);
  if (await form.getByLabel(t.time, { exact: true }).locator('option[value="10:00"]').count()) throw new Error("a taken time is still offered");
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE patient_ref='${s.patient}'`) !== "1") throw new Error("a second appointment was written for the same booking");
  await form.locator("button.button-secondary").last().click();
}
// The appointment panel: Confirm (when still requested), then Cancel appointment with a drawn reason; both read back in the database.
async function panelConfirmCancel(page, lang, s) {
  const t = T[lang];
  const list = page.locator('[data-reception-list="calendar"]');
  await list.locator(".cx-search input").fill(s.appointmentId);
  await list.locator(`tbody tr[data-row="${s.appointmentId}"]`).click();
  const panel = page.locator(".cx-panel");
  await panel.waitFor({ timeout: 15000 });
  const confirm = panel.getByRole("button", { name: t.apConfirm, exact: true });
  if (await confirm.count()) {
    const c = awaitResponse(page, r => isPost(r, new RegExp(`/appointments/${s.appointmentId}/confirm$`)));
    await confirm.click();
    const cr = await c; if (![200, 201].includes(cr?.status())) throw new Error(`confirm ${cr?.status()}`);
  }
  if (sql("scheduling_synthetic_test", `SELECT status FROM medicuria_schedule.appointments WHERE id='${s.appointmentId}'`) !== "CONFIRMED") throw new Error("appointment not CONFIRMED in database");
  await panel.locator(".cx-pill, [class*=pill]", { hasText: t.confirmed }).first().waitFor({ timeout: 15000 }).catch(() => {});
  await page.locator('[data-reception-form-open="cancelap"]').click();
  const form = page.locator('[data-reception-form="cancel"]');
  await form.locator("select").first().selectOption("PATIENT_REQUEST");
  const x = awaitResponse(page, r => isPost(r, new RegExp(`/appointments/${s.appointmentId}/cancel$`)));
  await form.locator("[data-reception-run]").click();
  const xr = await x; if (![200, 201].includes(xr?.status())) throw new Error(`cancel ${xr?.status()}`);
  if (sql("scheduling_synthetic_test", `SELECT status FROM medicuria_schedule.appointments WHERE id='${s.appointmentId}'`) !== "CANCELLED") throw new Error("appointment not CANCELLED in database");
}
// Waiting list tab: the drawn WaitForm (patient found by name, identity, service, priority, wanted dates); read back WAITING.
async function waitlistAdd(page, lang, s) {
  const t = T[lang];
  await openDesk(page, lang); // on its own: a window left open by the step before does not stand in the way
  await tab(page, t.waitList);
  await page.locator('[data-reception-form-open="waitadd"]').click();
  const form = page.locator('[data-reception-form="waitadd"]');
  await pickPatient(form, "rx-wait-patient", s);
  await proveIdentity(form, t, DOB);
  await form.getByLabel(t.service, { exact: true }).selectOption(s.resourceId);
  await form.getByLabel(t.priority, { exact: true }).selectOption("3");
  const dates = form.locator('input[type="date"]');
  await dates.nth((await dates.count()) - 2).fill(facilityDate(1));
  await dates.last().fill(facilityDate(14));
  const saved = awaitResponse(page, r => isPost(r, /\/api\/scheduling\/proxy\/waitlist$/));
  await form.locator("[data-reception-run]").click();
  const w = await saved; if (w?.status() !== 201) throw new Error("waitlist save was not confirmed: " + w?.status());
  const { id } = await w.json();
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.waitlist WHERE id='${id}' AND resource_id='${s.resourceId}' AND patient_ref='${s.patient}' AND status='WAITING'`) !== "1")
    throw new Error("waitlist entry was not read back in the scheduling database");
  const list = page.locator('[data-reception-list="waitlist"]');
  await list.locator(".cx-search input").fill(s.legalName);
  await list.locator(`tbody tr[data-row="${id}"]`).waitFor({ timeout: 15000 });
}
async function noOverflow(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) throw new Error(`horizontal page overflow ${over}px`);
}
// Wrong role: a lab technician has no scheduling rights; the desk shows no booking action and the BFF refuses the command.
async function wrongRole(page, lang, s) {
  await signIn(page, "labtech");
  await page.goto(WEB + DESK, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  if (await page.locator('[data-reception-form-open="book"]').count()) throw new Error("booking action shown to a role without scheduling rights");
  const r = await bffPost(page, "/api/scheduling/proxy/appointments", s.bookRequest?.body ?? { patientRef: s.patient, slotId: newUuid(), proofId: newUuid() }, newUuid());
  if (![401, 403].includes(r.status)) throw new Error(`BFF answered ${r.status} to a booking by a role without scheduling rights`);
  const read = await page.evaluate(async () => (await fetch("/api/scheduling/proxy/appointments/page?limit=1", { cache: "no-store" })).status);
  if (![401, 403].includes(read)) throw new Error(`BFF answered ${read} to an appointment read by a role without scheduling rights`);
}
// Wrong patient scope: the CI stack has one facility, so a true second-facility check is not possible here. A patient reference this
// facility does not hold must be refused and write nothing (the row-level isolation path); reported NOT_VERIFIED for cross-facility.
async function foreignPatient(page, lang, s) {
  await signIn(page, "registrar");
  await page.goto(WEB + DESK, { waitUntil: "domcontentloaded" });
  const stranger = newUuid();
  const r = await bffPost(page, "/api/scheduling/proxy/appointments", { patientRef: stranger, proofId: newUuid(), slotId: newUuid() }, newUuid());
  if (r.status < 400 || r.status >= 500) throw new Error(`booking for a patient outside this facility answered ${r.status}`);
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE patient_ref='${stranger}'`) !== "0") throw new Error("appointment written for a foreign patient");
  throw new NotVerified(`unknown patient refused (${r.status}); the CI stack has no second facility, so cross-facility refusal is not proven`);
}
async function expired(page, lang) {
  await signIn(page, "registrar");
  await openDesk(page, lang);
  await page.context().clearCookies();
  await page.reload({ waitUntil: "domcontentloaded" });
  await shellControls.waitSignedOut(page, 10000);
  const net = await page.evaluate(async () => (await fetch("/api/scheduling/proxy/appointments/page?limit=1", { cache: "no-store" })).status);
  if (net !== 401) throw new Error(`BFF answered ${net} after the session cookie was cleared`);
}

// Print today's list (Calendar tab head, SheetButton): the drawn preview renders, its Print button writes exactly one M31 print release
// (operations m31_print_releases +1); replaying that POST with the same Idempotency-Key adds no row.
const printReleases = () => Number(sql("operations_synthetic_test", "SELECT count(*) FROM medicuria_operations.m31_print_releases"));
async function printTodayList(page, lang) {
  const t = T[lang];
  await openDesk(page, lang);
  await tab(page, t.calendar);
  await page.locator("main [data-reception-print]", { hasText: t.printToday }).first().click();
  const preview = page.locator("[data-print-preview]");
  await preview.frameLocator("iframe").locator(".mp-page").first().waitFor({ timeout: 15000 }).catch(() => { throw new Error("the print preview did not render"); });
  // The preview prints its own frame: the print dialog of that frame is the one to silence.
  await preview.frameLocator("iframe").locator("body").evaluate(() => { window.print = () => {}; });
  const before = printReleases();
  const pr = awaitResponse(page, r => isPost(r, /print-releases/));
  await preview.locator("[data-print-now]").click();
  const r = await pr;
  if (!r || ![200, 201].includes(r.status())) throw new Error(`print release answered ${r?.status()}`);
  const after = printReleases();
  if (after !== before + 1) throw new Error(`print-release rows ${before} -> ${after}, expected +1`);
  const key = (await r.request().allHeaders())["idempotency-key"];
  if (!key) throw new NotVerified("the print release carried no idempotency key to replay");
  const again = await bffPost(page, new URL(r.url()).pathname, r.request().postDataJSON(), key);
  if (![200, 201].includes(again.status)) throw new Error(`replayed print release answered ${again.status}`);
  if (printReleases() !== after) throw new Error("replaying the print release added a row");
  await page.keyboard.press("Escape");
  await preview.waitFor({ state: "detached", timeout: 10000 }).catch(() => { throw new Error("Escape did not close the print preview"); });
}

async function journey(page, lang, vp) {
  const label = `${lang}-${vp}`, screen = `reception-appointments-${vp}`;
  const s = { day: facilityDate(1), code: `SYN_APPT_${lang}_${vp}_${uniq}`.toUpperCase() };
  try { Object.assign(s, await registerPatient(page, label)); s.resourceId = await makeResource(page, s.code); }
  catch (e) { record(lang, screen, "setup", e instanceof Blocked ? "BLOCKED" : "BROKEN", String(e.message).slice(0, 300)); return; }
  await signIn(page, "registrar");
  // The registrar publishes only under m02.reception.mayPublishSlots=ON (the default): set ON for this step in case the hospital turned it off, restored after.
  await step(page, lang, screen, "clinic-slots-publish-block", async () => { const h = await withReceptionPublish(page, "ON");
    try { await signIn(page, "registrar"); await publishSlots(page, lang, s); } finally { const w = await h.restore(); if (w) console.log(w); } });
  await step(page, lang, screen, "setting-reception-may-publish-both-ways", () => receptionMayPublishBothWays(page, lang, s));
  await signIn(page, "registrar");
  await step(page, lang, screen, "book-save-readback", () => book(page, lang, s));
  if (!s.appointmentId) return;
  await step(page, lang, screen, "reload-sees-booking", () => reloadSeesIt(page, lang, s));
  await step(page, lang, screen, "retry-no-duplicate", () => retryNoDuplicate(page, lang, s));
  await step(page, lang, screen, "panel-confirm-cancel", () => panelConfirmCancel(page, lang, s));
  await step(page, lang, screen, "appointments-print-today-list", () => printTodayList(page, lang));
  await step(page, lang, screen, "waitlist-add", () => waitlistAdd(page, lang, s));
  for (const v of ["ON", "OFF"]) await step(page, lang, screen, "setting-unsaved-warning-" + v.toLowerCase(), () => unsavedGuard(page, lang, v));
  await step(page, lang, screen, "offline-connection-chip", () => offlineChip(page, lang));
  await step(page, lang, screen, "no-horizontal-overflow", () => noOverflow(page));
  await step(page, lang, screen, "wrong-role-refused", () => wrongRole(page, lang, s));
  await step(page, lang, screen, "foreign-patient-refused", () => foreignPatient(page, lang, s));
  await step(page, lang, screen, "session-expired", () => expired(page, lang));
}

// Unsaved entries on the drawn booking form (m01.reception.unsavedChangesWarning, reception-kit.tsx useUnsavedWarning): ON -> leaving by a
// menu link with typed entries asks (the shared dialog, html[data-reception-unsaved-dialog] while asking) and "stay" keeps the page; OFF (the
// default) -> leaves freely. The setting is changed as identityadmin and restored in finally (tests/helpers/reception-settings.cjs).
async function unsavedGuard(page, lang, value) {
  const t = T[lang];
  const h = await settingsKit.withReceptionSettings({ browser: page.context().browser(), signIn, changes: { unsavedChangesWarning: value }, Blocked });
  try {
    await openDesk(page, lang);
    await tab(page, t.calendar);
    await page.waitForTimeout(1000); // settings read
    await page.locator('[data-reception-form-open="book"]').click();
    await page.locator('[data-reception-form="book"]').getByLabel(t.reason, { exact: true }).fill("SYNTHETIC-E2E unsaved entry");
    const away = page.locator('#app-sidebar nav a[href^="/workforce"]:not([href*="desk=appointments"])').first(); // the closed profile menu has links too
    if (!(await away.count())) throw new NotVerified("no sidebar link to leave by");
    if (!(await away.isVisible())) await shellControls.openPhoneMenu(page); // a phone keeps the menu closed
    // The question is the shared dialog of the app (reception-kit.tsx, confirmAccessible), not the browser's own box.
    const asked = await settingsKit.leaveAndStay(page, lang, () => away.click());
    const stayed = new URL(page.url()).searchParams.get("desk") === "appointments";
    if (value === "ON") {
      if (!asked) throw new Error("unsavedChangesWarning=ON: leaving the booking form with typed entries did not ask");
      if (!asked.marked) throw new Error("unsavedChangesWarning=ON: [data-reception-unsaved-dialog] not set while asking");
      if (!stayed) throw new Error("unsavedChangesWarning=ON: answering stay still left the page");
    } else {
      if (asked) throw new Error(`unsavedChangesWarning=OFF: leaving asked "${asked.message}"`);
      if (stayed) throw new Error("unsavedChangesWarning=OFF: the link did not leave the appointments page");
    }
  } finally { const w = await h.restore(); if (w) console.log(w); }
}
// Offline: the shared shell's connection chip ([data-online], AppShell.tsx, from navigator.onLine) says Offline / Hors ligne after the
// connection drops and Online / En ligne once it is back. The Book button is not required to be disabled.
async function offlineChip(page, lang) {
  const word = { en: ["Online", "Offline"], fr: ["En ligne", "Hors ligne"] }[lang];
  await openDesk(page, lang);
  const chip = page.locator("[data-online]").first();
  const says = (text, w) => text.toLowerCase().includes(w.toLowerCase()); // the French drawing writes "Serveur : en ligne (local)"
  await chip.waitFor({ state: "attached", timeout: 15000 });
  const state = async () => ({ on: await chip.getAttribute("data-online"), text: (await chip.textContent()) || "" });
  await page.context().setOffline(true);
  try {
    await waitUntil(page, () => document.querySelector("[data-online]")?.getAttribute("data-online") === "false", null, 10000);
    const off = await state();
    if (!says(off.text, word[1])) throw new Error(`connection chip did not say ${word[1]} while offline: ${off.text.trim()}`);
  } finally { await page.context().setOffline(false); }
  await waitUntil(page, () => document.querySelector("[data-online]")?.getAttribute("data-online") === "true", null, 10000);
  const on = await state();
  if (!says(on.text, word[0])) throw new Error(`connection chip did not say ${word[0]} after reconnecting: ${on.text.trim()}`);
}

drawnNav.run({
  module: "M02", out: "e2e-nav-m02-results", failOnBlocked: true,
  api: "/api/scheduling/proxy/appointments/page?limit=1", deniedPersona: "dietitian",
  roles: [
    { role: "R09", persona: "scheduler", items: ["Doctor and room availability", "Waiting list and moves"], screens: true },
    { role: "R08", persona: "registrar", items: ["Appointments"], screens: true },
    { role: "R01", persona: "clinician", items: ["Appointments", "Follow-ups"] },
  ],
  async extra({ browser, record: rec, OUT: out }) {
    report = rec; OUT = out;
    for (const lang of LANGS) {
      for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport });
        const page = await ctx.newPage();
        page.on("pageerror", e => console.log(`[${lang} ${vp}] pageerror: ${String(e).slice(0, 200)}`));
        await journey(page, lang, vp);
        await ctx.close();
      }
    }
  },
}).catch(e => { console.error(e); process.exit(2); });
