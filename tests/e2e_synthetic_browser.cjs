#!/usr/bin/env node
// SYNTHETIC-DATA ONLY end-to-end runner: drives a real browser (system Chrome) through deploy/synthetic (compose.yaml + compose.e2e.yaml) and checks that each
// write reached the real database. No acceptance, clinical or security claim is made. A step that cannot run reports BLOCKED with the exact reason, never a pass.
// Usage: node tests/e2e_synthetic_browser.cjs [--lang en|fr|both] [--steps M01,M02,...]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, SYNQORIA_SYNTHETIC_WEB_PORT (13443), SYNQORIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT (artifact directory)
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");

const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const WEB_PORT = process.env.SYNQORIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.SYNQORIA_SYNTHETIC_OIDC_PORT || "13444";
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
    `PGPASSWORD=$(cat /run/synqoria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}

const T = {
  en: { register: "Register provisional patient", cleared: "I have reviewed possible duplicates and none matches", name: "Legal name", language: "Language", registered: "Registered", birth: "Birth information",
    addResource: "Register resource", resourceCode: "Resource code", resourceType: "Resource type", publish: "Publish availability", book: "Book appointment", subject: "Verified patient UUID", proof: "Independent patient proof UUID", slot: "Available slot UUID", resource: "Resource UUID", done: "Action accepted by the service", wardsTitle: "Wards and occupancy", create: "Create record", refresh: "Refresh" },
  fr: { register: "Enregistrer un patient provisoire", cleared: "J'ai vérifié les doublons possibles et aucun ne correspond", name: "Nom légal", language: "Langue", registered: "Enregistré", birth: "Information de naissance",
    addResource: "Ajouter une ressource", resourceCode: "Code de ressource", resourceType: "Type de ressource", publish: "Publier la disponibilité", book: "Réserver le rendez-vous", subject: "UUID du patient vérifié", proof: "UUID de preuve d'identité indépendante", slot: "UUID du créneau disponible", resource: "UUID de la ressource", done: "Action acceptée par le service", wardsTitle: "Services et occupation", create: "Créer", refresh: "Actualiser" },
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
  await button.waitFor({ timeout: 10000 });
  await page.evaluate(() => document.title);
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Error("sign-in did not reach the workforce area: " + page.url());
}
async function setLang(page, lang) {
  const sel = page.locator('select:has(option[value="fr"])').first();
  await sel.waitFor({ timeout: 10000 });
  await sel.selectOption(lang);
  await page.waitForTimeout(300);
  const seen = await sel.inputValue();
  if (seen !== lang) throw new Error(`language switch to ${lang} did not apply (select=${seen})`);
}
async function open(page, screen, lang) {
  await page.goto(WEB + `/workforce/clinical/${screen}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(800);
  await setLang(page, lang);
  await page.waitForTimeout(400);
}

const uniq = Date.now().toString(36);
const state = {};

async function M01(page, lang) {
  const t = T[lang], name = `SYNTHETIC-E2E ${lang} ${uniq}`;
  await signIn(page, "registrar");
  await open(page, "M01-S02", lang);
  await page.locator("#rg-name").fill(name);
  await page.locator("#rg-dob").fill("1980-01-01"); // synthetic
  await page.locator("#rg-cleared").check();
  const post = awaitResponse(page, r => r.url().includes("/api/registry/proxy/register") && r.request().method() === "POST");
  await page.getByRole("button", { name: t.register }).click();
  const resp = await post;
  if (resp.status() !== 201) throw new Error(`register answered ${resp.status()}: ${(await resp.text()).slice(0, 200)}`);
  const id = (await resp.json()).patientId;
  await page.getByText(t.registered).first().waitFor({ timeout: 10000 });
  const n = sql("clinical_synthetic_test", `SELECT count(*) FROM patient_master_index WHERE patient_id='${id}'`);
  if (n !== "1") throw new Error(`patient ${id} not found in patient_master_index (count=${n})`);
  state[lang] = { patient: id };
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
  sql("scheduling_synthetic_test", `INSERT INTO synqoria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) SELECT '${proof}',cell_id,facility_id,'${state[lang].patient}','SYNTHETIC-E2E',gen_random_uuid(),now()-interval '1 minute',now()+interval '1 hour' FROM synqoria_schedule.resources WHERE id='${resourceId}'`);
  await open(page, "M02-S02", lang);
  await page.getByLabel(t.subject).first().fill(state[lang].patient);
  await page.getByLabel(t.proof).first().fill(proof);
  await page.getByLabel(t.slot).first().fill(slotId);
  const booked = awaitResponse(page, r => /proxy\/appointments$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.book }).click();
  const br = await booked;
  if (![200, 201].includes(br.status())) throw new Error(`booking ${br.status()}: ${(await br.text()).slice(0, 200)}`);
  const n = sql("scheduling_synthetic_test", `SELECT count(*) FROM synqoria_schedule.appointments WHERE patient_ref='${state[lang].patient}'`);
  if (n !== "1") throw new Error(`appointment for ${state[lang].patient} not in database (count=${n})`);
}

