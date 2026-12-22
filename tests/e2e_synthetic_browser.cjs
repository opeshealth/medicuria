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
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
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
  en: { register: "Register provisional patient", cleared: "I have reviewed possible duplicates and none matches", name: "Legal name", language: "Language", registered: "Registered", birth: "Birth information",
    addResource: "Register resource", resourceCode: "Resource code", resourceType: "Resource type", publish: "Publish availability", book: "Book appointment", proof: "Independent patient proof ID", slot: "Available slot ID", resource: "Resource ID", done: "Action accepted by the service", wardsTitle: "Wards and occupancy", create: "Create record", refresh: "Refresh",
    intakeSubmit: "Register emergency arrival", assign: "Place encounter in this bed", recordConsent: "Record consent evidence", startDraft: "Start new draft", loadEncounter: "Load encounter", code: "Observation code", kind: "Value type", value: "Value", unit: "Unit", at: "Measurement time", recordObservation: "Record observation",
    provisionBtn: "Create encounter", loadEnc: "Load encounter", checkin: "Check in", activate: "Activate encounter", requestAdm: "Request admission", approveAdm: "Approve admission", proposeBed: "Propose bed", createBed: "Create bed", grantWard: "Grant ward privilege", showList: "Show recorded observations" },
  fr: { register: "Enregistrer un patient provisoire", cleared: "J'ai vérifié les doublons possibles et aucun ne correspond", name: "Nom légal", language: "Langue", registered: "Enregistré", birth: "Information de naissance",
    addResource: "Ajouter une ressource", resourceCode: "Code de ressource", resourceType: "Type de ressource", publish: "Publier la disponibilité", book: "Réserver le rendez-vous", proof: "Identifiant de preuve d'identité indépendante", slot: "Identifiant du créneau disponible", resource: "Identifiant de la ressource", done: "Action acceptée par le service", wardsTitle: "Services et occupation", create: "Créer", refresh: "Actualiser",
    intakeSubmit: "Enregistrer l’arrivée en urgence", assign: "Placer le séjour dans ce lit", recordConsent: "Enregistrer la preuve de consentement", startDraft: "Commencer une ébauche", loadEncounter: "Charger la consultation", code: "Code d’observation", kind: "Type de valeur", value: "Valeur", unit: "Unité", at: "Heure de mesure", recordObservation: "Enregistrer l’observation",
    provisionBtn: "Créer la consultation", loadEnc: "Charger la consultation", checkin: "Enregistrer l'arrivée", activate: "Activer la consultation", requestAdm: "Demander l'admission", approveAdm: "Approuver l'admission", proposeBed: "Proposer le lit", createBed: "Créer le lit", grantWard: "Accorder le droit sur le service", showList: "Afficher les observations enregistrées" },
};

