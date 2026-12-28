#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
// SYNTHETIC-DATA ONLY end-to-end runner: drives a real browser (system Chrome) through deploy/synthetic (compose.yaml + compose.e2e.yaml) and checks that each
// write reached the real database. No acceptance, clinical or security claim is made. A step that cannot run reports BLOCKED with the exact reason, never a pass.
// Usage: node tests/e2e_synthetic_browser.cjs [--lang en|fr|both] [--steps M01,M02,...]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT (artifact directory)
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { proveIdentity } = require("./helpers/prove-identity.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-synthetic-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const STEPS = (arg("steps", "M01,M02,M03,M04,M05,M06,M21")).split(",");
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];

function sql(db, query) {
  // Evidence reads only, through the stack's own postgres container as the admin role; the app uses restricted roles.
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}

const T = {
  en: { addResource: "Register resource", resourceCode: "Resource code", resourceType: "Resource type", publish: "Publish availability",
    proof: "Identity checked with", proofDob: "Date of birth told by the patient", service: "Service", date: "Date", time: "Time", reason: "Reason",
    wardsTitle: "Wards and occupancy", intakeSubmit: "Register emergency arrival", assign: "Place the patient in this bed", recordConsent: "Record consent evidence", yes: "Confirm",
    startDraft: "Start a new note", oneObservation: "One observation", preset: "Common measurement", value: "Value", recordObservation: "Record observation", record: "Record",
    provisionBtn: "Open the visit", arrival: "Arrival", checkin: "Record arrival", activate: "Start the visit", admit: "Admit", approveAdm: "Approve admission", proposeBed: "Propose bed",
    createBed: "Create bed", grantWard: "Grant ward access" },
  fr: { addResource: "Ajouter une ressource", resourceCode: "Code de ressource", resourceType: "Type de ressource", publish: "Publier la disponibilité",
    proof: "Identité contrôlée avec", proofDob: "Date de naissance dite par le patient", service: "Service", date: "Date", time: "Heure", reason: "Motif",
    wardsTitle: "Services et occupation", intakeSubmit: "Enregistrer l’arrivée en urgence", assign: "Placer le patient dans ce lit", recordConsent: "Enregistrer la preuve de consentement", yes: "Confirmer",
    startDraft: "Commencer une nouvelle note", oneObservation: "Une observation", preset: "Mesure courante", value: "Valeur", recordObservation: "Enregistrer l’observation", record: "Enregistrer",
    provisionBtn: "Ouvrir la consultation", arrival: "Arrivée", checkin: "Enregistrer l’arrivée", activate: "Commencer la consultation", admit: "Admettre", approveAdm: "Approuver l’admission", proposeBed: "Proposer le lit",
    createBed: "Créer le lit", grantWard: "Accorder l'accès" },
};