async function M04(page, lang) {
  const t = T[lang];
  await signIn(page, "wardclerk");
  await open(page, "M04-S04", lang);
  await page.getByRole("heading", { name: t.wardsTitle }).first().waitFor({ timeout: 8000 });
  const g = awaitResponse(page, r => /\/api\/beds\/proxy\/occupancy/.test(r.url())).catch(() => null);
  await page.getByRole("button", { name: t.refresh }).first().click();
  const r = await g;
  if (!r || r.status() !== 200) throw new Error(`occupancy read answered ${r ? r.status() : "no response"}${r ? ": " + (await r.text()).slice(0, 160) : ""}`);
  await page.getByText("SYN-W1").first().waitFor({ timeout: 8000 });
  record(lang, "M04-board", "PASS", "seeded ward read from the real database through the BFF");
  await page.close().catch(() => {});
  const admission = await page.context().newPage();
  await step(lang, "M04-admission", () => M04admission(admission, lang));
  await admission.close();
  throw new Blocked("bed placement: needs a ward staff grant, admission consent evidence and an approved, bed-proposed encounter; those ADT commands have no browser route in this stack");
}

async function csrfPost(page, url, body) {
  return page.evaluate(async ([u, b]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=")[1] || "";
    const r = await fetch(u, { method: "POST", headers: b ? { "Content-Type": "application/json", "x-synq-ops-csrf": csrf } : { "x-synq-ops-csrf": csrf }, body: b ? JSON.stringify(b) : undefined });
    return { status: r.status, text: await r.text() };
  }, [url, body]);
}
const seededPatient = () => sql("privacy_synthetic_test", "SELECT subject_ref FROM synqoria_privacy.directives LIMIT 1");
function caseRow(patient, encounter) { return sql("clinical_synthetic_test", `SELECT count(*) FROM synqoria_longitudinal_cases_quarantine WHERE patient_id='${patient}' AND encounter_id='${encounter}'`); }
async function provision(page, lang, persona) {
  const patient = seededPatient(), encounter = crypto.randomUUID();
  await signIn(page, persona);
  const r = await csrfPost(page, `/api/clinical/longitudinal/${patient}/${encounter}/provision`);
  if (r.status !== 200) throw new Error(`provision answered ${r.status}: ${r.text.slice(0, 200)}`);
  if (caseRow(patient, encounter) !== "1") throw new Error("provisioned case row not in database");
  state[lang] = { ...state[lang], encounter: { patient, encounter } };
  return { patient, encounter };
}
async function started(page, lang) {
  if (!state[lang]?.encounter) throw new Blocked("no provisioned encounter from M04-admission in this run");
  const { patient, encounter } = state[lang].encounter;
  await signIn(page, "clinician");
  let revision = 0;
  for (const operation of ["encounter.checkin", "encounter.activate"]) {
    const r = await csrfPost(page, `/api/clinical/longitudinal/${patient}/${encounter}/encounter-commands`, { commandId: crypto.randomUUID(), expectedRevision: revision, operation, inputs: {} });
    if (r.status !== 200) throw new Error(`${operation} answered ${r.status}: ${r.text.slice(0, 200)}`);
    revision = JSON.parse(r.text).revision;
  }
  return { patient, encounter, revision };
}
async function M04admission(page, lang) { await provision(page, lang, "wardclerk"); }
async function M03(page, lang) {
  await signIn(page, "triagenurse");
  const r = await csrfPost(page, "/api/clinical/triage/emergency-intake", { commandId: crypto.randomUUID(), arrivalMode: "WALK_IN", birthInformation: "UNKNOWN", language: lang });
  if (r.status !== 200) throw new Error(`emergency intake answered ${r.status}: ${r.text.slice(0, 200)}`);
  const b = JSON.parse(r.text);
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM patient_master_index WHERE patient_id='${b.patientId}'`) !== "1") throw new Error("intake patient not in database");
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM synqoria_triage_secure_cases_quarantine WHERE case_id='${b.caseId}'`) !== "1") throw new Error("triage case not in database");
}
async function M05(page, lang) {
  const s = await started(page, lang);
  const noteId = crypto.randomUUID();
  const r = await csrfPost(page, `/api/clinical/longitudinal/${s.patient}/${s.encounter}/commands`, { commandId: crypto.randomUUID(), expectedRevision: s.revision, operation: "note.create_draft", inputs: { noteId } });
  if (r.status !== 200) throw new Error(`note.create_draft answered ${r.status}: ${r.text.slice(0, 200)}`);
  const list = await page.evaluate(async u => { const x = await fetch(u); return { status: x.status, text: await x.text() }; }, `/api/clinical/longitudinal/${s.patient}/${s.encounter}/note-index`);
  if (list.status !== 200 || !list.text.includes(noteId)) throw new Error(`note-index answered ${list.status}: ${list.text.slice(0, 200)}`);
  if (caseRow(s.patient, s.encounter) !== "1") throw new Error("case row not in database");
  state[lang].revision = JSON.parse(r.text).revision;
}
async function M06(page, lang) {
  if (!state[lang]?.encounter || !state[lang].revision) throw new Blocked("no active encounter from M05 in this run");
  const { patient, encounter } = state[lang].encounter, id = crypto.randomUUID(), code = "SYNTHETIC-E2E";
  await signIn(page, "clinician");
  const r = await csrfPost(page, `/api/clinical/longitudinal/${patient}/${encounter}/observation-commands`, { commandId: crypto.randomUUID(), expectedRevision: state[lang].revision, operation: "observation.capture_text", inputs: { observationId: id, code, unit: "synthetic", value: "synthetic-value", measuredAt: new Date().toISOString() } });
  if (r.status !== 200) throw new Error(`observation capture answered ${r.status}: ${r.text.slice(0, 200)}`);
  const list = await page.evaluate(async u => { const x = await fetch(u); return { status: x.status, text: await x.text() }; }, `/api/clinical/longitudinal/${patient}/${encounter}/observations?code=${code}`);
  if (list.status !== 200 || !list.text.includes(id)) throw new Error(`observations answered ${list.status}: ${list.text.slice(0, 200)}`);
}