class Blocked extends Error {}
function awaitResponse(page, match) { const p = page.waitForResponse(match); p.catch(() => {}); return p; }
const results = [];
function record(lang, id, status, detail) { results.push({ lang, id, status, detail }); console.log(`[${lang}] ${id}: ${status}${detail ? " - " + detail : ""}`); }
async function step(lang, id, fn) {
  try { await fn(); record(lang, id, "PASS", ""); }
  catch (e) { if (e instanceof Blocked) record(lang, id, "BLOCKED", e.message); else record(lang, id, "FAIL", String(e.message).slice(0, 300)); }
}

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname.startsWith("/workforce"), { timeout: 30000 }), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Error("sign-in did not reach the workforce area: " + page.url());
}
async function setLang(page, lang) {
  // The top bar's language menu or the account menu switches the shell language (tests/helpers/shell-lang.cjs).
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.documentElement.lang === l, lang, 10000);
}
async function openWithShellLanguage(page, screen, lang) {
  await page.goto(WEB + "/workforce/clinical/" + screen, { waitUntil: "domcontentloaded" });
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.documentElement.lang === l && document.querySelector("main")?.lang === l, lang, 10000);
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
  await reg.locator("[data-reception-consent]").selectOption("notpossible");
  const post = awaitResponse(page, r => r.url().includes("/api/registry/proxy/register") && r.request().method() === "POST");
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
  if (!state[lang]?.patient) throw new Blocked("no patient from M01 in this run");
  await signIn(page, "scheduler");
  await open(page, "M02-S05", lang);
  const rc = page.getByLabel(t.resourceCode); await rc.fill(code);
  const typeSel = page.getByLabel(t.resourceType);
  if (await typeSel.count()) await typeSel.first().selectOption({ index: 1 }).catch(() => {});
  const made = awaitResponse(page, r => /\/api\/scheduling\/proxy\/resources$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.addResource }).click();
  const res = await made;
  if (![200, 201].includes(res.status())) throw new Error(`resource create ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const resourceId = (await res.json()).id || (await res.json()).resourceId;
  if (!resourceId) throw new Error("resource create returned no id");
  await page.getByLabel(t.resource).first().fill(resourceId);
  const start = new Date(Date.now() + 2 * 3600e3), end = new Date(start.getTime() + 1800e3);
  const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.locator('input[type="datetime-local"]').nth(0).fill(local(start));
  await page.locator('input[type="datetime-local"]').nth(1).fill(local(end));
  const pub = awaitResponse(page, r => /proxy\/slots/.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.publish }).click();
  const pr = await pub;
  if (![200, 201].includes(pr.status())) throw new Error(`slot publish ${pr.status()}: ${(await pr.text()).slice(0, 200)}`);
  const slotId = (await pr.json()).id || (await pr.json()).slotId;
  // M02 requires independently issued identity evidence. Issuing it is outside M02; the runner seeds a synthetic proof row as the stack's admin, like the other synthetic seeds.
  const proof = execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "cat", "/proc/sys/kernel/random/uuid"], { encoding: "utf8" }).trim();
  sql("scheduling_synthetic_test", `INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) SELECT '${proof}',cell_id,facility_id,'${state[lang].patient}','SYNTHETIC-E2E',gen_random_uuid(),now()-interval '1 minute',now()+interval '1 hour' FROM medicuria_schedule.resources WHERE id='${resourceId}'`);
  await open(page, "M02-S02", lang);
  const directoryStatus = await page.evaluate(async () => (await fetch("/api/registry/proxy/page?limit=1", {cache: "no-store"})).status);
  const search = await csrfPost(page, "/api/registry/proxy/search", {legalName: state[lang].patientName}, {idempotent: true});
  // The scheduler chooses the patient and issues the proof here, so it reads the patient list. Registration and merge review stay closed.
  if (directoryStatus !== 200) throw new Error("scheduler registry access: page " + directoryStatus + ", search " + search.status);
  await page.locator("summary",{hasText:lang==="fr"?"J'ai déjà une preuve":"I already have a proof"}).first().click();
  await page.getByLabel(t.proof).first().fill(proof);
  const selection = awaitResponse(page, r => new URL(r.url()).pathname.endsWith("/patient-selection") && r.request().method() === "POST");
  await page.getByRole("button", {name: lang === "fr" ? "Vérifier le patient" : "Verify patient", exact: true}).click();
  const verified = await selection;
  if (verified.status() !== 200 || (await verified.json()).patientRef !== state[lang].patient) throw new Error("booking patient proof was not verified");
  await waitUntil(page, patient => document.querySelector("#bk-patient")?.textContent.includes(patient), state[lang].patient, 30000);
  await page.getByLabel(t.slot).first().fill(slotId);
  const booked = awaitResponse(page, r => /proxy\/appointments$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.book }).click();
  const br = await booked;
  if (![200, 201].includes(br.status())) throw new Error(`booking ${br.status()}: ${(await br.text()).slice(0, 200)}`);
  const n = sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE patient_ref='${state[lang].patient}'`);
  if (n !== "1") throw new Error(`appointment for ${state[lang].patient} not in database (count=${n})`);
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
  await page.getByRole("button", { name: /SYN-W1/ }).first().click();
  await page.getByRole("button", { name: bedCode, exact: true }).click();
  await page.locator("[data-bed-assign]").click();
  await page.locator("#bb-pat").selectOption(patient);
  await page.locator("#bb-enc").selectOption(encounter);
  const a = awaitResponse(page, r => /\/api\/beds\/proxy\/assign\//.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.assign }).click();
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
const seededPatient = () => sql("privacy_synthetic_test", "SELECT subject_ref FROM medicuria_privacy.authority_evidence LIMIT 1");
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
  const t = T[lang], patient = seededPatient();
  await signIn(page, persona);
  await open(page, "M04-S01", lang);
  await page.locator("[data-open-new-visit]").click();
  await page.locator("#wl-patient").selectOption(patient);
  const r = await clickAwaiting(page, t.provisionBtn, "/provision");
  if (r.status() !== 200) throw new Error(`provision answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  const encounter = await page.locator("[data-provisioned-encounter]").getAttribute("data-provisioned-encounter", { timeout: 10000 });
  if (caseRow(patient, encounter) !== "1") throw new Error("provisioned case row not in database");
  await page.locator(`[data-worklist-encounter="${encounter}"]`).waitFor({ timeout: 10000 }).catch(() => { throw new Error("provisioned encounter not on the M04-S01 worklist"); });
  state[lang] = { ...state[lang], encounter: { patient, encounter } };
  return { patient, encounter };
}
// The embedded encounter commands take their verified context from the overview's patient and encounter pickers.
async function M04start(page, lang, { patient, encounter }) {
  const t = T[lang];
  await signIn(page, "clinician");
  await openWithShellLanguage(page, "M04-S02", lang);
  const overview = page.locator('main[data-real-screen-id="M04-S02"]');
  const pickerRead = awaitResponse(page, r => new URL(r.url()).pathname === "/api/beds/proxy/encounter-worklist-patient/" + patient && r.request().method() === "GET");
  await overview.locator("#lr-patient").selectOption(patient);
  const picker = await pickerRead;
  if (picker.status() !== 200) throw new Error("Clinician encounter selection returned HTTP " + picker.status());
  const {items} = await picker.json();
  if (!Array.isArray(items) || !items.some(row => row.encounterId === encounter) || items.some(row => row.patientId !== patient))
    throw new Error("The clinician worklist did not match the assigned patient and provisioned encounter");
  const outsideAssignment = state[lang]?.patient;
  if (outsideAssignment && outsideAssignment !== patient) {
    const refused = await page.evaluate(async patientId => {
      const response = await fetch("/api/beds/proxy/encounter-worklist-patient/" + encodeURIComponent(patientId), {cache: "no-store"});
      const body = response.ok ? await response.json() : null;
      return {status: response.status, items: body?.items};
    }, outsideAssignment);
    if (refused.status !== 200 || !Array.isArray(refused.items) || refused.items.length !== 0)
      throw new Error("The clinician worklist did not return the required empty result outside the assigned patient scope");
  }
  await overview.locator("#lr-encounter").selectOption(encounter);
  await overview.getByRole("button", { name: lang === "fr" ? "Charger le dossier autorisé" : "Load authorized record", exact: true }).click();
  await overview.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  const panel = page.getByRole("region", { name: lang === "fr" ? "Enregistrement et activation de la consultation" : "Encounter check-in and activation", exact: true });
  await panel.locator('[data-encounter-status="ready"]').waitFor({ timeout: 15000 });
  for (const [label, operation] of [[t.checkin, "encounter.checkin"], [t.activate, "encounter.activate"]]) {
    const r = await clickAwaiting(page, label, "/encounter-commands", panel);
    if (r.status() !== 200) throw new Error(`${operation} answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  }
  await panel.locator('[data-encounter-stage="ACTIVE"]').waitFor({ timeout: 15000 });
  state[lang].activeEncounter = { patient, encounter };
}
async function admissionStep(page, lang, persona, { patient, encounter }, label, operation, fill) {
  const t = T[lang];
  await signIn(page, persona);
  await open(page, "M04-S03", lang);
  await page.locator("#ad-patient").selectOption(patient);
  await page.locator("#ad-encounter").selectOption(encounter);
  await page.getByRole("button", { name: t.loadEnc, exact: true }).click();
  await page.locator('[data-encounter-status="ready"]').waitFor({ timeout: 15000 });
  if (fill) await fill();
  const r = await clickAwaiting(page, label, "/adt-commands");
  if (r.status() !== 200) throw new Error(`${operation} answered ${r.status()}: ${(await r.text()).slice(0, 200)}`);
  await page.locator('[data-encounter-status="done"]').waitFor({ timeout: 15000 });
}
async function M04admission(page, lang) {
  const t = T[lang];
  const { patient, encounter } = await provision(page, lang, "wardclerk");
  await M04start(page, lang, { patient, encounter });
  await signIn(page, "wardmanager");
  const occupancy = awaitResponse(page, r => /\/api\/beds\/proxy\/occupancy$/.test(new URL(r.url()).pathname));
  await open(page, "M04-S04", lang);
  const occ = await occupancy;
  if (occ.status() !== 200) throw new Error(`occupancy answered ${occ.status()}`);
  const wardButton = page.getByRole("button", { name: /SYN-W1/ }).first();
  await wardButton.waitFor({ timeout: 8000 }).catch(() => { throw new Error("seeded ward not visible to the ward manager"); });
  const board = awaitResponse(page, r => /\/api\/beds\/proxy\/board\//.test(r.url()));
  await wardButton.click();
  const wardId = new URL((await board).url()).pathname.split("/").pop();
  const bedCode = `SYN-${lang}-${uniq}`.toUpperCase();
  await page.locator("#wa-code").fill(bedCode);
  const bed = awaitResponse(page, r => /\/api\/beds\/proxy\/bed\//.test(r.url()) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.createBed, exact: true }).click();
  const bedRes = await bed;
  if (bedRes.status() !== 201) throw new Error(`bed create answered ${bedRes.status()}: ${(await bedRes.text()).slice(0, 200)}`);
  const bedId = await page.locator("[data-created-bed]").getAttribute("data-created-bed", { timeout: 10000 });
  await page.locator("#wa-staff").fill(e2eId("WARD"));
  await page.locator("#wa-priv").selectOption("ADMIT");
  const grant = await clickAwaiting(page, t.grantWard, "/staff-grants");
  if (grant.status() !== 200 && grant.status() !== 409) throw new Error(`ward grant answered ${grant.status()}: ${(await grant.text()).slice(0, 200)}`);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM ward_staff_grants WHERE ward_id='${wardId}' AND staff_id='${e2eId("WARD")}' AND privilege='ADMIT' AND revoked_at IS NULL`) !== "1") throw new Error("ward grant not in database");
  await admissionStep(page, lang, "clinician", { patient, encounter }, t.requestAdm, "encounter.request_admission", () => page.locator("#ad-reason").fill("SYNTHETIC admission request"));
  await admissionStep(page, lang, "admissionapprover", { patient, encounter }, t.approveAdm, "encounter.approve_admission");
  await admissionStep(page, lang, "clinician", { patient, encounter }, t.proposeBed, "encounter.propose_bed", async () => {
    await page.locator("#ad-ward").selectOption(wardId);
    await page.locator("#ad-bed").selectOption(bedId);
  });
  state[lang].placement = { patient, encounter, bedCode };
}
// Role-denied state on a real screen: the ward manager has no encounter.worklist capability, so M04-S01 must say so and list nothing.
async function M04denied(page, lang) {
  await signIn(page, "wardmanager");
  await open(page, "M04-S01", lang);
  await page.locator('[data-worklist-status="forbidden"] [role="alert"]').waitFor({ timeout: 10000 });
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
  await openWithShellLanguage(page, "M05-S02", lang);
  await page.locator("#note-patient").selectOption(patient);
  await page.locator("#note-encounter").selectOption(encounter);
  const posted = awaitResponse(page, r => r.url().endsWith(`/${encounter}/commands`) && r.request().method() === "POST");
  const readback = awaitResponse(page, r => new URL(r.url()).pathname.includes("/" + encounter + "/notes/") && r.request().method() === "GET");
  await page.getByRole("button", { name: t.startDraft }).click();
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
  const t = T[lang], { patient, encounter } = state[lang].activeEncounter, code = "SYNTHETIC-E2E";
  await signIn(page, "clinician");
  await openWithShellLanguage(page, "M06-S01", lang);
  await page.locator("#obs-patient").selectOption(patient);
  await page.locator("#obs-encounter").selectOption(encounter);
  await page.getByRole("button", { name: t.loadEncounter }).click();
  await page.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  await page.getByLabel(t.code, { exact: true }).fill(code);
  await page.getByLabel(t.kind).selectOption("text");
  await page.getByLabel(t.value, { exact: true }).fill("synthetic-value");
  await page.getByLabel(t.unit, { exact: true }).fill("synthetic");
  const now = new Date(Date.now() - 60000);
  await page.getByLabel(t.at, { exact: true }).fill(new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  const posted = awaitResponse(page, r => r.url().endsWith(`/${encounter}/observation-commands`) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.recordObservation }).click();
  const res = await posted;
  if (res.status() !== 200) throw new Error(`observation capture answered ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const observationId = JSON.parse(res.request().postData()).inputs.observationId;
  await page.locator('[data-clinical-status="done"]').waitFor({ timeout: 15000 });
  await page.locator("#ob-list-code").fill(code);
  const listed = awaitResponse(page, r => new URL(r.url()).pathname.endsWith(`/${encounter}/observations`) && r.request().method() === "GET");
  await page.getByRole("button", { name: t.showList, exact: true }).click();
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
