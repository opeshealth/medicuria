#!/usr/bin/env node
"use strict";
// First delivery, end to end: triage -> doctor's queue -> consultation. SYNTHETIC DATA ONLY.
//
// One journey in a signed-in browser against the real web app, the real clinical service and PostgreSQL of the project's synthetic
// e2e stack (deploy/synthetic/e2e/up-e2e.sh). Every numbered step asserts on the screen, on the API answer the screen caused (captured
// from the browser) and, where it needs no new privilege, on the stored result read back through the API after a full page reload.
//
// What this journey does NOT prove, and where that is proven instead:
//  - The stack has ONE facility. Denial for the wrong FACILITY is therefore proven in the database tests of clinical-core
//    (services/clinical-core/src/it/java/org/medicuria/triage/*PgIntegrationTest.java), not here. Denial for the wrong ROLE is here (step 6).
//  - The browser only sees the web app's own routes (/api/clinical/...). An exchange is written to the contract record only when the web
//    route hands the clinical service's answer through unchanged (see CONTRACT_MAP); every other exchange goes to http-other.jsonl with the reason.
//  - Chart reads need an ACTIVE consent directive. The stack holds consent evidence only for its seeded patient, so the patient who goes
//    all the way to the consultation is that seeded patient (MEDICURIA_T2C_CHART_PATIENT=seeded, the default); the registrar still
//    registers three NEW patients (unpaid, emergency, and one left unsigned for the phone screens). A closing probe reports whether a
//    newly registered patient's visit can be read by the doctor.
//
// Sign-in: the platform's own staff sign-in form (services/staff-signin, overlay deploy/synthetic/compose.staff-signin.yaml): staff ID
// and password typed into the real form. The accounts are the ones the stack's own staff-signin-seed creates; their staff IDs and
// one-time passwords are read at run time from the seed's handout and are never written to a file, a log or this source. Every account
// starts in first use: the journey sets its own password and PIN as a member of staff would, and asserts that no session exists before.
// MEDICURIA_T2C_SIGNIN=persona switches to the issuer's persona buttons; the sign-in proof is then reported as NOT DONE.
//
// Waiting: no fixed sleeps. The only timer is the probe interval inside until(), a bounded wait on a condition.
//
// Run (stack already up with the staff sign-in overlay, pilot roles and the two demo seeds; see .github/workflows/m03-triage-to-consultation.yml):
//   PLAYWRIGHT_CORE_PATH=... CHROME_PATH=... E2E_OUT=... node tests/m03_triage_to_consultation.browser.cjs
//   node tests/m03_triage_to_consultation.browser.cjs --self-check     (no browser, no stack: checks the tables and helpers of this file)
// Switches: MEDICURIA_T2C_STRICT=1 (soft observations fail), MEDICURIA_T2C_FRESH_STACK=1 (every account must be in first use),
//   MEDICURIA_T2C_STAFF_ACCOUNTS_FILE (handout file instead of the compose handout service), MEDICURIA_T2C_CHART_PATIENT_ID (seeded patient id).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync, spawnSync } = require("node:child_process");
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");

const ROOT = path.resolve(__dirname, "..");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = (process.env.MEDICURIA_T2C_WEB || `https://web-synthetic.test:${WEB_PORT}`).replace(/\/$/, "");
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "m03-triage-to-consultation-results");
const STRICT = process.env.MEDICURIA_T2C_STRICT === "1";
const FRESH = process.env.MEDICURIA_T2C_FRESH_STACK === "1";
const PERSONA_FALLBACK = process.env.MEDICURIA_T2C_SIGNIN === "persona";
const CONTRACT = path.join(ROOT, "contracts/openapi/medicuria-triage-to-consultation-v1.json");
const VALIDATOR = path.join(ROOT, "tools/validate_recorded_http.py");
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const COMPOSE_SIGNIN = [...COMPOSE, "-f", "deploy/synthetic/compose.staff-signin.yaml"];
const SIGNIN_BASE = process.env.MEDICURIA_T2C_SIGNIN_PATH || "/staff-signin";
const SESSION_COOKIE = "__Host-synq_ops_access";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const IS_UUID = new RegExp("^" + UUID + "$");
const ROUTES = { triageQueue: "/workforce/triage/triage-queue", assessment: "/workforce/triage/triage-assessment", doctor: "/workforce/doctor", chart: "/workforce/clinical-notes/clinical-workspace" };
// Consultation points and who works where: deploy/synthetic/e2e/seed-demo-consultation-points.mjs.
const POINTS = { general: "GENERAL_CONSULT_1", emergency: "EMERGENCY_CONSULT", other: "GENERAL_CONSULT_2" };
// The five roles of the journey, then the supporting roles that only prepare data (billing officer, consent directive maker/checker/activator).
// The nurse of the journey is the drawn nurse (R06, 3-nurse.html): the triage queue and card on /workforce/triage/... are NurseTriage for
// R06 only. The triage nurse persona (R05) now opens the drawn emergency workspace (10-emergency.html) instead, so it cannot drive this card.
// wardnurse holds the triage capabilities through deploy/synthetic/init/pilot-roles.catalog (MEDICURIA_SYNTHETIC_PILOT_ROLES=1 in CI).
const NURSE = process.env.MEDICURIA_T2C_NURSE || "wardnurse";
const CORE_PERSONAS = [NURSE, "clinician", "prescriber", "registrar", "cashier"];