async function M21(page, lang) {
  await signIn(page, "procurement");
  const title = `SYNTHETIC-E2E requisition ${lang} ${uniq}`;
  await page.goto(WEB + "/workforce/clinical/M21-S02", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  // The operations workbench takes its language from the browser locale (fr-FR context) or its own switch; verify rather than assume.
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
  const input = page.locator('input[name="title"]').first();
  await input.waitFor({ timeout: 10000 });
  await input.fill(title);
  const made = awaitResponse(page, r => /\/api\/operations\/proxy\/M21/.test(r.url()) && r.request().method() === "POST");
  await page.locator('form:has(input[name="title"]) button[type="submit"]').first().click();
  const res = await made;
  if (![200, 201].includes(res.status())) throw new Error(`requisition create ${res.status()}: ${(await res.text()).slice(0, 200)}`);
  const n = sql("operations_synthetic_test", `SELECT count(*) FROM synqoria_operations.items WHERE module_id='M21' AND fields::text LIKE '%${title}%'`);
  if (n !== "1") throw new Error(`requisition not in database (count=${n})`);
}

const flows = { M01, M02, M03, M04, M05, M06, M21 };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
    for (const id of STEPS) {
      const page = await ctx.newPage();
      page.on("pageerror", e => console.log(`[${lang}] ${id} pageerror: ${String(e).slice(0, 200)}`));
      await step(lang, id, () => flows[id](page, lang));
      await page.screenshot({ path: path.join(OUT, `${lang}-${id}.png`), fullPage: true }).catch(() => {});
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