class Blocked extends Error {}
function awaitResponse(page, match) { const p = page.waitForResponse(match); p.catch(() => {}); return p; }
const results = [];
function record(lang, id, status, detail) { results.push({ lang, id, status, detail }); console.log(`[${lang}] ${id}: ${status}${detail ? " - " + detail : ""}`); }
// A step that never answers (for example a reply that belongs to a page already left) must fail by itself, not hold the whole run.
const STEP_LIMIT_MS = 4 * 60 * 1000;
async function withinLimit(fn) {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no end after ${STEP_LIMIT_MS / 1000} s`)), STEP_LIMIT_MS); });
  try { return await Promise.race([fn(), limit]); } finally { clearTimeout(timer); }
}
async function step(lang, id, fn) {
  try { await withinLimit(fn); record(lang, id, "PASS", ""); }
  catch (e) { if (e instanceof Blocked) record(lang, id, "BLOCKED", e.message); else record(lang, id, "FAIL", String(e.message).slice(0, 300)); }
}

async function signIn(page, persona) {
  await personaSignIn(page, WEB, persona, Error);
}
async function setLang(page, lang) {
  // The top bar's language menu or the account menu switches the shell language (tests/helpers/shell-lang.cjs).
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.documentElement.lang === l, lang, 10000);
}
// Opens a clinical screen on one patient's visit. The address hands the visit over; a screen that still asks gets it from its own pickers.
async function openVisit(page, screen, lang, prefix, { patient, encounter }) {
  await open(page, screen, lang);
  await page.goto(WEB + `/workforce/clinical/${screen}?patient=${patient}&encounter=${encounter}`, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await page.waitForTimeout(1500);
  const who = page.locator(`#${prefix}-patient`), visit = page.locator(`#${prefix}-encounter`);
  if (await who.isVisible()) { await who.selectOption(patient); await page.waitForTimeout(1500); }
  if (await visit.isVisible()) await visit.selectOption(encounter);
}
async function open(page, screen, lang) {
  await page.goto(WEB + `/workforce/clinical/${screen}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await setLang(page, lang);
  await page.waitForTimeout(400);
}

const uniq = Date.now().toString(36);
const state = {};

const { fieldByLabel } = require("./helpers/field-by-label.cjs");
async function M01(page, lang) {
  // The receptionist's drawn Register patient page (4-reception.html): family and given names, sex and consent are asked for.
  const family = `SYNTHETIC-E2E ${uniq}`, reg = page.locator("[data-reception-register]"), field = key => fieldByLabel(reg, (lang === "fr"
    ? { fn: "Nom de famille *", gn: "Prénoms *", bk: "La date de naissance est *", dob: "Date de naissance (jour/mois/année)", sex: "Sexe *", lg: "Langue *" }
    : { fn: "Family name *", gn: "Given names *", bk: "Date of birth is *", dob: "Date of birth (day/month/year)", sex: "Sex *", lg: "Language *" })[key]);
  await signIn(page, "registrar");
  await open(page, "M01-S02", lang);
  await field("fn").fill(family);
  await field("gn").fill(`Journey ${lang}`);
  await field("bk").selectOption("KNOWN");
  await field("dob").fill("01/01/1980"); // synthetic
  await field("sex").selectOption("female");
  await field("lg").selectOption(lang);
  await reg.locator("[data-reception-id-type]").selectOption("NONE");
  await reg.locator("[data-reception-consent]").selectOption("notpossible");
  const post = awaitResponse(page, r => r.url().includes("/api/registry/proxy/register") && r.request().method() === "POST");
  // "Save only": this journey proves the record; the visit has its own journey.
  await reg.locator("[data-reception-save-patient]").click();
  const resp = await post;
  if (resp.status() !== 201) throw new Error(`register answered ${resp.status()}: ${(await resp.text()).slice(0, 200)}`);
  const id = (await resp.json()).patientId;
  const n = sql("clinical_synthetic_test", `SELECT count(*) FROM patient_master_index WHERE patient_id='${id}'`);
  if (n !== "1") throw new Error(`patient ${id} not found in patient_master_index (count=${n})`);
  state[lang] = { patient: id, patientName: sql("clinical_synthetic_test", `SELECT legal_name FROM patient_registration_demographics WHERE patient_id='${id}'`) };
}

async function M02(page, lang) {
  const t = T[lang], code = `SYN_${lang}_${uniq}`.toUpperCase();
  await signIn(page, "scheduler");
  await open(page, "M02-S05", lang);
  // The page opens on the drawn list; the form for a new service is behind "All steps of this page".
  await page.locator("a.button-secondary").filter({ hasText: lang === "fr" ? "Toutes les étapes de cette page" : "All steps of this page" }).click();
  // The forms of that page open in front, from the buttons of the page head (page actions stand in the head, never under the list).
  await page.locator('[data-head-action="m02-add-resource"]').click();
  const rc = page.getByLabel(t.resourceCode); await rc.fill(code);
  await page.getByLabel(t.resourceType).first().selectOption("CLINIC"); // the desk's Service list shows clinics and imaging
  const made = awaitResponse(page, r => /\/api\/scheduling\/proxy\/resources$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.locator("dialog[open]").getByRole("button", { name: t.addResource }).click();
  const res = await made;
  if (![200, 201].includes(res.status())) throw new Error(`resource create ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const resourceId = (await res.json()).id;
  if (!resourceId) throw new Error("resource create returned no id");
  // 09:00 at the hospital (Africa/Douala) in two days, on the drawn date boxes, which take the ISO form as well.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Douala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + 2 * 86400e3));
  await page.locator('[data-head-action="m02-publish"]').click();
  const slotForm = page.locator("dialog[open] form").filter({ has: page.getByRole("button", { name: t.publish, exact: true }) });
  await slotForm.locator("select").first().selectOption(resourceId);
  const when = slotForm.locator('[data-date-input="datetime-local"] input[type="text"]');
  await when.nth(0).fill(`${day}T09:00`);
  await when.nth(1).fill(`${day}T09:30`);
  const pub = awaitResponse(page, r => /proxy\/slots$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await slotForm.getByRole("button", { name: t.publish, exact: true }).click();
  const pr = await pub;
  if (![200, 201].includes(pr.status())) throw new Error(`slot publish ${pr.status()}: ${(await pr.text()).slice(0, 200)}`);
  // The scheduler reads the patient list: the appointment screens name the patient.
  const directoryStatus = await page.evaluate(async () => (await fetch("/api/registry/proxy/page?limit=1", {cache: "no-store"})).status);
  if (directoryStatus !== 200) throw new Error("scheduler registry access: page " + directoryStatus);
  // The desk books. Whoever registered a patient may not also prove that patient's identity, so the triage nurse registers this one
  // (the patient of M01 was registered by the receptionist).
  const dob = "1980-01-01"; // synthetic
  await signIn(page, "triagenurse");
  const reg = await csrfPost(page, "/api/registry/proxy/register", { commandId: crypto.randomUUID(), legalName: `SYNTHETIC-E2E booking ${lang} ${uniq}`, dateOfBirth: dob, estimatedAgeYears: null,
    birthInformation: "KNOWN", language: lang, administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE" }, { idempotent: true });
  if (reg.status !== 201) throw new Error(`register answered ${reg.status}: ${reg.text.slice(0, 200)}`);
  const patient = JSON.parse(reg.text).patientId;
  await signIn(page, "registrar");
  await page.goto(WEB + "/workforce?desk=appointments&book=" + encodeURIComponent(patient), { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const form = page.locator('[data-reception-form="book"]');
  await form.waitFor({ timeout: 15000 });
  await proveIdentity(form, t, dob);
  await form.getByLabel(t.service, { exact: true }).selectOption(resourceId);
  await form.getByLabel(t.date, { exact: true }).fill(day);
  await form.getByLabel(t.time, { exact: true }).selectOption("09:00");
  await form.getByLabel(t.reason, { exact: true }).fill("SYNTHETIC-E2E booking");
  const booked = awaitResponse(page, r => /proxy\/appointments$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await form.locator("[data-reception-run]").click();
  const br = await booked;
  if (![200, 201].includes(br.status())) throw new Error(`booking ${br.status()}: ${(await br.text()).slice(0, 200)}`);
  const n = sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE patient_ref='${patient}'`);
  if (n !== "1") throw new Error(`appointment for ${patient} not in database (count=${n})`);
}

async function M04(page, lang) {
  const t = T[lang];
  await signIn(page, "wardclerk");
  // The drawn board has no Refresh button: it reads the occupancy when it opens and again by itself.
  const g = awaitResponse(page, r => /\/api\/beds\/proxy\/occupancy/.test(r.url())).catch(() => null);
  await open(page, "M04-S04", lang);
  await page.getByRole("heading", { name: t.wardsTitle }).first().waitFor({ timeout: 8000 });
  const r = await g;
  if (!r || r.status() !== 200) throw new Error(`occupancy read answered ${r ? r.status() : "no response"}${r ? ": " + (await r.text()).slice(0, 160) : ""}`);
  await page.getByText("SYN-W1").first().waitFor({ timeout: 8000 });
  record(lang, "M04-board", "PASS", "seeded ward read from the real database through the BFF");
  await page.close().catch(() => {});
  const admission = await page.context().newPage();
  await step(lang, "M04-admission", () => M04admission(admission, lang));
  await admission.close();
  const denied = await page.context().newPage();
  await step(lang, "M04-denied", () => M04denied(denied, lang));
  await denied.close();
  const placement = state[lang]?.placement;
  if (!placement) throw new Blocked("no approved, bed-proposed encounter from M04-admission in this run");
  const screen = await page.context().newPage();
  try { await M04placement(screen, lang, placement); } finally { await screen.close().catch(() => {}); }
}
// Bed placement through the real screens: consent evidence on M04-S05, then the assignment on M04-S04.
async function M04placement(page, lang, { patient, encounter, bedCode }) {
  const t = T[lang];
  await signIn(page, "wardclerk");
  await open(page, "M04-S05", lang);
  await page.locator("[data-open-outcome]").click();
  await page.locator("#dp-pat").selectOption(patient);
  await page.locator("#dp-enc").selectOption(encounter);
  await page.locator("#dp-ev").fill("SYNTHETIC CONSENT FORM 1");
  const c = awaitResponse(page, r => /\/api\/beds\/proxy\/consent\//.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.recordConsent }).click();
  const cr = await c;
  if (cr.status() !== 201) throw new Error(`consent record answered ${cr.status()}: ${(await cr.text()).slice(0, 200)}`);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM admission_consents WHERE encounter_id='${encounter}'`) !== "1") throw new Error("admission consent not in database");
  await open(page, "M04-S04", lang);
  // A ward tile is a button with the role of a list item, so it is found by its element.
  await page.locator("button", { hasText: "SYN-W1" }).first().click();
  await page.locator("button", { hasText: bedCode }).first().click();
  await page.locator("[data-bed-assign]").click();
  await page.locator("#bb-pat").selectOption(patient);
  await page.locator("#bb-enc").selectOption(encounter);
  const a = awaitResponse(page, r => /\/api\/beds\/proxy\/assign\//.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.assign, exact: true }).click();
  // The page asks "are you sure" only for a bed with a note (isolation, sex of the room); this bed has none.
  const ar = await a;
  if (ar.status() !== 201) throw new Error(`bed assignment answered ${ar.status()}: ${(await ar.text()).slice(0, 200)}`);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM bed_assignments WHERE encounter_id='${encounter}' AND released_at IS NULL`) !== "1") throw new Error("bed assignment not in database");
}

async function csrfPost(page, url, body, { idempotent = false } = {}) {
  return page.evaluate(async ([u, b, idem]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=")[1] || "";
    const headers = b ? { "Content-Type": "application/json", "x-synq-ops-csrf": csrf } : { "x-synq-ops-csrf": csrf };
    if (idem) headers["Idempotency-Key"] = crypto.randomUUID();
    const r = await fetch(u, { method: "POST", headers, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, text: await r.text() };
  }, [url, body, idempotent]);
}
function caseRow(patient, encounter) { return sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id='${patient}' AND encounter_id='${encounter}'`); }
function e2eId(name) {
  const out = execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "cat", "/run/medicuria/e2e_ids.env"], { encoding: "utf8" });
  const m = out.match(new RegExp(`^${name}=(.+)$`, "m"));
  if (!m) throw new Blocked(`${name} missing from the stack's e2e ids`);
  return m[1].trim();
}
// The M32 directive goes through the real create, verify and activate API with three separate synthetic actors. Only the authority evidence row is admin SQL, because M32 has no API that issues it.
async function M32directive(page) {
  if (sql("privacy_synthetic_test", "SELECT count(*) FROM medicuria_privacy.directives WHERE status='ACTIVE'") !== "0") return;
  const [subjectRef, evidenceId] = sql("privacy_synthetic_test", "SELECT subject_ref||'|'||proof_id FROM medicuria_privacy.authority_evidence LIMIT 1").split("|");
  const answer = (name, r, want) => { if (r.status !== want) throw new Error(`directive ${name} answered ${r.status}: ${r.text.slice(0, 200)}`); return JSON.parse(r.text); };
  await signIn(page, "directivemaker");
  const d = answer("create", await csrfPost(page, "/api/privacy/proxy/directives", { subjectRef, purpose: "SYNTHETIC_E2E_CARE", recipient: "SYNTHETIC_CARE_TEAM", operation: "READ", effectiveAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }, { idempotent: true }), 201);
  await signIn(page, "directivechecker");
  const v = answer("verify", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/verify`, { expectedVersion: d.version, evidenceId }, { idempotent: true }), 200);
  await signIn(page, "directiveactivator");
  answer("activate", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/activate`, { expectedVersion: v.version }, { idempotent: true }), 200);
}
// Every step below goes through its screen: fields are filled and buttons clicked; responses are observed, not issued from the page.
async function clickAwaiting(page, label, pathEnd, scope = page) {
  const response = awaitResponse(page, r => new URL(r.url()).pathname.endsWith(pathEnd) && r.request().method() === "POST");
  await scope.getByRole("button", { name: label, exact: true }).click();
  return response;
}
async function provision(page, lang, persona) {
  const t = T[lang];
  await signIn(page, persona);
  await open(page, "M04-S01", lang);
  await page.locator("[data-open-new-visit]").click();
  // The picker lists the first patients of the hospital and this job has no name search: take a listed patient without a visit, first one the
  // synthetic roster assigns to the staff.
  const listed = page.locator('#wl-patient option:not([value=""])');
  await listed.first().waitFor({ state: "attached", timeout: 20000 });
  const offered = await listed.evaluateAll(list => list.map(o => o.value));
  const assigned = sql("privacy_synthetic_test", "SELECT DISTINCT subject_ref FROM medicuria_privacy.authority_evidence").split("\n");
  const patient = [...offered.filter(p => assigned.includes(p)), ...offered].find(p => sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id='${p}'`) === "0");
  if (!patient) throw new Blocked("every patient the ward clerk is offered already has a visit");
  await page.locator("#wl-patient").selectOption(patient);
  const r = await clickAwaiting(page, t.provisionBtn, "/provision");
  if (r.status() !== 200) throw new Error(`provision answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  const encounter = await page.locator("[data-provisioned-encounter]").getAttribute("data-provisioned-encounter", { timeout: 10000 });
  if (caseRow(patient, encounter) !== "1") throw new Error("provisioned case row not in database");
  await page.locator(`[data-worklist-encounter="${encounter}"]`).waitFor({ timeout: 10000 }).catch(() => { throw new Error("provisioned encounter not on the M04-S01 worklist"); });
  state[lang] = { ...state[lang], encounter: { patient, encounter } };
  return { patient, encounter };
}
const visitSummary = (page, { patient, encounter }) => page.evaluate(async u => { const r = await fetch(u, { cache: "no-store" }); return { status: r.status, data: r.ok ? (await r.json()).data : null }; },
  `/api/clinical/longitudinal/${patient}/${encounter}/summary`);
// The status area is empty once the visit is read (only waiting and refusals are said there), so it has no size and is never "visible".
// What a person sees then is the visit's stage: wait for the read to end, then for that stage on the page.
async function visitRead(scope, stage) {
  await scope.locator('[data-encounter-status="ready"]').waitFor({ state: "attached", timeout: 15000 });
  await scope.locator(`[data-encounter-stage="${stage}"]`).waitFor({ timeout: 15000 });
}
// The doctor starts the visit on the consultation page, whose Arrival section stands there until the visit is in progress.
async function M04start(page, lang, { patient, encounter }) {
  const t = T[lang];
  await signIn(page, "clinician");
  await openVisit(page, "M05-S01", lang, "cw", { patient, encounter });
  const mine = await page.evaluate(async id => { const r = await fetch("/api/beds/proxy/encounter-worklist-patient/" + id, { cache: "no-store" }); return { status: r.status, items: r.ok ? (await r.json()).items : null }; }, patient);
  if (mine.status !== 200) throw new Error("Clinician encounter selection returned HTTP " + mine.status);
  if (!Array.isArray(mine.items) || !mine.items.some(row => row.encounterId === encounter) || mine.items.some(row => row.patientId !== patient))
    throw new Error("The clinician worklist did not match the assigned patient and provisioned encounter");
  const outsideAssignment = state[lang]?.patient;
  if (outsideAssignment && outsideAssignment !== patient) {
    const refused = await page.evaluate(async patientId => {
      const response = await fetch("/api/beds/proxy/encounter-worklist-patient/" + encodeURIComponent(patientId), {cache: "no-store"});
      const body = response.ok ? await response.json() : null;
      return {status: response.status, items: body?.items};
    }, outsideAssignment);
    if (refused.status !== 200 || !Array.isArray(refused.items) || refused.items.length !== 0)
      throw new Error("The clinician worklist did not return the required empty result for a patient without a visit");
  }
  const panel = page.getByRole("region", { name: t.arrival, exact: true });
  await visitRead(panel, "PLANNED");
  for (const [label, operation] of [[t.checkin, "encounter.checkin"], [t.activate, "encounter.activate"]]) {
    const r = await clickAwaiting(page, label, "/encounter-commands", panel);
    if (r.status() !== 200) throw new Error(`${operation} answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  }
  await panel.waitFor({ state: "detached", timeout: 15000 });
  const started = await visitSummary(page, { patient, encounter });
  if (started.data?.stage !== "ACTIVE") throw new Error(`the visit is ${started.data?.stage ?? "HTTP " + started.status}, not ACTIVE`);
  state[lang].activeEncounter = { patient, encounter };
}
// The doctor's drawn Admission assessment: ward and free bed, the request, then the bed. The request approves the admission at once unless the
// hospital asks for a second person (rule encounter.admission_second_person); then the admission approver decides on their own screen.
async function admissionForm(page, lang, { patient, encounter }, wardId, bedId) {
  await signIn(page, "clinician");
  await open(page, "M04-S03", lang);
  const form = page.locator("form").filter({ has: page.locator("#adm-reason") });
  await form.locator("#adt-patient").selectOption(patient);
  await form.locator("#adt-encounter").selectOption(encounter);
  await form.locator("#adm-wardpick").selectOption(wardId);
  await form.locator("#adm-bedpick").selectOption(bedId);
  return form;
}
async function adtStep(page, label, operation, scope, confirm = false) {
  const response = awaitResponse(page, r => new URL(r.url()).pathname.endsWith("/adt-commands") && r.request().method() === "POST");
  await scope.getByRole("button", { name: label, exact: true }).click();
  if (confirm) await page.locator("dialog[open]").last().getByRole("button", { name: label, exact: true }).click();
  const r = await response;
  if (r.status() !== 200) throw new Error(`${operation} answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
}
async function admitWithBed(page, lang, visit, wardId, bedId) {
  const t = T[lang];
  let form = await admissionForm(page, lang, visit, wardId, bedId);
  await form.locator("#adm-reason").fill("SYNTHETIC admission request");
  const details = awaitResponse(page, r => /\/api\/beds\/proxy\/admission-request\//.test(r.url()) && r.request().method() === "POST");
  await adtStep(page, t.admit, "encounter.request_admission", form);
  const sent = await details;
  if (![200, 201].includes(sent.status())) throw new Error(`admission details answered ${sent.status()}: ${(await sent.text()).slice(0, 200)}`);
  if (!(await visitSummary(page, visit)).data?.admissionApproved) {
    await signIn(page, "admissionapprover");
    await openVisit(page, "M04-S03", lang, "ad", visit);
    await visitRead(page, "ACTIVE");
    await adtStep(page, t.approveAdm, "encounter.approve_admission", page.locator('[data-real-screen-id="M04-S03"]'), true);
    form = await admissionForm(page, lang, visit, wardId, bedId);
  }
  await adtStep(page, t.proposeBed, "encounter.propose_bed", form);
  if (!(await visitSummary(page, visit)).data?.bedProposed) throw new Error("the proposed bed is not on the visit");
}
async function M04admission(page, lang) {
  const t = T[lang];
  const { patient, encounter } = await provision(page, lang, "wardclerk");
  await M04start(page, lang, { patient, encounter });
  await signIn(page, "wardmanager");
  await open(page, "M04-S04", lang);
  // Asked from the page that is open now: the first reply may belong to the page that the change of language left, and its body is then gone.
  const occ = await page.evaluate(async () => { const r = await fetch("/api/beds/proxy/occupancy"); return { status: r.status, body: r.ok ? await r.json() : null }; });
  if (occ.status !== 200) throw new Error(`occupancy answered ${occ.status}`);
  const wardId = occ.body.wards?.find(w => w.ward === "SYN-W1")?.wardId;
  if (!wardId) throw new Error("seeded ward not visible to the ward manager");
  await page.locator("button", { hasText: "SYN-W1" }).first().click();
  const bedCode = `SYN-${lang}-${uniq}`.toUpperCase();
  // The forms of the ward panel open in front, from the buttons of its head (page actions stand in the head, never under the list).
  await page.locator('[data-head-action="ward-add-bed"]').click();
  await page.locator("#wa-code").fill(bedCode);
  const bed = awaitResponse(page, r => /\/api\/beds\/proxy\/bed\//.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.createBed, exact: true }).click();
  const bedRes = await bed;
  if (bedRes.status() !== 201) throw new Error(`bed create answered ${bedRes.status()}: ${(await bedRes.text()).slice(0, 200)}`);
  const bedId = await page.locator("[data-created-bed]").getAttribute("data-created-bed", { timeout: 10000 });
  await page.locator('[data-head-action="ward-give-access"]').click();
  await page.locator("#wa-staff").fill(e2eId("WARD"));
  await page.locator("#wa-priv").selectOption("ADMIT");
  const grant = await clickAwaiting(page, t.grantWard, "/staff-grants");
  if (grant.status() !== 200 && grant.status() !== 409) throw new Error(`ward grant answered ${grant.status()}: ${(await grant.text()).slice(0, 200)}`);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM ward_staff_grants WHERE ward_id='${wardId}' AND staff_id='${e2eId("WARD")}' AND privilege='ADMIT' AND revoked_at IS NULL`) !== "1") throw new Error("ward grant not in database");
  await admitWithBed(page, lang, { patient, encounter }, wardId, bedId);
  state[lang].placement = { patient, encounter, bedCode };
}
// Role-denied state on a real screen: the cashier has no encounter.worklist right. The page is refused without a notice (the owner's rule: what a
// role may not open is simply absent), so this checks that the service refuses the read and that no visit is on the page.
async function M04denied(page, lang) {
  await signIn(page, "cashier");
  await open(page, "M04-S01", lang);
  const status = await page.evaluate(async () => (await fetch("/api/beds/proxy/encounter-worklist", { cache: "no-store" })).status);
  if (status !== 403) throw new Error(`the worklist answered ${status} to a role without the capability, expected 403`);
  if (await page.locator('[data-worklist-status="ready"]').count()) throw new Error("the worklist opened for a role without the capability");
  if (await page.locator("[data-worklist-encounter]").count()) throw new Error("worklist rows shown to a role without the capability");
}
async function M03(page, lang) {
  const t = T[lang];
  await signIn(page, "triagenurse");
  await open(page, "M03-S02", lang);
  const posted = awaitResponse(page, r => r.url().endsWith("/api/clinical/triage/emergency-intake") && r.request().method() === "POST");
  await page.getByRole("button", { name: t.intakeSubmit }).click();
  const res = await posted;
  if (res.status() !== 200) throw new Error(`emergency intake answered ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const b = await res.json();
  // The page confirms the arrival in words; it shows no case code.
  await page.locator('[aria-labelledby="ei-result"] [role="status"]').first().waitFor({ timeout: 10000 });
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM patient_master_index WHERE patient_id='${b.patientId}'`) !== "1") throw new Error("intake patient not in database");
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_triage_secure_cases_quarantine WHERE case_id='${b.caseId}'`) !== "1") throw new Error("triage case not in database");
}
async function M05(page, lang) {
  if (!state[lang]?.activeEncounter) throw new Blocked("no verified active encounter from M04 in this run");
  const t = T[lang], { patient, encounter } = state[lang].activeEncounter;
  await signIn(page, "clinician");
  await openVisit(page, "M05-S02", lang, "note", { patient, encounter });
  const posted = awaitResponse(page, r => r.url().endsWith(`/${encounter}/commands`) && r.request().method() === "POST");
  const readback = awaitResponse(page, r => new URL(r.url()).pathname.includes("/" + encounter + "/notes/") && r.request().method() === "GET");
  await page.getByRole("button", { name: t.startDraft, exact: true }).click();
  const res = await posted;
  if (res.status() !== 200) throw new Error(`note.create_draft answered ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  await page.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  const read = await readback, record = await read.json();
  const createdId = res.request().postDataJSON().inputs.noteId;
  if (read.status() !== 200 || record.patientId !== patient || record.encounterId !== encounter || record.data?.id !== createdId || record.data?.status !== "DRAFT") {
    throw new Error("Created note was not read back as a draft in its original patient and encounter.");
  }
  if (caseRow(patient, encounter) !== "1") throw new Error("case row not in database");
}
async function M06(page, lang) {
  if (!state[lang]?.activeEncounter) throw new Blocked("no verified active encounter from M04 in this run");
  const t = T[lang], { patient, encounter } = state[lang].activeEncounter;
  await signIn(page, "clinician");
  await openVisit(page, "M06-S01", lang, "obs", { patient, encounter });
  await page.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  await page.getByRole("tab", { name: t.oneObservation }).click();
  const form = page.getByRole("form", { name: t.oneObservation, exact: true });
  // A usual measurement: it brings its own code and unit, and the list under the form can show it.
  await form.getByLabel(t.preset, { exact: true }).selectOption("HEART_RATE");
  await form.getByLabel(new RegExp(`^${t.value} \\*`)).fill("72");
  const taken = new Date(Date.now() - 60000 + 3600e3).toISOString().slice(0, 16); // one minute ago at the hospital (Africa/Douala, UTC+1 all year)
  await form.locator('[data-date-input="datetime-local"] input[type="text"]').fill(taken);
  const posted = awaitResponse(page, r => r.url().endsWith(`/${encounter}/observation-commands`) && r.request().method() === "POST");
  await form.getByRole("button", { name: t.recordObservation, exact: true }).click();
  await page.locator("dialog[open]").getByRole("button", { name: t.record, exact: true }).click(); // the patient is confirmed by name first
  const res = await posted;
  if (res.status() !== 200) throw new Error(`observation capture answered ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const observationId = JSON.parse(res.request().postData()).inputs.observationId;
  await page.locator('[data-clinical-status="done"]').waitFor({ timeout: 15000 });
  const listed = awaitResponse(page, r => new URL(r.url()).pathname.endsWith(`/${encounter}/observations`) && r.request().method() === "GET");
  await page.locator("#ob-list-code").selectOption("HEART_RATE");
  const list = await listed, text = await list.text();
  if (list.status() !== 200 || !text.includes(observationId)) throw new Error(`observations answered ${list.status()}: ${text.slice(0, 200)}`);
  await page.locator(`[data-observation-id="${observationId}"]`).waitFor({ timeout: 10000 });
}

async function M21(page, lang) {
  await signIn(page, "procurement");
  const title = `SYNTHETIC-E2E requisition ${lang} ${uniq}`;
  await page.goto(WEB + "/workforce/procurement/requisition-editor", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  // The operations workbench takes its language from the browser locale (fr-FR context) or its own switch; verify rather than assume.
  await waitUntil(page, l => document.documentElement.lang === l, lang, 10000);
  // The create form opens in front, from the "Create a record" button of the page head.
  await page.locator("[data-open-create]").click({ timeout: 10000 });
  const input = page.locator('input[name="title"]').first();
  await input.waitFor({ timeout: 10000 });
  await input.fill(title);
  const made = awaitResponse(page, r => /\/api\/operations\/proxy\/M21/.test(r.url()) && r.request().method() === "POST");
  await page.locator('form:has(input[name="title"]) button[type="submit"]').first().click();
  const res = await made;
  if (![200, 201].includes(res.status())) throw new Error(`requisition create ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const n = sql("operations_synthetic_test", `SELECT count(*) FROM medicuria_operations.items WHERE module_id='M21' AND fields::text LIKE '%${title}%'`);
  if (n !== "1") throw new Error(`requisition not in database (count=${n})`);
}

const flows = { M01, M02, M03, M04, M05, M06, M21 };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  const seedCtx = await browser.newContext({ ignoreHTTPSErrors: true });
  const seedPage = await seedCtx.newPage();
  await step("seed", "M32-directive", () => M32directive(seedPage));
  await seedCtx.close();
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
    for (const id of STEPS) {
      const page = await ctx.newPage();
      page.on("pageerror", e => console.log(`[${lang}] ${id} pageerror: ${String(e).slice(0, 200)}`));
      await step(lang, id, () => flows[id](page, lang));
      await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${id}.png`)), fullPage: true }).catch(() => {});
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked}`);
  process.exitCode = summary.failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