// ---------------------------------------------------------------------------------------------------------------------------------
// THE ONE SELECTOR TABLE. Each entry names the source file that owns the element. Role and accessible name with anchored patterns
// for English and French; a CSS selector only for containers, state markers and form fields that the owning file gives a stable id.
// ---------------------------------------------------------------------------------------------------------------------------------
const F = {
  login: "apps/web/app/login/page.tsx",
  signin: "services/staff-signin/src/main/java/org/medicuria/signin/Pages.java",
  shell: "apps/web/components/app-shell/AppShell.tsx",
  triageQueue: "apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx",
  nurseTriage: "apps/web/components/nursing/NurseTriage.tsx",
  confirm: "apps/web/components/dashboards/kit/Controls.tsx",
  doctorQueue: "apps/web/components/triage/ConsultationQueue.tsx",
  visit: "apps/web/components/encounters/EncounterOverview.tsx",
  own: "apps/web/components/encounters/OwnConsultations.tsx",
  chart: "apps/web/components/consultation/ConsultationOverview.tsx",
  drawers: "apps/web/components/consultation/ConsultationDrawers.tsx",
};
const SIGN_SEND = /^(Sign and send to the doctor|Signer et envoyer au médecin)$/;
const SELECTORS = {
  // Web login page
  loginStaff: { owner: F.login, role: "link", name: /^(Staff sign-in|Connexion du personnel)$/ },
  // Staff sign-in pages (texts in Text.java beside Pages.java)
  signinStaffId: { owner: F.signin, css: "#staff_id" },
  signinMethodPassword: { owner: F.signin, css: 'input[name="method"][value="PASSWORD"]' },
  signinSecret: { owner: F.signin, css: "#secret" },
  signinSubmit: { owner: F.signin, role: "button", name: /^(Sign in|Se connecter)$/ },
  signinRefused: { owner: F.signin, css: '[role="alert"]', text: /^\s*(We could not sign you in\.|Connexion impossible\.)/ },
  firstUseHeading: { owner: F.signin, role: "heading", name: /^(Set your PIN and password|Choisissez votre PIN et votre mot de passe)$/ },
  firstUseCurrent: { owner: F.signin, css: "#current" },
  firstUseNewPassword: { owner: F.signin, css: "#new_password" },
  firstUseNewPassword2: { owner: F.signin, css: "#new_password2" },
  firstUseNewPin: { owner: F.signin, css: "#new_pin" },
  firstUseNewPin2: { owner: F.signin, css: "#new_pin2" },
  firstUseSubmit: { owner: F.signin, role: "button", name: /^(Save and continue|Enregistrer et continuer)$/ },
  // App shell
  // Sign-out and EN/FR live in the profile menu (header details[data-shell-profile]); tests/helpers/shell-controls.cjs and shell-lang.cjs drive them.
  // Nurse: the drawn triage (3-nurse.html, 13 Dec 2026): the queue and the triage card on one page, for M03-S01 and M03-S03
  triageQueue: { owner: F.nurseTriage, css: '[data-real-screen-id="M03-S01"]' },
  triageStart: { owner: F.nurseTriage, role: "button", name: /^(Triage|Trier)$/ },
  triageCard: { owner: F.nurseTriage, css: "form[data-nurse-triage-card]" },
  cardComplaint: { owner: F.nurseTriage, css: "#nt-cc" },
  cardDanger: { owner: F.nurseTriage, css: "#nt-ds" },
  cardAllergy: { owner: F.nurseTriage, css: "#nt-al" },
  cardPregnant: { owner: F.nurseTriage, css: "#nt-pg" },
  cardTemperature: { owner: F.nurseTriage, css: "#nt-t" },
  cardSystolic: { owner: F.nurseTriage, css: "#nt-sys" },
  cardDiastolic: { owner: F.nurseTriage, css: "#nt-dia" },
  cardHeartRate: { owner: F.nurseTriage, css: "#nt-hr" },
  cardRespRate: { owner: F.nurseTriage, css: "#nt-rr" },
  cardSpo2: { owner: F.nurseTriage, css: "#nt-o2" },
  cardOxygen: { owner: F.nurseTriage, css: "#nt-oxygen" },
  cardPriority: { owner: F.nurseTriage, css: "#nt-ac" },
  cardSendTo: { owner: F.nurseTriage, css: "#nt-to" },
  cardSign: { owner: F.nurseTriage, role: "button", name: /^(Sign triage|Signer le triage)$/ },
  triageSigned: { owner: F.nurseTriage, css: "[data-nurse-triage-toast]", text: /(Triage signed\. Patient is in the doctor's queue\.|Triage signé\. Le patient est dans la file du médecin\.)/ },
  // Confirmation dialog (native <dialog>) used by sign and send and by finish consultation
  dialog: { owner: F.confirm, css: "dialog[open]" },
  // Doctor: consultation queue
  doctorQueue: { owner: F.doctorQueue, css: "section[data-consultation-queue]" },
  doctorRow: { owner: F.doctorQueue, css: "section[data-consultation-queue] tr[data-state]" },
  doctorCall: { owner: F.doctorQueue, role: "button", name: /^(Call|Appeler)$/ },
  // Drawn row (2026-12-13): one main button, Consult (the queue's START); Call sits in the row's "More" menu (the three dots).
  doctorMore: { owner: F.doctorQueue, css: "button[data-more]" },
  doctorStart: { owner: F.doctorQueue, role: "button", name: /^(Consult|Consulter)$/ },
  doctorPriorityNotSet: { owner: F.doctorQueue, text: /^(Priority not set|Priorité non définie)$/ },
  // Doctor: the visit
  visit: { owner: F.visit, css: '[data-real-screen-id="M05-S01"]' },
  visitReady: { owner: F.visit, css: '[data-visit-status="ready"]' },
  visitFinish: { owner: F.visit, role: "button", name: /^(Sign and finish|Signer et terminer)$/ },
  // "Before you finish": the tests of the visit and open critical results come first; Continue opens the confirmation.
  finishGate: { owner: F.visit, css: "[data-finish-gates]" },
  finishNoTests: { owner: F.visit, role: "checkbox", name: /^(No tests needed|Aucun examen nécessaire)$/ },
  finishSignNote: { owner: F.visit, css: 'input[type="checkbox"][data-sign-note]' },
  finishGateContinue: { owner: F.visit, role: "button", name: /^(Continue|Continuer)$/ },
  visitFinishConfirm: { owner: F.visit, role: "button", name: /^(Finish and return to the queue|Terminer et revenir à la file)$/ },
  ownConsultations: { owner: F.own, css: "[data-own-consultations]" },
  ownResume: { owner: F.own, role: "button", name: /^(Resume consultation|Reprendre la consultation): / },
  // Doctor: the chart and its note drawer
  chart: { owner: F.chart, css: "section.cvw" },
  chartWriteNote: { owner: F.chart, css: 'button[data-open-drawer="note"]' },
  chartNoteTitles: { owner: F.chart, css: ".cvw-note-title" },
  chartFullRecord: { owner: F.chart, css: "[data-patient-summary-card] button[aria-expanded]" },
  chartBack: { owner: F.chart, css: "[data-back-consultation]" },
  chartNotesTab: { owner: F.chart, role: "tab", name: /^(Notes and diagnoses|Notes et diagnostics)/ },
  noteTitle: { owner: F.drawers, role: "textbox", name: /^(Note title|Titre de la note)/ },
  noteSubjective: { owner: F.drawers, css: '[data-clinical-drawer="note"] textarea' },
  noteSave: { owner: F.drawers, role: "button", name: /^(Save SOAP Note|Enregistrer la note SOAP)$/ },
  noteSaved: { owner: F.drawers, css: '[role="status"]', text: /(Note saved as a draft in the patient's chart\.|Note enregistrée comme brouillon dans le dossier du patient\.)/ },
};
function el(scope, key) {
  const s = SELECTORS[key];
  if (!s) throw new Error("no selector named " + key);
  let at = scope;
  if (s.css) at = scope.locator(s.css);
  if (s.role) return at.getByRole(s.role, { name: s.name });
  if (s.css) return s.text ? at.filter({ hasText: s.text }) : at;
  return at.getByText(s.text);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// THE ONE RECORDING TABLE: web route seen by the browser -> contract operation of the clinical service.
// `path` builds the contract path (under the contract's /api/v1); `request` undoes what the web route adds; `unwrap` takes the
// service's body out of the web route's envelope; `faithful` says for which answers the web route hands the service's answer through.
// ---------------------------------------------------------------------------------------------------------------------------------
const PREFIX = "/api/v1";
const ROUTINE_CALL = ["first_look_required", "payment_not_cleared", "payment_clearance_unavailable", "payment_policy_not_configured", "consultation_fee_not_configured"];
const QUEUE_CONFLICTS = ["command_id_reused", "conflict", "stale_revision", "state_conflict", "point_inactive", "serialization_conflict", "in_consultation", "already_consulted"];
const isProblem = b => !!b && typeof b === "object" && Number.isInteger(b.status) && typeof b.code === "string";
const passed409 = codes => (status, body) => status === 409 && isProblem(body) && codes.includes(body.code);
const ok200 = status => status === 200;
const CONTRACT_MAP = [
  { operation: "sendTriageCommand", method: "POST", bff: new RegExp(`^/api/clinical/triage/commands/(${UUID})/(${UUID})$`),
    path: m => `/triage/patients/${m[1]}/cases/${m[2]}/commands`,
    request: b => { if (!b || typeof b !== "object") return b; const { screen, ...rest } = b; return rest; },   // `screen` is the web route's own member
    faithful: (status, body) => status === 200 || passed409(ROUTINE_CALL)(status, body) },
  { operation: "listConsultationPoints", method: "GET", bff: /^\/api\/clinical\/triage\/consultation\/points$/, path: () => "/triage/consultation-points", faithful: ok200 },
  { operation: "listConsultationQueue", method: "GET", bff: /^\/api\/clinical\/triage\/consultation\/queue$/, path: (m, search) => "/triage/consultation-queue" + search, faithful: ok200 },
  { operation: "sendToConsultationPoint", method: "POST", bff: /^\/api\/clinical\/triage\/consultation\/queue$/, path: () => "/triage/consultation-queue",
    faithful: (status, body) => [200, 201, 202].includes(status) || passed409(QUEUE_CONFLICTS)(status, body) },
  { operation: "actOnConsultationTicket", method: "POST", bff: new RegExp(`^/api/clinical/triage/consultation/queue/(${UUID})$`), path: m => `/triage/consultation-queue/${m[1]}`,
    faithful: (status, body) => status === 200 || passed409(QUEUE_CONFLICTS)(status, body) },
  { operation: "readTriageForTicket", method: "GET", bff: new RegExp(`^/api/clinical/triage/consultation/queue/(${UUID})/triage$`), path: m => `/triage/consultation-queue/${m[1]}/triage`, faithful: ok200 },
  { operation: "readPatientForTicket", method: "GET", bff: new RegExp(`^/api/clinical/triage/consultation-patient/entry/(${UUID})$`), path: m => `/triage/consultation-patients/${m[1]}`, faithful: ok200 },
  { operation: "readEncounterSummary", method: "GET", bff: new RegExp(`^/api/clinical/longitudinal/(${UUID})/(${UUID})/summary$`), path: m => `/clinical/patients/${m[1]}/encounters/${m[2]}/summary`, unwrap: "data", faithful: ok200 },
  // The web route always asks the service for the first 50 notes; a browser request that pages further is not recorded as this call.
  { operation: "listEncounterNotes", method: "GET", bff: new RegExp(`^/api/clinical/longitudinal/(${UUID})/(${UUID})/note-index$`), path: m => `/clinical/patients/${m[1]}/encounters/${m[2]}/note-index?limit=50`, unwrap: "data",
    faithful: (status, body, search) => status === 200 && !/afterId=/.test(search) },
  { operation: "readEncounterNote", method: "GET", bff: new RegExp(`^/api/clinical/longitudinal/(${UUID})/(${UUID})/notes/(${UUID})$`), path: m => `/clinical/patients/${m[1]}/encounters/${m[2]}/notes/${m[3]}`, unwrap: "data", faithful: ok200 },
];
const RECORDED_PREFIXES = ["/api/clinical/", "/api/registry/", "/api/billing-and-cashier/", "/api/privacy/"];   // never the sign-in routes
/** One browser exchange -> {contract: line} or {other: line}. Pure: used by the recorder and by --self-check. */
function translate(x, meta = {}) {
  const base = { method: x.method, status: x.status, responseHeaders: null, via: x.pathname + x.search, ...meta };
  for (const row of CONTRACT_MAP) {
    if (row.method !== x.method) continue;
    const m = row.bff.exec(x.pathname);
    if (!m) continue;
    if (!row.faithful(x.status, x.responseBody, x.search)) return { other: { ...base, path: x.pathname + x.search, requestBody: x.requestBody, responseBody: x.responseBody, operation: row.operation, reason: "the web route answered with its own body or status, not the service's" } };
    let body = x.responseBody;
    if (row.unwrap) {
      if (!body || typeof body !== "object" || !(row.unwrap in body)) return { other: { ...base, path: x.pathname + x.search, requestBody: x.requestBody, responseBody: body, operation: row.operation, reason: "the web route's envelope did not carry `" + row.unwrap + "`" } };
      body = body[row.unwrap];
    }
    return { contract: { ...base, path: PREFIX + row.path(m, x.search), requestBody: row.request ? row.request(x.requestBody) : x.requestBody, responseBody: body, operation: row.operation } };
  }
  return { other: { ...base, path: x.pathname + x.search, requestBody: x.requestBody, responseBody: x.responseBody, reason: "no contract operation is handed through by this web route" } };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------------------------------------------
/** Only a local development host is ever driven: localhost, 127.0.0.1, [::1], or a name ending in .localhost or .test. */
function localDevelopmentHost(url) {
  let u; try { u = new URL(url); } catch { return false; }
  const h = u.hostname.toLowerCase();
  return u.protocol === "https:" && (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost") || h.endsWith(".test"));
}
const uuid = () => crypto.randomUUID();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const codeOf = r => (r && r.json && typeof r.json.code === "string" ? r.json.code : "");
const keyOf = (...p) => { const h = crypto.createHash("sha256").update(p.join("|")).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
class Blocked extends Error {}
/** Bounded wait on a condition: `probe` is asked again every `interval` ms until it returns something truthy. */
async function until(what, probe, { timeout = 30000, interval = 500 } = {}) {
  const end = Date.now() + timeout;
  let last = null;
  for (;;) {
    try { const v = await probe(); if (v) return v; last = null; } catch (e) { if (e instanceof Blocked) throw e; last = e; }
    if (Date.now() >= end) throw new Error(`timed out after ${timeout} ms waiting for: ${what}${last ? " (" + String(last.message).slice(0, 200) + ")" : ""}`);
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}
function must(condition, message) { if (!condition) throw new Error(message); }
function sql(db, q) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${q}"`], { encoding: "utf8", cwd: ROOT }).trim();
}

// --- Staff accounts: read from the stack's own seed handout at run time, kept in memory only -------------------------------------
/** Handout lines are `staffId|personaKey|label|oneTimePassword` (services/staff-signin DemoAccounts). The last line for a persona wins. */
function parseHandout(text) {
  const accounts = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const p = line.trim().split("|");
    if (p.length !== 4 || !/^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(p[0]) || !/^[a-z0-9_-]+$/.test(p[1]) || !p[3]) continue;
    accounts.set(p[1], { staffId: p[0], oneTime: p[3] });
  }
  return accounts;
}
function loadAccounts() {
  const file = process.env.MEDICURIA_T2C_STAFF_ACCOUNTS_FILE;
  const text = file ? fs.readFileSync(file, "utf8")
    : execFileSync("docker", [...COMPOSE_SIGNIN, "run", "--rm", "-T", "staff-signin-handout"], { encoding: "utf8", cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  return parseHandout(text);
}
/** The password this journey gives an account: derived from its one-time password, so a second run on the same stack can sign in again without anything being stored. */
function chosenPassword(oneTime) { return "T2c-" + crypto.createHmac("sha256", oneTime).update("medicuria t2c password").digest("hex").slice(0, 24); }
/** services/staff-signin PinPolicy: digits only, exact length, not one digit repeated, not a rising or falling run, no overlap with the staff ID's digits. */
function pinAllowed(pin, staffId, length) {
  if (!new RegExp(`^[0-9]{${length}}$`).test(pin)) return false;
  const step = d => [...pin].every((c, i) => i === 0 || (Number(pin[i - 1]) + d) % 10 === Number(c));
  if (step(0) || step(1) || step(9)) return false;
  const id = staffId.replace(/[^0-9]/g, "");
  return !(id && (id.includes(pin) || pin.includes(id.slice(0, Math.min(6, id.length)))));
}
function chosenPin(oneTime, staffId, length) {
  for (let i = 0; i < 1000; i++) {
    const digits = [...crypto.createHmac("sha256", oneTime).update("medicuria t2c pin " + i).digest()].map(b => b % 10).join("").slice(0, length);
    if (pinAllowed(digits, staffId, length)) return digits;
  }
  throw new Error("no PIN satisfying the policy was found");
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Self-check: no browser and no stack. Proves the guard, the tables and the helpers of this file, and that the record this file
// writes is read by tools/validate_recorded_http.py.
// ---------------------------------------------------------------------------------------------------------------------------------
function selfCheck() {
  const assert = require("node:assert/strict");
  for (const good of ["https://web-synthetic.test:13443", "https://localhost:3000", "https://127.0.0.1", "https://[::1]:8443", "https://app.localhost"]) assert.equal(localDevelopmentHost(good), true, good);
  for (const bad of ["https://app.medicuria.com", "https://medicuria.hospital:13443", "http://web-synthetic.test", "https://test", "https://web-synthetic.test.example.com", "nonsense"]) assert.equal(localDevelopmentHost(bad), false, bad);
  for (const [key, s] of Object.entries(SELECTORS)) {
    assert.ok(s.owner && fs.existsSync(path.join(ROOT, s.owner)), `${key}: owning file ${s.owner} exists`);
    assert.ok(s.css || (s.role && s.name) || s.text, `${key}: has a way to find the element`);
    for (const pattern of [s.name, s.text]) if (pattern) assert.ok(pattern instanceof RegExp, `${key}: pattern`);
  }
  const P = "11111111-1111-4111-8111-111111111111", C = "22222222-2222-4222-8222-222222222222", E = "33333333-3333-4333-8333-333333333333", Q = "44444444-4444-4444-8444-444444444444", K = "55555555-5555-4555-8555-555555555555";
  const lines = [];
  const take = (x, want, operation) => {
    const t = translate({ search: "", requestBody: null, ...x });
    assert.equal(Object.keys(t)[0], want, `${x.method} ${x.pathname} ${x.status} is recorded as ${want}`);
    if (operation) assert.equal(t[want].operation, operation);
    if (t.contract) lines.push(t.contract);
    return t[want];
  };
  const action = take({ method: "POST", pathname: `/api/clinical/triage/consultation/queue/${Q}`, status: 200, requestBody: { action: "CALL", expectedRevision: 1, commandId: K }, responseBody: { entryId: Q, state: "CALLED", revision: 2, encounterId: null, replay: false } }, "contract", "actOnConsultationTicket");
  assert.equal(action.path, `/api/v1/triage/consultation-queue/${Q}`);
  take({ method: "POST", pathname: `/api/clinical/triage/consultation/queue/${Q}`, status: 409, requestBody: { action: "CALL", expectedRevision: 1, commandId: K }, responseBody: { status: 409, code: "stale_revision" } }, "contract", "actOnConsultationTicket");
  take({ method: "POST", pathname: `/api/clinical/triage/consultation/queue/${Q}`, status: 404, requestBody: { action: "START", expectedRevision: 1, commandId: K }, responseBody: { status: 404, code: "not_found" } }, "other", "actOnConsultationTicket");
  const list = take({ method: "GET", pathname: "/api/clinical/triage/consultation/queue", search: "?scope=mine-in-consultation", status: 200, responseBody: { entries: [], assignedPoints: 1, hidden: 0, truncated: false } }, "contract", "listConsultationQueue");
  assert.equal(list.path, "/api/v1/triage/consultation-queue?scope=mine-in-consultation");
  const command = take({ method: "POST", pathname: `/api/clinical/triage/commands/${P}/${C}`, status: 200, requestBody: { screen: "M03-S01", commandId: K, expectedRevision: 1, action: "FIRST_LOOK", text: "NO_EMERGENCY_SIGNS" }, responseBody: { revision: 2, replay: false, eventDigest: "a".repeat(64) } }, "contract", "sendTriageCommand");
  assert.equal("screen" in command.requestBody, false, "the web route's `screen` member is not part of the recorded request");
  assert.equal(command.path, `/api/v1/triage/patients/${P}/cases/${C}/commands`);
  take({ method: "POST", pathname: `/api/clinical/triage/commands/${P}/${C}`, status: 409, requestBody: { screen: "M03-S01", commandId: K, expectedRevision: 3, action: "QUEUE_CALL" }, responseBody: { status: 409, code: "payment_not_cleared" } }, "contract", "sendTriageCommand");
  take({ method: "POST", pathname: `/api/clinical/triage/commands/${P}/${C}`, status: 409, requestBody: {}, responseBody: { status: 409, code: "state_conflict" } }, "other", "sendTriageCommand");
  take({ method: "GET", pathname: `/api/clinical/longitudinal/${P}/${E}/summary`, status: 200, responseBody: { resource: "summary", patientId: P } }, "other", "readEncounterSummary");
  const notes = take({ method: "GET", pathname: `/api/clinical/longitudinal/${P}/${E}/note-index`, status: 200, responseBody: { resource: "note-index", data: { notes: [], nextId: null } } }, "contract", "listEncounterNotes");
  assert.deepEqual(notes.responseBody, { notes: [], nextId: null });
  assert.equal(notes.path, `/api/v1/clinical/patients/${P}/encounters/${E}/note-index?limit=50`);
  take({ method: "POST", pathname: "/api/clinical/triage/intake", status: 200, requestBody: { caseId: C, commandId: K, patientId: P }, responseBody: { caseId: C, replay: false } }, "other");
  take({ method: "GET", pathname: `/api/registry/proxy/read/${P}`, status: 200, responseBody: { patientId: P } }, "other");
  const accounts = parseHandout("# header\nDEMO-000123-7|triagenurse|SYNTHETIC nurse|one-time-A\nbroken line\nDEMO-000124-5|clinician|SYNTHETIC doctor|one-time-B\nDEMO-000999-1|triagenurse|SYNTHETIC nurse|one-time-C\n");
  assert.equal(accounts.size, 2);
  assert.equal(accounts.get("triagenurse").staffId, "DEMO-000999-1", "the last handout line for a persona wins");
  for (const length of [6, 7, 8]) {
    const pin = chosenPin("one-time-A", "DEMO-000123-7", length);
    assert.equal(pinAllowed(pin, "DEMO-000123-7", length), true);
    assert.equal(pin, chosenPin("one-time-A", "DEMO-000123-7", length), "the PIN is derived, not random");
  }
  for (const weak of ["111111", "123456", "987654", "890123", "000123", "12345a", "12345"]) assert.equal(pinAllowed(weak, "DEMO-000123-7", 6), false, weak);
  assert.ok(chosenPassword("one-time-A").length >= 8 && chosenPassword("one-time-A") !== "one-time-A" && chosenPassword("one-time-A") !== chosenPassword("one-time-B"));
  // The record format is the validator's: the lines made above are accepted against the contract.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "t2c-self-check-"));
  try {
    const file = path.join(dir, "http-contract.jsonl");
    fs.writeFileSync(file, lines.map(l => JSON.stringify(l)).join("\n") + "\n");
    const v = runValidator(file);
    assert.equal(v.status, 0, "validate_recorded_http.py accepts the recorded lines:\n" + v.output.slice(0, 1500));
    // And a line that breaks the contract is refused: the check has teeth.
    const bad = path.join(dir, "http-bad.jsonl");
    fs.writeFileSync(bad, JSON.stringify({ ...lines[0], responseBody: { ...lines[0].responseBody, state: "NOT_A_STATE" } }) + "\n");
    assert.equal(runValidator(bad).status, 1, "validate_recorded_http.py refuses an answer that is not in the contract");
    console.log(`self-check: ${lines.length} recorded lines accepted by tools/validate_recorded_http.py; a line with an undocumented state is refused`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log(`self-check: host guard, ${Object.keys(SELECTORS).length} selectors (every owning file exists), ${CONTRACT_MAP.length} contract routes, handout parser, password and PIN rules: OK`);
}
function runValidator(file) {
  const candidates = process.env.PYTHON ? [process.env.PYTHON] : ["python", "python3"];
  for (const python of candidates) {
    const r = spawnSync(python, [VALIDATOR, CONTRACT, file], { encoding: "utf8", cwd: ROOT });
    if (r.error && r.error.code === "ENOENT") continue;
    return { status: r.status === null ? 2 : r.status, output: String(r.stdout || "") + String(r.stderr || "") };
  }
  return { status: 2, output: "python was not found (set PYTHON)" };
}
if (process.argv.includes("--self-check")) { selfCheck(); return; }

// ---------------------------------------------------------------------------------------------------------------------------------
// The journey
// ---------------------------------------------------------------------------------------------------------------------------------
if (!localDevelopmentHost(WEB)) { console.error(`REFUSED: ${WEB} is not a local development host. This journey only runs against the synthetic stack.`); process.exit(2); }
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const results = [], observations = {}, denials = {}, signIns = {}, pending = [];
const current = { step: "setup" };
let broken = false, browser = null, accounts = new Map();
const sessions = new Map();   // persona -> {persona, ctx, page}
const RECORD = { contract: path.join(OUT, "http-contract.jsonl"), other: path.join(OUT, "http-other.jsonl") };
const counts = { contract: 0, other: 0, unread: 0 };

function attachRecorder(ctx, persona) {
  ctx.on("response", response => {
    let u; try { u = new URL(response.url()); } catch { return; }
    if (u.origin !== WEB || !RECORDED_PREFIXES.some(p => u.pathname.startsWith(p))) return;
    const request = response.request(), at = current.step;
    pending.push((async () => {
      let responseBody = null, requestBody = null, unread = false;
      // A page that moves on drops the answers it was still waiting for: the browser then has no body to give. That is not an empty answer.
      try { const text = await response.text(); try { responseBody = JSON.parse(text); } catch { responseBody = text.slice(0, 2000); } } catch { unread = true; }
      const sent = request.postData();
      if (sent) { try { requestBody = JSON.parse(sent); } catch { requestBody = sent.slice(0, 2000); } }
      if (unread) {
        // Kept apart from the contract evidence: only an answer that was read in full is checked against the contract.
        fs.appendFileSync(RECORD.other, JSON.stringify({ persona, step: at, method: request.method(), path: u.pathname + u.search, status: response.status(), requestBody, responseBody: null, reason: "the page moved on before this answer was read; the browser kept no body" }) + "\n");
        counts.other++; counts.unread++;
        return;
      }
      const t = translate({ method: request.method(), pathname: u.pathname, search: u.search, status: response.status(), requestBody, responseBody }, { persona, step: at });
      const kind = t.contract ? "contract" : "other";
      fs.appendFileSync(RECORD[kind], JSON.stringify(t[kind]) + "\n");
      counts[kind]++;
    })().catch(() => {}));
  });
}
/** What went wrong on a page lately (script errors, console errors, failed requests, refused pages), told with a failed step. */
const trouble = new WeakMap();
/** Requests a page has sent that have not finished yet, with when they were sent: told with a failed step, because a browser sends at most six
 *  requests at a time to one site and a seventh (a sign-out, say) waits until one of them ends. */
const inFlight = new WeakMap();
function watch(page, persona) {
  const open = new Map();
  inFlight.set(page, open);
  // A new document ends what the one before it had asked, and the browser reports neither an end nor a failure for all of it (run job 51438672271:
  // two bed reads of an earlier page were told as open for 40 s). They are taken off once the new document is there.
  let left = 0;
  page.on("request", r => { const at = Date.now(); if (r.isNavigationRequest() && r.frame() === page.mainFrame()) left = at; open.set(r, at); });
  page.on("domcontentloaded", () => { for (const [r, at] of open) if (at < left) open.delete(r); });
  page.on("requestfinished", r => open.delete(r));
  const notes = [], add = s => { notes.push(s); if (notes.length > 30) notes.shift(); };
  const short = u => { try { const x = new URL(u); return x.pathname + (x.search ? "?…" : ""); } catch { return String(u).slice(0, 80); } };
  trouble.set(page, notes);
  page.on("pageerror", e => { add("script error: " + String(e).slice(0, 200)); console.log(`[${persona}] pageerror: ${String(e).slice(0, 200)}`); });
  page.on("console", m => { if (m.type() === "error") add("console error: " + m.text().slice(0, 200)); });
  page.on("requestfailed", r => { open.delete(r); add(`request failed: ${r.method()} ${short(r.url())} ${(r.failure() || {}).errorText || ""}`); });
  page.on("response", r => { if (r.status() >= 400 && (r.status() >= 500 || !new URL(r.url()).pathname.startsWith("/api/"))) add(`${r.status()} ${r.request().method()} ${short(r.url())}`); });
}
const whereAndWhy = page => {
  if (!page || page.isClosed()) return "";
  const notes = trouble.get(page) || [];
  let at = ""; try { const u = new URL(page.url()); at = u.pathname; } catch { /* no address */ }
  const now = Date.now(), open = [...(inFlight.get(page) || new Map())].filter(([r]) => !r.url().startsWith("data:"))
    .map(([r, t]) => `${r.method()} ${(() => { try { return new URL(r.url()).pathname; } catch { return r.url().slice(0, 80); } })()} ${Math.round((now - t) / 1000)}s`);
  return ` | page at ${at}${open.length ? ` | ${open.length} request(s) still open: ${open.slice(0, 8).join(", ")}` : ""}${notes.length ? " | " + notes.slice(-6).join(" ; ") : " | no script error, console error or failed request seen"}`;
};
const shot = (page, name) => page && !page.isClosed() ? page.screenshot({ path: path.join(OUT, screenEvidenceName(`t2c-${name}.png`)), fullPage: true }).catch(() => {}) : null;
async function step(id, title, pageOf, run, { independent = false } = {}) {
  current.step = id;
  if (broken && !independent) { results.push({ id, title, status: "NOT_RUN", detail: "an earlier step failed" }); console.log(`${id} NOT_RUN ${title}`); return; }
  try {
    const detail = await run();
    results.push({ id, title, status: "PASS", detail: detail || "" });
    console.log(`${id} PASS ${title}${detail ? " - " + detail : ""}`);
  } catch (e) {
    if (!independent) broken = true;
    const told = String((e && e.message) || e).slice(0, 900) + (e instanceof Blocked ? "" : whereAndWhy(pageOf && pageOf()).slice(0, 1400));
    results.push({ id, title, status: e instanceof Blocked ? "BLOCKED" : "FAIL", detail: told });
    console.log(`${id} ${e instanceof Blocked ? "BLOCKED" : "FAIL"} ${title} - ${told}`);
  } finally { await shot(pageOf && pageOf(), id); }
}
/** A soft observation is reported; it fails the journey only with MEDICURIA_T2C_STRICT=1. */
/** The patient's name where staff can see it. Hidden text (screen-reader announcements) carries the name too and does not count. */
function seenName(page, name) {
  return page.getByText(new RegExp(escapeRe(name))).locator("visible=true").first().waitFor({ state: "visible", timeout: 20000 });
}
function observe(name, value, note) {
  observations[name] = { value, note };
  if (STRICT && value === false) throw new Error(`strict: ${name}: ${note}`);
}

/** Calls one of the web app's own routes from the signed-in page, as the screens do (same origin, session cookie, CSRF header). A string body is sent as it is. */
async function api(page, method, url, body, extra = {}) {
  return page.evaluate(async ([m, u, b, x]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const headers = { accept: "application/json", ...x };
    let payload;
    if (m !== "GET") {
      payload = typeof b === "string" ? b : JSON.stringify(b ?? {});
      let id = null; try { id = JSON.parse(payload).commandId || null; } catch { id = null; }
      Object.assign(headers, { "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": x["Idempotency-Key"] || id || crypto.randomUUID() });
    }
    const r = await fetch(u, { method: m, headers, body: payload, cache: "no-store" });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { json = null; }
    return { status: r.status, json };
  }, [method, url, body ?? null, extra]);
}
async function get(page, url, what) {
  const r = await api(page, "GET", url);
  must(r.status === 200, `${what}: GET ${url.replace(new RegExp(UUID, "g"), "{id}")} answered ${r.status} ${codeOf(r)}`);
  return r.json;
}

// --- Sign-in through the platform's staff sign-in form -----------------------------------------------------------------------------
const hasSession = async ctx => (await ctx.cookies(WEB)).some(c => c.name === SESSION_COOKIE && c.value);
function account(persona) {
  const a = accounts.get(persona);
  if (!a) throw new Blocked(`the staff sign-in seed's handout holds no account for "${persona}" (deploy/synthetic/compose.staff-signin.yaml, service staff-signin-seed)`);
  return a;
}
async function openSignInForm(page) {
  await page.goto(WEB + "/login", { waitUntil: "domcontentloaded" });
  await Promise.all([page.waitForURL(u => u.pathname === SIGNIN_BASE + "/start", { timeout: 30000 }), el(page, "loginStaff").click()]);
  await el(page, "signinStaffId").waitFor({ state: "visible", timeout: 15000 });
}
/** Types the staff ID and the secret into the form and returns the HTTP status of the answer. A 429 (too many tries from this address) is waited out. */
async function submitSignIn(page, staffId, secret, info) {
  return until("the sign-in service to take another attempt from this address", async () => {
    await openSignInForm(page);
    await el(page, "signinStaffId").fill(staffId);
    if (!(await el(page, "signinMethodPassword").isChecked())) await el(page, "signinMethodPassword").check({ force: true });
    await el(page, "signinSecret").fill(secret);
    const [answer] = await Promise.all([
      page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname === SIGNIN_BASE + "/signin", { timeout: 30000 }),
      el(page, "signinSubmit").click()]);
    if (answer.status() === 429) { info.waitedForAttemptLimit = true; return null; }
    return { status: answer.status() };
  }, { timeout: 150000, interval: 5000 });
}
async function staffSignIn(ctx, page, persona) {
  const a = account(persona), info = { persona, firstUse: false, oneTimePasswordRefused: false, waitedForAttemptLimit: false };
  let r = await submitSignIn(page, a.staffId, a.oneTime, info);
  if (r.status === 200) {
    // First use: the one-time password is right, and nothing is granted until the member of staff has set a password and a PIN.
    await el(page, "firstUseHeading").waitFor({ state: "visible", timeout: 15000 });
    must(!(await hasSession(ctx)), `${persona}: a session exists before the first-use password and PIN were set`);
    const length = Number(await el(page, "firstUseNewPin").getAttribute("maxlength")) || 6;
    const password = chosenPassword(a.oneTime), pin = chosenPin(a.oneTime, a.staffId, length);
    await el(page, "firstUseCurrent").fill(a.oneTime);
    await el(page, "firstUseNewPassword").fill(password);
    await el(page, "firstUseNewPassword2").fill(password);
    await el(page, "firstUseNewPin").fill(pin);
    await el(page, "firstUseNewPin2").fill(pin);
    const [saved] = await Promise.all([
      page.waitForResponse(x => x.request().method() === "POST" && new URL(x.url()).pathname === SIGNIN_BASE + "/signin/first", { timeout: 30000 }),
      el(page, "firstUseSubmit").click()]);
    must(saved.status() === 303, `${persona}: setting the first password and PIN answered ${saved.status()}`);
    info.firstUse = true;
  } else if (r.status === 401) {
    // Not first use any more: the one-time password is refused and the password this journey set earlier is the one that works.
    info.oneTimePasswordRefused = true;
    await el(page, "signinRefused").first().waitFor({ state: "visible", timeout: 15000 });
    r = await submitSignIn(page, a.staffId, chosenPassword(a.oneTime), info);
    must(r.status === 303, `${persona}: sign-in answered ${r.status} for the password this journey sets (was the account changed by something else? start a fresh stack)`);
  } else must(r.status === 303, `${persona}: sign-in answered ${r.status}`);
  await page.waitForURL(u => u.pathname.startsWith("/workforce"), { timeout: 45000 }).catch(() => { throw new Error(`${persona}: sign-in did not reach the workforce area (stopped at ${new URL(page.url()).pathname})`); });
  await page.waitForLoadState("domcontentloaded");
  must(await hasSession(ctx), `${persona}: no session after sign-in`);
  return info;
}
/** Fallback only (MEDICURIA_T2C_SIGNIN=persona): the issuer's persona button. Not a proof of sign-in. */
async function personaSignIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ state: "attached", timeout: 10000 });
  if (!(await button.isVisible())) await page.locator("details").filter({ has: button }).locator("summary").click();
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce"), { timeout: 45000 }), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  return { persona, fallback: true };
}
async function signInInto(ctx, page, persona) {
  const info = PERSONA_FALLBACK ? await personaSignIn(page, persona) : await staffSignIn(ctx, page, persona);
  (signIns[persona] ||= []).push(info);
  return info;
}
/** The persona's signed-in desktop page (1280 wide, English), opened on first use. */
async function as(persona) {
  if (sessions.has(persona)) return sessions.get(persona);
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA", viewport: { width: 1280, height: 900 } });
  attachRecorder(ctx, persona);
  const page = await ctx.newPage();
  watch(page, persona);
  const session = { persona, ctx, page };
  sessions.set(persona, session);
  await signInInto(ctx, page, persona);
  return session;
}
// The drawn bars have no EN/FR buttons in the header: the language is chosen in the bar's language menu or the profile menu.
async function ensureLang(page, lang) {
  await setShellLanguage(page, lang);
}
const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** The control is shown inside the window once scrolled to: not clipped at either side, not covered. */
async function reachable(locator, what) {
  await locator.waitFor({ state: "visible", timeout: 20000 });
  // Panels above the control can still be loading and push it down after the scroll, so scroll and look again for up to 10 s.
  // The control passes once it is fully inside the window and is what a tap at its centre would reach.
  let seen = null;
  for (const until = Date.now() + 10000; ;) {
    await locator.scrollIntoViewIfNeeded();
    seen = await locator.evaluate(e => {
      const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const inside = r.width > 0 && r.height > 0 && r.left >= 0 && r.right <= window.innerWidth + 0.5 && r.top >= 0 && r.bottom <= window.innerHeight + 0.5;
      const reached = !!hit && (hit === e || e.contains(hit));
      const box = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} in ${window.innerWidth}x${window.innerHeight}`;
      const cover = hit ? `${hit.tagName.toLowerCase()}${hit.id ? "#" + hit.id : ""}${typeof hit.className === "string" && hit.className ? "." + hit.className.split(/\s+/)[0] : ""}` : "nothing";
      return { okay: inside && reached, why: !inside ? `outside the window (${box})` : `covered by ${cover} (${box})` };
    });
    if (seen.okay || Date.now() > until) break;
    await new Promise(r => setTimeout(r, 500));
  }
  must(seen.okay, `${what}: the control is ${seen.why}`);
}

// --- Triage through the web app's own routes, as the nurse ------------------------------------------------------------------------
const SCREEN_OF = { FIRST_LOOK: "M03-S01", QUEUE_ENQUEUE: "M03-S01", PAYMENT_CHECK: "M03-S01", QUEUE_CALL: "M03-S01", ASSESSMENT_BEGIN: "M03-S03", ASSESSMENT_NARRATIVE: "M03-S03", OBSERVATION_RECORD: "M03-S03", ASSESSMENT_ATTEST: "M03-S03" };
const readCase = async (page, p, c) => (await get(page, `/api/clinical/triage/${p}/${c}`, "read the triage case")).case;
async function triage(page, patient, action, extra = {}, expect = [200]) {
  const revision = (await readCase(page, patient.id, patient.caseId)).revision;
  const r = await api(page, "POST", `/api/clinical/triage/commands/${patient.id}/${patient.caseId}`, { screen: SCREEN_OF[action], commandId: uuid(), expectedRevision: revision, action, ...extra });
  must(expect.includes(r.status), `${patient.label}: ${action} answered ${r.status} ${codeOf(r)} (expected ${expect.join(" or ")})`);
  return r;
}
const VITALS = [["BODY_TEMPERATURE", "°C", "38.9"], ["HEART_RATE", "/min", "118"], ["BP_SYSTOLIC", "mmHg", "96"], ["BP_DIASTOLIC", "mmHg", "60"], ["RESPIRATORY_RATE", "/min", "24"]];
async function assess(page, patient) {
  await triage(page, patient, "ASSESSMENT_BEGIN");
  await triage(page, patient, "ASSESSMENT_NARRATIVE", { text: `Presenting complaint (SYNTHETIC): ${patient.label}` });
  for (const [code, unit, value] of VITALS) await triage(page, patient, "OBSERVATION_RECORD", { observation: { id: uuid(), code, value, unit, takenAt: new Date().toISOString() } });
}
const queueOf = async (page, query = "") => (await get(page, "/api/clinical/triage/consultation/queue" + query, "read the consultation queue")).entries;
const ticketsOf = (entries, patientId) => entries.filter(e => e.patientId === patientId);
const act = (page, entry, action, extra = {}) => api(page, "POST", `/api/clinical/triage/consultation/queue/${entry.entryId}`, { action, expectedRevision: entry.revision, commandId: uuid(), ...extra });

// --- Billing: the registration payment of one triage visit, as deploy/synthetic/e2e/seed-demo-registration-payments.mjs does it -----
async function payRegistration(cashier, billing, patient) {
  const BASE = "/api/billing-and-cashier/proxy/";
  const post = async (who, name, route, body) => {
    const r = await api(who.page, "POST", BASE + route, body, { "Idempotency-Key": keyOf("t2c", name, who.persona, patient.caseId) });
    must(r.status >= 200 && r.status < 300, `payment, ${name} as ${who.persona}: answered ${r.status} ${codeOf(r)}`);
    return r.json;
  };
  const open = await get(cashier.page, BASE + "shifts?status=OPEN", "cashier's open shift");
  if (!Array.isArray(open) || !open.length) await post(cashier, "shift", "shifts", { currency: "XAF", openingFloatMinor: 0 });
  // The arrival's consultation fee (V486): the capture worker charges it on the visit's own account through the seeded TRIAGE_ARRIVAL/ARRIVAL
  // mapping and drafts its invoice; the cashier takes it from the consultation-fee list in one intent (issue + payment), as at the desk.
  let fee = null;
  for (let i = 0; i < 60 && !fee; i++) {
    // A gateway answer (502/503/504) while the fresh stack is still busy is retried inside the same bounded wait; any other status still fails.
    const raw = await api(cashier.page, "GET", BASE + "worklists/consultation-fees?view=PENDING&limit=200");
    if ([502, 503, 504].includes(raw.status)) { await new Promise(r => setTimeout(r, 1000)); continue; }
    must(raw.status === 200, `consultation fee list: GET ${BASE}worklists/consultation-fees answered ${raw.status} ${codeOf(raw)}`);
    const list = raw.json;
    const row = (list.items || []).find(x => x.visitRef === patient.caseId);
    must(!row || row.state !== "NOT_CONFIGURED", `the consultation fee of ${patient.label} is NOT_CONFIGURED (${row?.reason}): the seed did not map TRIAGE_ARRIVAL/ARRIVAL`);
    if (row?.state === "AWAITING_PAYMENT" && row.collectable) fee = row;
    else await new Promise(r => setTimeout(r, 1000));
  }
  must(fee, `the consultation fee of ${patient.label} never reached AWAITING_PAYMENT`);
  await post(cashier, "collect", `consultation-fees/${patient.caseId}/collect`, { tenderCode: "CASH", amountMinor: fee.amountDueMinor, receivedMinor: fee.amountDueMinor, businessKey: "T2C-" + patient.caseId });
  void billing;
  return fee.amountDueMinor;
}

// --- Consent: the seeded patient's care directive through the real create / verify / activate routes, three different people ------
async function ensureDirective(patientId) {
  if (sql("privacy_synthetic_test", `SELECT count(*) FROM medicuria_privacy.directives WHERE status='ACTIVE' AND subject_ref='${patientId}' AND purpose='SYNTHETIC_E2E_CARE'`) !== "0") return "already active";
  const evidenceId = sql("privacy_synthetic_test", `SELECT proof_id FROM medicuria_privacy.authority_evidence WHERE subject_ref='${patientId}' AND purpose='SYNTHETIC_E2E_CARE' ORDER BY created_at ASC LIMIT 1`);
  must(IS_UUID.test(evidenceId), "the stack holds no consent evidence for the chart patient");
  const answer = (name, r, want) => { must(r.status === want, `consent directive, ${name}: answered ${r.status} ${codeOf(r)}`); return r.json; };
  const d = answer("create", await api((await as("directivemaker")).page, "POST", "/api/privacy/proxy/directives", { subjectRef: patientId, purpose: "SYNTHETIC_E2E_CARE", recipient: "SYNTHETIC_CARE_TEAM", operation: "READ", effectiveAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }), 201);
  const v = answer("verify", await api((await as("directivechecker")).page, "POST", `/api/privacy/proxy/directives/${d.id}/verify`, { expectedVersion: d.version, evidenceId }), 200);
  answer("activate", await api((await as("directiveactivator")).page, "POST", `/api/privacy/proxy/directives/${d.id}/activate`, { expectedVersion: v.version }), 200);
  return "activated";
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of Object.values(RECORD)) fs.writeFileSync(f, "");
  const run = crypto.randomBytes(3).toString("hex");
  // A: the patient who goes all the way. B: routine, not paid. C: emergency. D: left unsigned for the phone and desktop views of step 10.
  const A = { label: "A (routine, paid)" }, B = { label: "B (routine, not paid)", name: `T2C Bravo ${run}` }, C = { label: "C (emergency)", name: `T2C Charlie ${run}` }, D = { label: "D (unsigned)", name: `T2C Delta ${run}` };
  const point = {};   // key of POINTS -> ConsultationPoint
  const ui = { entered: { systolic: "128", diastolic: "82", heartRate: "88", respRate: "18", spo2: "97", temperature: "37.4" }, sent: [], attest: null, start: null, entryA: null, encounterA: null, note: null };
  let nurse, doctor;

  try {
    if (!PERSONA_FALLBACK) accounts = loadAccounts();
    browser = await chromium.launch({ headless: true, executablePath: CHROME,
      args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });

    // ---- Sign-in proof, part 1: a wrong password is refused and no session exists; the right one then works ------------------------
    await step("00-sign-in", "Staff sign-in form: wrong password refused, no session; first use sets password and PIN", () => sessions.get(NURSE)?.page, async () => {
      if (PERSONA_FALLBACK) { nurse = await as(NURSE); observations.signInProof = { value: false, note: "MEDICURIA_T2C_SIGNIN=persona: the staff sign-in form was not used; sign-in proof NOT DONE" }; return "persona fallback: sign-in proof NOT DONE"; }
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA", viewport: { width: 1280, height: 900 } });
      attachRecorder(ctx, NURSE);
      const page = await ctx.newPage();
      watch(page, NURSE);
      sessions.set(NURSE, nurse = { persona: NURSE, ctx, page });
      await until("the staff sign-in form behind the web host", async () => { await openSignInForm(page); return true; }, { timeout: 180000, interval: 3000 });
      const info = { persona: NURSE, wrongPassword: true };
      const refused = await submitSignIn(page, account(NURSE).staffId, "wrong-" + crypto.randomBytes(9).toString("base64url"), info);
      must(refused.status === 401, `a wrong password answered ${refused.status}, expected 401`);
      await el(page, "signinRefused").first().waitFor({ state: "visible", timeout: 15000 });
      await el(page, "signinStaffId").waitFor({ state: "visible", timeout: 15000 });
      must(!(await hasSession(ctx)), "a session exists after a wrong password");
      await shot(page, "00-wrong-password-refused");
      await page.goto(WEB + ROUTES.triageQueue, { waitUntil: "domcontentloaded" });
      must(new URL(page.url()).pathname === "/login", `without a session the triage queue page opened ${new URL(page.url()).pathname} instead of the login page`);
      const unauth = await api(page, "GET", "/api/clinical/triage/facility-queue?view=FACILITY_QUEUE");
      must(unauth.status === 401, `without a session the triage queue API answered ${unauth.status}, expected 401`);
      const first = await signInInto(ctx, page, NURSE);
      if (FRESH) must(first.firstUse, "fresh stack: the nurse's account was not in first use");
      return `wrong password 401 with the refusal shown, no session, queue page -> /login, API 401; then ${first.firstUse ? "first use: own password and PIN set, session only after" : "returning account: one-time password refused, own password accepted"}`;
    });

    // ---- Step 1 ------------------------------------------------------------------------------------------------------------------------
    await step("01-register-pay-hold-bypass", "Registrar registers; routine payment cleared by the cashier; unpaid patient HELD; emergency bypass", () => nurse?.page, async () => {
      const registrar = await as("registrar");
      doctor = await as("clinician");
      const stations = (await get(nurse.page, "/api/clinical/triage/stations", "triage stations")).stations || [];
      const station = stations.find(s => s.active)?.id;
      if (!station) throw new Blocked("the stack has no active triage station (MEDICURIA_M03_TRIAGE_STATIONS)");
      const points = (await get(nurse.page, "/api/clinical/triage/consultation/points", "consultation points")).points;
      for (const [k, code] of Object.entries(POINTS)) { point[k] = points.find(p => p.code === code && p.active); if (!point[k]) throw new Blocked(`consultation point ${code} is missing: run deploy/synthetic/e2e/seed-demo-consultation-points.mjs`); }
      const mine = (await get(doctor.page, "/api/clinical/triage/consultation/points", "the doctor's consultation points")).points.filter(p => p.mine).map(p => p.code);
      must(mine.includes(POINTS.general) && mine.includes(POINTS.emergency) && !mine.includes(POINTS.other), `the doctor's points are ${JSON.stringify(mine)}, expected ${POINTS.general} and ${POINTS.emergency} only`);

      // The chart patient: the stack's seeded, consent-bearing patient (see the header).
      A.id = process.env.MEDICURIA_T2C_CHART_PATIENT_ID || sql("privacy_synthetic_test", "SELECT subject_ref FROM medicuria_privacy.authority_evidence WHERE purpose='SYNTHETIC_E2E_CARE' ORDER BY created_at ASC LIMIT 1");
      must(IS_UUID.test(A.id), "no seeded consent-bearing patient was found");
      A.name = (await get(nurse.page, `/api/registry/proxy/read/${A.id}`, "the seeded patient's identity")).legalName;
      const open = (await get(nurse.page, "/api/clinical/triage/facility-queue?view=FACILITY_QUEUE", "triage queue")).items.filter(i => i.patientId === A.id);
      if (open.length) throw new Blocked("the seeded patient already has an open triage case from an earlier run: start a fresh stack");
      for (const e of ticketsOf([...(await queueOf(doctor.page)), ...(await queueOf(doctor.page, "?scope=mine-in-consultation"))], A.id)) {
        const r = await act(doctor.page, e, e.state === "IN_CONSULTATION" ? "COMPLETE" : "REMOVE", e.state === "IN_CONSULTATION" ? {} : { reason: "T2C journey: leftover ticket from an earlier run" });
        must(r.status === 200, `could not clear a leftover ticket of the seeded patient (${r.status} ${codeOf(r)}): start a fresh stack`);
      }
      const consent = await ensureDirective(A.id);

      // The registrar registers three NEW patients and records the arrival of all four.
      for (const p of [B, C, D]) {
        const r = await api(registrar.page, "POST", "/api/registry/proxy/register", { commandId: uuid(), legalName: p.name, dateOfBirth: "1990-01-01", estimatedAgeYears: null, birthInformation: "KNOWN", language: "en", administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE" });
        must(r.status === 201 && IS_UUID.test(r.json?.patientId || ""), `registering ${p.label} answered ${r.status} ${codeOf(r)}`);
        p.id = r.json.patientId;
      }
      await registrar.page.reload({ waitUntil: "domcontentloaded" });
      for (const p of [B, C, D]) must((await get(registrar.page, `/api/registry/proxy/read/${p.id}`, `read back ${p.label}`)).legalName === p.name, `${p.label}: the stored name differs after reload`);
      for (const p of [A, B, C, D]) {
        p.caseId = uuid();
        const r = await api(registrar.page, "POST", "/api/clinical/triage/intake", { caseId: p.caseId, commandId: uuid(), patientId: p.id });
        must(r.status === 200 && r.json?.caseId === p.caseId, `arrival of ${p.label} answered ${r.status} ${codeOf(r)}`);
      }

      // Routine patients: first look, queue, payment check. Neither is paid yet, so the routine call is refused for B.
      for (const p of [A, B]) { await triage(nurse.page, p, "FIRST_LOOK", { text: "NO_EMERGENCY_SIGNS" }); await triage(nurse.page, p, "QUEUE_ENQUEUE", { reference: station }); await triage(nurse.page, p, "PAYMENT_CHECK"); }
      const refusedCall = await triage(nurse.page, B, "QUEUE_CALL", {}, [409]);
      // When the fee was not priced, say why (the pricing worker's own reason and times), so a failure names its cause instead of only its code.
      const feeWhy = codeOf(refusedCall) === "consultation_fee_not_configured" ? (() => {
        try { return " | fee item: " + sql("operations_synthetic_test", `SELECT string_agg(concat_ws(' ',status,reason,'occurred',occurred_at,'tried',tried_at,'now',clock_timestamp()),' ; ') FROM medicuria_operations.m19_billable_items WHERE patient_ref='${B.id}'`); }
        catch (e) { return " | fee item unreadable: " + String(e.message || e).slice(0, 200); }
      })() : "";
      must(codeOf(refusedCall) === "payment_not_cleared", `the routine call of the unpaid patient was refused with "${codeOf(refusedCall)}", expected payment_not_cleared${feeWhy}`);
      // A pays at the cashier; the nurse's next payment check sees it and the call goes through.
      const paid = await payRegistration(await as("cashier"), await as("billing"), A);
      await triage(nurse.page, A, "PAYMENT_CHECK");
      const rowA = (await get(nurse.page, "/api/clinical/triage/facility-queue?view=FACILITY_QUEUE", "triage queue")).items.find(i => i.caseId === A.caseId);
      must(rowA && ["PAID", "INSURED", "EXEMPT"].includes(rowA.paymentState), `after the cashier's payment the triage queue shows payment state ${rowA?.paymentState}`);
      await triage(nurse.page, A, "QUEUE_CALL");

      // C: emergency at first look. Called, assessed, signed and sent without any payment: in the doctor's queue at once.
      await triage(nurse.page, C, "FIRST_LOOK", { text: "EMERGENCY", rationale: "SYNTHETIC: emergency signs at first look" });
      await triage(nurse.page, C, "QUEUE_ENQUEUE", { reference: station });
      await triage(nurse.page, C, "QUEUE_CALL");
      await assess(nurse.page, C);
      const signedC = await triage(nurse.page, C, "ASSESSMENT_ATTEST", { reference: point.emergency.pointId });
      must(signedC.json?.handoff?.outcome === "QUEUED" && signedC.json.handoff.pointId === point.emergency.pointId, `emergency patient: handoff is ${JSON.stringify(signedC.json?.handoff)}, expected QUEUED at ${POINTS.emergency}`);
      const ticketsC = ticketsOf(await queueOf(doctor.page, "?pointId=" + point.emergency.pointId), C.id);
      must(ticketsC.length === 1 && ticketsC[0].emergency === true && ticketsC[0].state === "WAITING", `emergency patient: the doctor's queue holds ${JSON.stringify(ticketsC.map(t => [t.state, t.emergency]))}`);
      C.entry = ticketsC[0];
      observations.emergencyTicketPaymentState = { value: C.entry.paymentState ?? null, note: "payment state shown on the emergency ticket; no payment was taken for this patient" };

      // B: still not paid. The only way to the assessment is the emergency bypass, which the nurse then withdraws with a reason,
      // so B is a routine, unpaid patient with a signed assessment: the handoff must be HELD for payment, and B is in no queue.
      await triage(nurse.page, B, "FIRST_LOOK", { text: "EMERGENCY", rationale: "SYNTHETIC: looked unwell at the desk" });
      await triage(nurse.page, B, "QUEUE_CALL");
      await triage(nurse.page, B, "FIRST_LOOK", { text: "NO_EMERGENCY_SIGNS", rationale: "SYNTHETIC: reviewed, no emergency signs" });
      await assess(nurse.page, B);
      const signedB = await triage(nurse.page, B, "ASSESSMENT_ATTEST", { reference: point.general.pointId });
      const held = signedB.json?.handoff;
      must(held && held.outcome === "HELD" && held.waitingReason === "AWAITING_PAYMENT" && held.pointId === point.general.pointId, `unpaid patient: handoff is ${JSON.stringify(held)}, expected HELD / AWAITING_PAYMENT at ${POINTS.general}`);
      for (const q of ["", "?pointId=" + point.general.pointId, "?pointId=" + point.emergency.pointId]) must(ticketsOf(await queueOf(doctor.page, q), B.id).length === 0, `the unpaid patient is in the doctor's queue (${q || "all my points"})`);

      // D: emergency path up to an open assessment with saved vital signs, left unsigned for step 10.
      await triage(nurse.page, D, "FIRST_LOOK", { text: "EMERGENCY", rationale: "SYNTHETIC: emergency signs at first look" });
      await triage(nurse.page, D, "QUEUE_ENQUEUE", { reference: station });
      await triage(nurse.page, D, "QUEUE_CALL");
      await assess(nurse.page, D);

      // On the nurse's screen: the paid patient and the emergency are in the triage queue.
      await nurse.page.goto(WEB + ROUTES.triageQueue, { waitUntil: "domcontentloaded" });
      await ensureLang(nurse.page, "en");
      await el(nurse.page, "triageQueue").waitFor({ state: "visible", timeout: 30000 });
      await nurse.page.locator(`tr[data-case-id="${A.caseId}"]`).first().waitFor({ state: "visible", timeout: 30000 });
      await nurse.page.locator(`tr[data-emergency][data-case-id="${D.caseId}"]`).first().waitFor({ state: "visible", timeout: 30000 });
      return `3 patients registered and read back after reload; consent directive ${consent}; unpaid routine call 409 payment_not_cleared; cashier took ${paid} XAF and the call went through; emergency patient QUEUED with no payment; unpaid patient HELD AWAITING_PAYMENT and in no queue`;
    });

    // ---- Step 2 ------------------------------------------------------------------------------------------------------------------------
    const commandsOf = p => `/api/clinical/triage/commands/${p.id}/${p.caseId}`;
    const isPost = (r, pathname) => r.request().method() === "POST" && new URL(r.url()).pathname === pathname;
    const actionOf = r => { try { return r.request().postDataJSON() || {}; } catch { return {}; } };
    await step("02-triage-vitals-saved", "Nurse presses Triage on the drawn queue: the assessment starts and the drawn triage card opens; a reload keeps it", () => nurse?.page, async () => {
      const page = nurse.page, row = page.locator(`tr[data-case-id="${A.caseId}"]`).first();
      // Drawn row (3-nurse.html): one "Triage" button. For a called patient it starts the assessment (ASSESSMENT_BEGIN) and opens the card.
      const [begun] = await Promise.all([page.waitForResponse(r => isPost(r, commandsOf(A)) && actionOf(r).action === "ASSESSMENT_BEGIN", { timeout: 30000 }), el(row, "triageStart").first().click()]);
      must(begun.status() === 200, `Triage (start of the assessment) answered ${begun.status()}`);
      await el(page, "triageCard").waitFor({ state: "visible", timeout: 30000 });
      const stored = await readCase(page, A.id, A.caseId);
      must(stored.stage === "ASSESSING", `after Triage the case is at ${stored.stage}, expected ASSESSING`);
      // The case is in the address, so a reload opens the same card.
      await page.reload({ waitUntil: "domcontentloaded" });
      await el(page, "triageCard").waitFor({ state: "visible", timeout: 30000 });
      must(await page.locator(`[data-case-id="${A.caseId}"]`).first().isVisible(), "after a reload the triage card is not the patient's");
      return `ASSESSMENT_BEGIN answered 200; the case is ASSESSING; the drawn triage card is open and a reload reopens it`;
    });

    // ---- Step 3 ------------------------------------------------------------------------------------------------------------------------
    await step("03-sign-and-send", "Nurse fills the drawn card and presses Sign triage: complaint, vital signs and the signature with the point; QUEUED, and the screen says so", () => nurse?.page, async () => {
      const page = nurse.page;
      await el(page, "cardComplaint").fill("Fever and headache for two days (SYNTHETIC)");
      await el(page, "cardDanger").selectOption("none");
      await el(page, "cardAllergy").selectOption("none");
      if (await el(page, "cardPregnant").evaluate(e => e.options.length > 1)) await el(page, "cardPregnant").selectOption("no");
      await el(page, "cardTemperature").fill(ui.entered.temperature);
      await el(page, "cardSystolic").fill(ui.entered.systolic);
      await el(page, "cardDiastolic").fill(ui.entered.diastolic);
      await el(page, "cardHeartRate").fill(ui.entered.heartRate);
      await el(page, "cardRespRate").fill(ui.entered.respRate);
      await el(page, "cardSpo2").fill(ui.entered.spo2);
      await el(page, "cardOxygen").selectOption("ROOM_AIR");
      // The readings are normal, so a routine priority is allowed (the drawn rule: abnormal readings are never routine).
      const routine = await el(page, "cardPriority").evaluate(e => { const o = [...e.options].find(x => /routine|non.?urgent|standard/i.test(x.text + " " + x.value)) || e.options[1]; return o ? o.value : ""; });
      await el(page, "cardPriority").selectOption(routine);
      const to = el(page, "cardSendTo");
      if (await to.count() && await to.isEnabled()) await to.selectOption(point.general.pointId);
      const answers = [], collect = r => { if (isPost(r, commandsOf(A))) answers.push(r); };
      page.on("response", collect);
      const [signed] = await Promise.all([
        page.waitForResponse(r => isPost(r, commandsOf(A)) && actionOf(r).action === "ASSESSMENT_ATTEST", { timeout: 45000 }),
        el(el(page, "triageCard"), "cardSign").click()]);
      await el(page, "triageSigned").first().waitFor({ state: "visible", timeout: 20000 });
      page.off("response", collect);
      ui.attest = { text: signed.request().postData(), key: signed.request().headers()["idempotency-key"] || null, body: actionOf(signed) };
      must(signed.status() === 200, `Sign triage answered ${signed.status()}`);
      for (const r of answers.filter(r => actionOf(r).action !== "CLINICIAN_PRIORITY_SET")) must(r.status() === 200, `signing: ${actionOf(r).action} answered ${r.status()}`);
      ui.sent = answers.map(actionOf).filter(b => b.action === "OBSERVATION_RECORD").map(b => b.observation);
      const want = { BP_SYSTOLIC: ui.entered.systolic, BP_DIASTOLIC: ui.entered.diastolic, HEART_RATE: ui.entered.heartRate, RESPIRATORY_RATE: ui.entered.respRate, SPO2_ROOM_AIR: ui.entered.spo2, BODY_TEMPERATURE: ui.entered.temperature };
      for (const [code, value] of Object.entries(want)) must(ui.sent.some(o => o.code === code && Number(o.value) === Number(value)), `the screen did not send ${code} = ${value} (sent ${JSON.stringify(ui.sent.map(o => [o.code, o.value]))})`);
      must(answers.some(r => actionOf(r).action === "ASSESSMENT_NARRATIVE" && String(actionOf(r).text).includes("Fever and headache for two days (SYNTHETIC)")), "the screen did not send the main complaint");
      const receipt = await signed.json();
      must(ui.attest.body.reference === point.general.pointId, `the screen sent point ${ui.attest.body.reference}, expected ${POINTS.general}`);
      must(receipt.handoff?.outcome === "QUEUED" && receipt.handoff.pointId === point.general.pointId && receipt.replay === false, `the answer's handoff is ${JSON.stringify(receipt.handoff)} replay ${receipt.replay}`);
      await shot(page, "03-signed-and-queued");
      await page.reload({ waitUntil: "domcontentloaded" });
      const stored = await readCase(page, A.id, A.caseId);
      must(stored.stage === "ASSESSED", `after reload the case is at ${stored.stage}, expected ASSESSED`);
      return `narrative, ${ui.sent.length} measurements and the signature answered 200; handoff QUEUED at ${POINTS.general}; the screen says the patient is in the doctor's queue; after reload the case is ASSESSED`;
    });

    // ---- Step 4 ------------------------------------------------------------------------------------------------------------------------
    await step("04-lost-reply-replay", "Lost reply: the same sign-and-send request again is a replay; one ticket only", () => doctor?.page, async () => {
      const again = await api(nurse.page, "POST", commandsOf(A), ui.attest.text, ui.attest.key ? { "Idempotency-Key": ui.attest.key } : {});
      must(again.status === 200 && again.json?.replay === true, `the repeated request answered ${again.status} replay ${again.json?.replay} ${codeOf(again)}`);
      must(again.json.handoff?.outcome === "QUEUED" && again.json.handoff.pointId === point.general.pointId, `the replay's handoff is ${JSON.stringify(again.json.handoff)}`);
      const atPoint = ticketsOf(await queueOf(doctor.page, "?pointId=" + point.general.pointId), A.id), all = ticketsOf(await queueOf(doctor.page), A.id);
      must(atPoint.length === 1 && all.length === 1, `the doctor's queue lists the patient ${atPoint.length} time(s) at the point and ${all.length} time(s) in all`);
      ui.entryA = atPoint[0];
      return "same commandId and body: replay true, handoff QUEUED; exactly one ticket";
    });

    // ---- Step 5 ------------------------------------------------------------------------------------------------------------------------
    await step("05-right-doctor-sees-it", "The doctor of the point sees the patient once with the right priority; the other doctor does not", () => doctor?.page, async () => {
      const page = doctor.page, e = ui.entryA;
      must(e.pointId === point.general.pointId && e.state === "WAITING" && e.source === "TRIAGE" && e.triageCaseId === A.caseId, `the ticket is ${JSON.stringify({ point: e.pointCode, state: e.state, source: e.source })}`);
      const record = await get(page, `/api/clinical/triage/consultation/queue/${e.entryId}/triage`, "the doctor's triage read");
      must(record.signed === true && record.caseId === A.caseId, "the doctor's triage read is not the signed case");
      for (const o of ui.sent) must(record.observations.some(x => x.code === o.code && x.value === o.value && x.unit === o.unit), `the stored triage record lacks ${o.code} = ${o.value} ${o.unit}`);
      must(record.priorityCode === e.priorityCode, `priority on the ticket (${e.priorityCode}) differs from the triage record (${record.priorityCode})`);
      const both = await queueOf(page);
      const iC = both.findIndex(x => x.patientId === C.id), iA = both.findIndex(x => x.patientId === A.id);
      if (iC >= 0 && iA >= 0) must(iC < iA, "the emergency patient is not listed before the routine patient");
      await page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
      await ensureLang(page, "en");
      await el(page, "doctorQueue").waitFor({ state: "visible", timeout: 30000 });
      const rows = el(page, "doctorRow").filter({ hasText: new RegExp(escapeRe(A.name)) });
      await rows.first().waitFor({ state: "visible", timeout: 30000 });
      must(await rows.count() === 1, `the doctor's screen lists the patient ${await rows.count()} times`);
      must(await rows.first().getAttribute("data-state") === "WAITING", "the row is not in the waiting state");
      const label = e.priorityCode === null ? null : e.priorityLabelEn;
      if (label) must((await rows.first().innerText()).includes(label), `the row does not show the priority "${label}"`);
      else await el(rows.first(), "doctorPriorityNotSet").first().waitFor({ state: "visible", timeout: 10000 });
      // The second doctor works at another point.
      const other = await as("prescriber");
      const theirs = await api(other.page, "GET", "/api/clinical/triage/consultation/queue");
      denials.prescriberReadsQueue = theirs.status;
      must([401, 403, 404].includes(theirs.status) || (theirs.status === 200 && ticketsOf(theirs.json.entries, A.id).length === 0), `the other doctor's queue read answered ${theirs.status} and lists the patient`);
      await other.page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
      await other.page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      must(await el(other.page, "doctorRow").filter({ hasText: new RegExp(escapeRe(A.name)) }).count() === 0, "the other doctor's screen lists the patient");
      await shot(other.page, "05-other-doctor");
      return `one WAITING row at ${POINTS.general}, priority ${e.priorityCode ?? "not set"} as in the signed triage record, vital signs stored exactly as entered; other doctor: queue read ${theirs.status}, no row`;
    });

    // ---- Step 6 ------------------------------------------------------------------------------------------------------------------------
    await step("06-wrong-role-refused", "Wrong role: nurse, cashier and the other doctor cannot start the consultation", () => doctor?.page, async () => {
      const e = ui.entryA;
      // The clinical service answers 403. The web route (apps/web/lib/clinical-cell.mjs safeFetch) shows a 403 from the service as 404, and a person with no clinical access at all as 401.
      const allowed = { [NURSE]: [403, 404], prescriber: [403, 404], cashier: [401, 403, 404] };
      for (const [persona, statuses] of Object.entries(allowed)) {
        const r = await act((await as(persona)).page, e, "START");
        denials[persona + "Start"] = `${r.status} ${codeOf(r)}`;
        must(statuses.includes(r.status) && isProblem(r.json) && r.json.status === r.status, `${persona}: START answered ${r.status} ${JSON.stringify(r.json)}, expected a refusal (${statuses.join("/")})`);
      }
      const read = await api((await as("cashier")).page, "GET", "/api/clinical/triage/consultation/queue");
      denials.cashierReadsQueue = `${read.status} ${codeOf(read)}`;
      must([401, 403, 404].includes(read.status), `the cashier's queue read answered ${read.status}`);
      const now = ticketsOf(await queueOf(doctor.page, "?pointId=" + point.general.pointId), A.id);
      must(now.length === 1 && now[0].state === e.state && now[0].revision === e.revision && now[0].encounterId === null, `after the refusals the ticket is ${JSON.stringify(now.map(t => [t.state, t.revision, t.encounterId]))}, expected unchanged (${e.state}, ${e.revision})`);
      observe("wrongRoleAnswers403", Object.values(denials).every(v => String(v).startsWith("403")), `the contract documents 403 for the wrong role; through the web app the answers were ${JSON.stringify(denials)}`);
      return `refused: ${JSON.stringify(denials)}; ticket unchanged (${e.state}, revision ${e.revision})`;
    });

    // ---- Step 7 ------------------------------------------------------------------------------------------------------------------------
    await step("07-call-and-start", "Doctor calls, starts the consultation: the chart opens on an active visit; a resend is a replay", () => doctor?.page, async () => {
      const page = doctor.page, actions = `/api/clinical/triage/consultation/queue/${ui.entryA.entryId}`;
      await page.reload({ waitUntil: "domcontentloaded" });
      const row = el(page, "doctorRow").filter({ hasText: new RegExp(escapeRe(A.name)) }).first();
      await row.waitFor({ state: "visible", timeout: 30000 });
      await el(row, "doctorMore").first().click();
      const [called] = await Promise.all([page.waitForResponse(r => isPost(r, actions) && actionOf(r).action === "CALL", { timeout: 30000 }), el(row, "doctorCall").first().click()]);
      must(called.status() === 200 && (await called.json()).state === "CALLED", `Call answered ${called.status()}`);
      await page.locator('section[data-consultation-queue] tr[data-state="CALLED"]').filter({ hasText: new RegExp(escapeRe(A.name)) }).first().waitFor({ state: "visible", timeout: 20000 });
      await shot(page, "07-called");
      const [started] = await Promise.all([page.waitForResponse(r => isPost(r, actions) && actionOf(r).action === "START", { timeout: 30000 }), el(row, "doctorStart").click()]);
      ui.start = { text: started.request().postData(), key: started.request().headers()["idempotency-key"] || null };
      must(started.status() === 200, `Start consultation answered ${started.status()}`);
      const receipt = await started.json();
      must(receipt.state === "IN_CONSULTATION" && IS_UUID.test(receipt.encounterId || ""), `the START answer is ${JSON.stringify(receipt)}`);
      ui.encounterA = receipt.encounterId;
      await page.waitForURL(u => u.pathname === ROUTES.chart, { timeout: 30000 });
      await el(page, "visit").waitFor({ state: "visible", timeout: 30000 });
      await el(page, "visitReady").first().waitFor({ state: "attached", timeout: 45000 });
      await el(page, "chart").waitFor({ state: "visible", timeout: 30000 });
      await seenName(page, A.name);
      const summary = (await get(page, `/api/clinical/longitudinal/${A.id}/${ui.encounterA}/summary`, "visit summary")).data;
      must(summary.encounterId === ui.encounterA && summary.stage === "ACTIVE", `the visit summary says ${summary.stage}`);
      const again = await api(page, "POST", actions, ui.start.text, ui.start.key ? { "Idempotency-Key": ui.start.key } : {});
      must(again.status === 200 && again.json?.replay === true && again.json.encounterId === ui.encounterA, `the repeated START answered ${again.status} ${JSON.stringify(again.json)}`);
      const mineNow = ticketsOf(await queueOf(page, "?scope=mine-in-consultation"), A.id), all = ticketsOf(await queueOf(page), A.id);
      must(mineNow.length === 1 && mineNow[0].state === "IN_CONSULTATION" && mineNow[0].encounterId === ui.encounterA && all.length <= 1, `tickets after START: mine ${mineNow.length}, all ${all.length}`);
      ui.entryA = mineNow[0];
      return `CALLED then IN_CONSULTATION; chart open on the patient; visit ${summary.stage}; identical START again: replay true, same visit, one ticket`;
    });

    // ---- Step 8 ------------------------------------------------------------------------------------------------------------------------
    await step("08-note-saved-and-restored", "Doctor writes and saves a note; a fresh tab restores the patient, the visit and the note", () => doctor?.restored || doctor?.page, async () => {
      const page = doctor.page, title = `T2C note ${run}`, text = `Headache and fever, two days. SYNTHETIC ${run}.`;
      const commands = `/api/clinical/longitudinal/${A.id}/${ui.encounterA}/commands`, answers = [], collect = r => { if (isPost(r, commands)) answers.push(r); };
      await el(page, "chartWriteNote").first().click();
      await el(page, "noteTitle").fill(title);
      await el(page, "noteSubjective").first().fill(text);
      page.on("response", collect);
      await el(page, "noteSave").click();
      await el(page, "noteSaved").first().waitFor({ state: "visible", timeout: 45000 });
      page.off("response", collect);
      must(answers.length > 0, "saving the note sent no command");
      for (const r of answers) must(r.status() === 200, `saving the note: a command answered ${r.status()}`);
      await shot(page, "08-note-saved");
      // A new tab has no navigation state at all: the chart must find the patient and the visit by itself.
      const fresh = doctor.restored = await doctor.ctx.newPage();
      await fresh.goto(WEB + ROUTES.chart, { waitUntil: "domcontentloaded" });
      await until("the chart to restore the consultation in progress", async () => {
        if (await el(fresh, "chart").count() && await el(fresh, "chart").first().isVisible()) return true;
        const list = el(fresh, "ownConsultations");
        if (await list.count() && await list.first().isVisible()) await el(list.locator("tr").filter({ hasText: new RegExp(escapeRe(A.name)) }), "ownResume").first().click();
        return false;
      }, { timeout: 45000, interval: 1000 });
      await el(fresh, "visitReady").first().waitFor({ state: "attached", timeout: 45000 });
      await seenName(fresh, A.name);
      // The consultation opens on its one page; the chart with its tabs is under "Full record". The notes of the visit are under "Notes and diagnoses", whose count already says one is there.
      await el(fresh, "chartFullRecord").first().click();
      const notesTab = el(fresh, "chartNotesTab").first();
      await notesTab.waitFor({ state: "visible", timeout: 30000 });
      // The notes are read after the page is drawn: wait for the count, and refuse any other number.
      await until(`the "Notes and diagnoses" tab to count the saved note`, async () => /\b1\b/.test(await notesTab.innerText()), { timeout: 30000, interval: 500 });
      await notesTab.click();
      await el(fresh, "chartNoteTitles").filter({ hasText: title }).first().waitFor({ state: "visible", timeout: 30000 });
      await el(fresh, "chartBack").first().click();
      await el(fresh, "visitFinish").first().waitFor({ state: "visible", timeout: 20000 });
      const index = (await get(fresh, `/api/clinical/longitudinal/${A.id}/${ui.encounterA}/note-index`, "note index")).data.notes;
      const stored = index.find(n => n.title === title);
      must(stored, "the note index does not hold the saved note");
      const note = (await get(fresh, `/api/clinical/longitudinal/${A.id}/${ui.encounterA}/notes/${stored.id}`, "the saved note")).data;
      must(JSON.stringify(note).includes(text), "the stored note does not hold the text that was typed");
      ui.note = stored.id;
      observations.doctorVitalsDrawer = { value: null, note: "the doctor's own vital signs drawer is not exercised by this journey" };
      return `note saved (${answers.length} commands, all 200); new tab: patient, visit and note restored, Finish consultation offered; stored note read back (${stored.status})`;
    });

    // ---- Step 9 ------------------------------------------------------------------------------------------------------------------------
    await step("09-in-consultation-then-finished", "In consultation: no second ticket; finished: out of every queue; the same triage visit cannot be sent again", () => doctor?.restored || doctor?.page, async () => {
      const page = doctor.restored, send = pointId => api(nurse.page, "POST", "/api/clinical/triage/consultation/queue", { patientId: A.id, source: "TRIAGE", pointId, triageCaseId: A.caseId });
      const during = await send(point.other.pointId);
      must(during.status === 409 && codeOf(during) === "in_consultation", `sending the patient to another point during the consultation answered ${during.status} ${codeOf(during)}, expected 409 in_consultation`);
      await el(page, "visitFinish").first().click();
      // No test was ordered in this journey: Continue stays closed until the doctor says that none is needed.
      const gate = el(page, "finishGate"), noTests = el(gate, "finishNoTests"), signNote = el(gate, "finishSignNote");
      await noTests.waitFor({ state: "visible", timeout: 30000 });
      must(await el(gate, "finishGateContinue").isDisabled(), "the consultation could be finished before the question about tests was answered");
      // The other question of the drawn "Sign and finish": the doctor's own note is signed at the end, ticked until the doctor says otherwise.
      must(!(await noTests.isChecked()) && await signNote.isChecked(), "before the doctor answers, \"No tests needed\" must be empty and \"Sign my note when I finish\" ticked");
      await noTests.check();
      await el(gate, "finishGateContinue").click();
      const [finished] = await Promise.all([
        page.waitForResponse(r => isPost(r, `/api/clinical/triage/consultation/queue/${ui.entryA.entryId}`) && actionOf(r).action === "COMPLETE", { timeout: 30000 }),
        el(el(page, "dialog"), "visitFinishConfirm").click()]);
      must(finished.status() === 200 && (await finished.json()).state === "COMPLETED", `Finish consultation answered ${finished.status()}`);
      await page.waitForURL(u => u.pathname === ROUTES.doctor, { timeout: 30000 });
      await el(page, "doctorQueue").waitFor({ state: "visible", timeout: 30000 });
      must(await el(page, "doctorRow").filter({ hasText: new RegExp(escapeRe(A.name)) }).count() === 0, "the finished patient is still listed on the doctor's screen");
      for (const q of ["", "?pointId=" + point.general.pointId, "?pointId=" + point.emergency.pointId]) must(ticketsOf(await queueOf(page, q), A.id).length === 0, `the finished patient is still in a queue (${q || "all my points"})`);
      const signed = (await get(page, `/api/clinical/longitudinal/${A.id}/${ui.encounterA}/note-index`, "note index")).data.notes.find(n => n.id === ui.note);
      must(signed && signed.status === "SIGNED", `the note is ${signed?.status ?? "gone"} after "Sign and finish", expected SIGNED`);
      const inProgress = await queueOf(page, "?scope=mine-in-consultation");
      must(inProgress.length === 0, `the doctor still has ${inProgress.length} consultation(s) in progress`);
      const after = await send(point.general.pointId);
      must(after.status === 409 && codeOf(after) === "already_consulted", `sending the same triage visit again answered ${after.status} ${codeOf(after)}, expected 409 already_consulted`);
      // The nurse's read of where this patient stands says a doctor has seen them: not "sent nowhere", which would offer to send them again.
      const stands = await api(nurse.page, "GET", `/api/clinical/triage/${A.id}/${A.caseId}/handoff`);
      must(stands.status === 200 && stands.json?.handoff?.outcome === "CONSULTED" && stands.json.handoff.pointId === point.general.pointId && stands.json.ticketState === null,
        `after Finish the handoff read answered ${stands.status} ${JSON.stringify(stands.json)}, expected CONSULTED at ${POINTS.general}`);
      return "during: 409 in_consultation; after Finish: no row, no ticket in any queue, nothing in progress; same triage visit again: 409 already_consulted; the nurse's read says CONSULTED";
    });

    // ---- Step 10 -----------------------------------------------------------------------------------------------------------------------
    await step("10-phone-french-desktop-english", "Next action visible: French at 375x812 and English at 1280, nurse and doctor; the nurse's form also at 320 and 1024", () => doctor?.page, async () => {
      const views = [];
      const look = async (session, lang, phone, width = phone ? 375 : 1280) => {
        const state = await session.ctx.storageState();
        state.cookies = state.cookies.filter(c => !/lang/i.test(c.name));   // the language then follows the browser's
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, storageState: state, locale: lang === "fr" ? "fr-CA" : "en-CA",
          ...(phone ? { viewport: { width, height: 812 }, isMobile: true, hasTouch: true } : { viewport: { width, height: 900 } }) });
        attachRecorder(ctx, session.persona);
        const page = await ctx.newPage(), tag = `${lang}-${width}`;
        try {
          if (session.persona === NURSE) {
            await page.goto(`${WEB}${ROUTES.assessment}?patient=${D.id}&case=${D.caseId}`, { waitUntil: "domcontentloaded" });
            await ensureLang(page, lang);
            // The drawn triage card of the patient the address names (3-nurse.html: one card, Cancel and Sign triage at its end).
            await el(page, "triageCard").waitFor({ state: "visible", timeout: 30000 });
            const button = el(el(page, "triageCard"), "cardSign").first();
            await reachable(button, `nurse ${tag}: Sign triage`);
            must((await button.innerText()).trim() === (lang === "fr" ? "Signer le triage" : "Sign triage"), `nurse ${tag}: the main action is not in ${lang}`);
            // The head, the patient card and the triage card share their edges, and on a phone no control is smaller than a 44px touch target.
            const form = await page.locator('[data-nurse-triage="form"]').evaluate((s, small) => {
              const edges = e => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)}..${Math.round(r.right)}`; };
              const cards = [s.querySelector("[data-drawn-head]"), s.querySelector("[data-nurse-triage-banner]"), s.querySelector("form[data-nurse-triage-card]")].filter(Boolean);
              const tiny = small ? [...s.querySelectorAll("form :is(input,select,textarea,button)")]
                .filter(e => e.getClientRects().length > 0).map(e => [e.id || e.textContent.trim().slice(0, 30), e.getBoundingClientRect()])
                .filter(([, r]) => r.height < 44 || r.width < 44).map(([id, r]) => `${id} ${Math.round(r.width)}x${Math.round(r.height)}`) : [];
              return { cards: cards.length, edges: [...new Set(cards.map(edges))], tiny };
            }, phone);
            must(form.cards === 3 && form.edges.length === 1, `nurse ${tag}: the triage cards do not line up: ${form.edges.join(", ")}`);
            must(form.tiny.length === 0, `nurse ${tag}: controls smaller than 44px on a phone: ${form.tiny.join(", ")}`);
          } else {
            await page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
            await ensureLang(page, lang);
            await el(page, "doctorQueue").waitFor({ state: "visible", timeout: 30000 });
            const button = el(el(page, "doctorQueue"), "doctorStart").first();
            await reachable(button, `doctor ${tag}: Consult`);
            must((await button.innerText()).trim() === (lang === "fr" ? "Consulter" : "Consult"), `doctor ${tag}: the main action is not in ${lang}`);
          }
          must(await fitsWidth(page), `${session.persona} ${tag}: the page scrolls sideways`);
          await shot(page, `10-${session.persona}-${tag}`);
          views.push(`${session.persona} ${tag}`);
        } finally { await ctx.close(); }
      };
      for (const session of [nurse, doctor]) { await look(session, "fr", true); await look(session, "en", false); }
      await look(nurse, "fr", true, 320); await look(nurse, "en", false, 1024);
      return `main action shown inside the window, right language, no sideways scroll: ${views.join(", ")}`;
    });

    // ---- Closing probe (reported, fails only with MEDICURIA_T2C_STRICT=1) --------------------------------------------------------------
    await step("11-new-patient-probe", "Probe: a newly registered patient's visit, started from the queue, can be read by the doctor", () => doctor?.page, async () => {
      const page = doctor.page;
      let at = "reading the queue", summary = null;
      try {
        let e = ticketsOf(await queueOf(page, "?pointId=" + point.emergency.pointId), C.id)[0];
        must(e, "the emergency patient's ticket is gone");
        for (const action of ["CALL", "START"]) { at = action; const r = await act(page, e, action); must(r.status === 200, `${action} answered ${r.status} ${codeOf(r)}`); e = { ...e, ...r.json }; }
        at = "reading the visit";
        summary = await api(page, "GET", `/api/clinical/longitudinal/${C.id}/${e.encounterId}/summary`);
        at = "COMPLETE";
        const done = await act(page, e, "COMPLETE");
        must(done.status === 200, `COMPLETE answered ${done.status} ${codeOf(done)}`);
      } catch (error) {
        observe("newlyRegisteredPatientVisitReadable", false, `the probe stopped at ${at}: ${String(error.message).slice(0, 200)}`);
        return `stopped at ${at} (reported, not a failure of the journey)`;
      }
      observe("newlyRegisteredPatientVisitReadable", summary.status === 200, `visit summary of a newly registered patient (no consent directive exists for a patient registered today) answered ${summary.status} ${codeOf(summary)}`);
      return `started and finished through the queue; visit summary answered ${summary.status}${summary.status === 200 ? "" : " " + codeOf(summary) + " (the doctor cannot read this patient's chart: no consent directive)"}`;
    });

    // ---- Sign-in proof, part 2: after sign-out the queue page asks for sign-in again -----------------------------------------------------
    await step("12-sign-out", "After sign-out the doctor's queue needs sign-in again; the one-time password no longer works", () => doctor?.page, async () => {
      must(doctor, "the doctor never signed in");
      const { ctx, page } = doctor;
      await page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
      // The queue is drawn by the running page: once it is there, the page's buttons answer. A press on the sign-out button before that
      // does nothing (run 48929340442: no sign-out request left the browser).
      await el(page, "doctorQueue").waitFor({ state: "visible", timeout: 30000 });
      // A browser sends at most six requests at a time to one site. With the page's own loads and link prefetches still open on a busy machine
      // (runs 48947240688 and 48949636235: page requests open for 13 s and more), the sign-out request waits behind them past the timeout. A person
      // presses sign-out on a settled page; so does this step. Bounded: a page that never settles still gets the press after 30 s.
      await page.waitForLoadState("networkidle", { timeout: 30000 }).catch(() => {});
      await shellControls.openProfile(page);
      const [out] = await Promise.all([
        page.waitForResponse(r => isPost(r, "/api/operations/auth/logout"), { timeout: 30000 }),
        page.locator("header details[data-shell-profile] [data-shell-signout-menu]").first().click()]);
      must(out.status() === 200, `sign-out answered ${out.status()}`);
      await page.waitForURL(u => !u.pathname.startsWith("/workforce"), { timeout: 30000 });
      must(!(await hasSession(ctx)), "a session cookie is left after sign-out");
      await page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
      must(new URL(page.url()).pathname === "/login", `after sign-out the doctor's queue page opened ${new URL(page.url()).pathname} instead of the login page`);
      const read = await api(page, "GET", "/api/clinical/triage/consultation/queue");
      must(read.status === 401, `after sign-out the queue API answered ${read.status}, expected 401`);
      await shot(page, "12-signed-out");
      const back = await signInInto(ctx, page, "clinician");
      if (!PERSONA_FALLBACK) must(back.oneTimePasswordRefused && !back.firstUse, "signing in again: the one-time password was still accepted after the first-use change");
      await page.goto(WEB + ROUTES.doctor, { waitUntil: "domcontentloaded" });
      await el(page, "doctorQueue").waitFor({ state: "visible", timeout: 30000 });
      return `sign-out 200, no session, queue page -> /login, API 401; signed in again${PERSONA_FALLBACK ? " (persona fallback)" : ": one-time password refused (401), own password accepted"}`;
    }, { independent: true });

    if (FRESH && !PERSONA_FALLBACK) await step("13-first-use-everyone", "Fresh stack: each of the five roles had to set their own password and PIN before any session", null, async () => {
      for (const persona of CORE_PERSONAS) must(signIns[persona]?.[0]?.firstUse === true, `${persona}: ${signIns[persona] ? "the account was not in first use" : "never signed in"}`);
      return CORE_PERSONAS.join(", ");
    }, { independent: true });
  } catch (e) {
    broken = true;
    results.push({ id: current.step, title: "journey harness", status: e instanceof Blocked ? "BLOCKED" : "FAIL", detail: String((e && e.message) || e).slice(0, 900) });
    console.log(`harness ${e instanceof Blocked ? "BLOCKED" : "FAIL"} - ${String((e && e.message) || e).slice(0, 900)}`);
  } finally {
    for (const s of sessions.values()) await s.ctx.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    await Promise.allSettled(pending);
  }

  // ---- The recorded exchanges against the contract --------------------------------------------------------------------------------------
  current.step = "contract";
  const v = runValidator(RECORD.contract);
  fs.writeFileSync(path.join(OUT, "http-contract-validation.txt"), v.output);
  results.push({ id: "14-contract", title: "Recorded API exchanges match the contract (tools/validate_recorded_http.py)", status: v.status === 0 ? "PASS" : "FAIL",
    detail: `${counts.contract} contract exchanges, ${counts.other} others (${counts.unread} of them dropped by a page that moved on, not checked); validator exit ${v.status}${v.status === 0 ? "" : ": " + v.output.trim().split(/\r?\n/).slice(-6).join(" | ").slice(0, 700)}` });
  console.log(`14-contract ${v.status === 0 ? "PASS" : "FAIL"} ${counts.contract} contract exchanges, ${counts.other} others; validator exit ${v.status}`);

  const count = s => results.filter(r => r.status === s).length;
  const summary = { journey: "triage-to-consultation", head: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID || null, web: WEB,
    signIn: PERSONA_FALLBACK ? "persona fallback: sign-in proof NOT DONE" : "staff sign-in form (staff ID and password)", signIns, denials, observations,
    steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), notRun: count("NOT_RUN"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked} not_run=${summary.notRun}`);
  for (const [name, o] of Object.entries(observations)) console.log(`OBSERVATION ${name}: ${JSON.stringify(o.value)} - ${o.note}`);
  process.exitCode = summary.failed || summary.blocked || summary.notRun ? 1 : 0;
})().catch(e => { console.error(String((e && e.message) || e)); process.exit(2); });
