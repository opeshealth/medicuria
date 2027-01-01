#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. The patient visits staff are trained on, walked through the real screens in a signed-in browser: consultation point and fee,
// registration with the compulsory identity document and the consent given at the desk, triage, cashier, consultation, laboratory, two medicines
// from the doctor to the pharmacy, emergency, wrong role. Payment before the service: a test, a scan and two medicines are each refused unpaid, the
// cashier takes the money, each queue shows "Paid" and the service is given; an emergency and an admitted patient are served unpaid.
// Every step under test is clicks and forms. A route that is not a screen is only used where a line below says "prepared"; it is then in the summary.
// Results: PASS, BROKEN (with the words on the screen and the refused requests) or BLOCKED (an earlier step this one needs did not succeed, or the
// stack does not offer what it needs). A failure never stops the independent steps. Exit 1 unless every step is PASS.
// The order differs from the paper list in one place: the consultation fee arises when the nurse opens the triage card, and a routine patient's
// triage is signed only once it is paid. So: nurse opens (05a), cashier takes the fee (06), nurse records the vital signs and signs (05b).
// Navigation and engineering evidence only. No clinical, security, legal or production acceptance is implied.
// Usage: node tests/e2e_training_visit_browser.cjs [--no-french]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { fieldByLabel } = require("./helpers/field-by-label.cjs");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
const { DESK, heldForPayment, takePayment } = require("./helpers/pay-at-cashier.cjs");
const { WEB_ORIGIN: WEB, WEB_PORT } = require("./helpers/e2e-env.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const ROOT = path.resolve(__dirname, "..");
const OUT = process.env.E2E_OUT || path.join(ROOT, "e2e-training-visit-results");
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const FRENCH = !process.argv.includes("--no-french");
const DESKTOP = { width: 1280, height: 900 }, PHONE = { width: 375, height: 812 };
const uniq = Date.now().toString(36).slice(-6);
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

const ROUTES = {
  settings: "/workforce/facility/facility-hierarchy?view=settings&section=profile&area=areaPoints",
  billingSetup: "/workforce/billing/prices-and-billing-setup",
  cashier: DESK,
  triage: "/workforce/triage/triage-queue",
  doctor: "/workforce/doctor",
  chart: "/workforce/clinical-notes/clinical-workspace",
  noteReview: "/workforce/clinical-notes/note-signing-review",
  labOrders: "/workforce/laboratory/laboratory-orders",
  labBench: "/workforce/laboratory/laboratory-bench-worklist",
  emergencyArrival: "/workforce/emergency?view=arrival",
  pharmacy: "/workforce/pharmacy/dispensing-queue",
  scans: "/workforce/radiology/arrival-queue",
};
// Sign-in names of the synthetic stack (deploy/synthetic/init/personas.catalog). Collecting, receiving and entering, and validating are three people.
const WHO = { admin: "orgeditor", feeMaker: "billingconfigmaker", feeChecker: "billingconfigchecker", reception: "registrar", nurse: "wardnurse", cashier: "cashier",
  doctor: "clinician", colleague: "prescriber", collector: "labtech", technician: "labreceiver", validator: "labverifier", emergency: "triagenurse", pharmacist: "pharmacist",
  radiographer: "imagingtech" };
// Names the set-up gives the doctor and the colleague in the practitioner register (deploy/synthetic/e2e/seed-demo-signing-authority.mjs).
const DOCTOR_NAME = /Doctor \(consultations\)|^\s*Clinician\b/, COLLEAGUE_NAME = /Doctor \(second physician\)/;
const FEE_ITEM = "SYN-DEMO-REGISTRATION"; // price item of seed-demo-registration-payments.mjs (an invented price)
const POINT = { code: "TRAIN_" + uniq.toUpperCase(), en: "SYNTHETIC training room " + uniq, fr: "Salle de formation SYNTHETIC " + uniq };
const SCAN = "Chest X-ray", LAB_TEST = "Blood glucose", LAB_VALUE = "5.2";
// Two medicines of the formulary and the code lists of seed-demo-clinical-config.mjs. The first one is signed first and released first.
const RX = { medicines: ["Paracetamol", "Amoxicillin"], units: "urn:synthetic-demo:units", frequencies: "urn:synthetic-demo:frequencies", quantity: "9" };

const T = {
  en: { fullName: "Full name", service: "Service", reason: "Reason for visit", add: "Add", dobIs: "Date of birth is *", sex: "Sex *", language: "Language *",
    signed: /Triage signed\. Patient is in the doctor's queue\./, unpaid: /Waiting for payment at the cashier/, consult: "Consult",
    noteTitle: /^Note title/, noteText: /^History — starts from the triage answers/, noteSave: "Save SOAP Note", noteSaved: /Note saved as a draft in the patient's chart\./ },
  fr: { fullName: "Nom complet", service: "Service", reason: "Motif de la visite", add: "Ajouter", dobIs: "La date de naissance est *", sex: "Sexe *", language: "Langue *",
    signed: /Triage signé\. Le patient est dans la file du médecin\./, unpaid: /En attente de paiement à la caisse/, consult: "Consulter",
    noteTitle: /^Titre de la note/, noteText: /^Anamnèse — part des réponses du triage/, noteSave: "Enregistrer la note SOAP", noteSaved: /Note enregistrée comme brouillon dans le dossier du patient\./ },
};

class Blocked extends Error {}
const must = (ok, why) => { if (!ok) throw new Error(why); };
const need = (ok, why) => { if (!ok) throw new Blocked(why); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ok2xx = r => r.status() >= 200 && r.status() < 300;
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const is = s => new RegExp(reEsc(s), "i"); // names may be shown in another letter case
/** Polls until the probe gives something. The probe may reload the page. */
async function until(what, probe, timeout = 60000, interval = 1500) {
  const end = Date.now() + timeout;
  for (;;) {
    const found = await probe();
    if (found) return found;
    if (Date.now() > end) throw new Error(`${what}: not seen after ${Math.round(timeout / 1000)} s`);
    await sleep(interval);
  }
}

/* ---------------- browser, sign-in, evidence ---------------- */
let browser = null;
const sessions = new Map(), refused = new WeakMap(), results = [], prepared = [];
/** One signed-in page per person, language and width, opened on first use. */
async function as(persona, lang = "en", viewport = DESKTOP) {
  const key = [persona, lang, viewport.width].join("|");
  if (sessions.has(key)) return sessions.get(key);
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport });
  const page = await ctx.newPage(), notes = [];
  refused.set(page, notes);
  page.on("response", r => {
    const u = new URL(r.url());
    if (u.origin !== WEB || !u.pathname.startsWith("/api/") || r.status() < 400) return;
    const note = { method: r.request().method(), path: u.pathname, status: r.status(), code: "" };
    notes.push(note);
    r.json().then(b => { note.code = String(b?.code || b?.error || ""); }).catch(() => {});
  });
  page.on("pageerror", e => notes.push({ method: "SCRIPT", path: String(e).slice(0, 160), status: 0, code: "" }));
  try { await personaSignIn(page, WEB, persona, Blocked); } catch (e) { await ctx.close().catch(() => {}); throw e; }
  sessions.set(key, page);
  return page;
}
async function go(page, route, lang = "en") {
  await page.goto(WEB + route, { waitUntil: "domcontentloaded" });
  await setShellLanguage(page, lang);
}
/** The messages a person can see: alerts, notices and toasts. */
async function words(page) {
  const said = await page.locator('[role="alert"], [role="status"], .toast, [data-nurse-triage-toast]').evaluateAll(all => all
    .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden").map(e => (e.innerText || "").replace(/\s+/g, " ").trim()).filter(Boolean)).catch(() => []);
  return [...new Set(said)].slice(0, 6).map(s => s.slice(0, 260));
}
/** Runs one step. `at` receives the page in use, so that the picture and the words come from the right screen. */
async function step(id, title, run) {
  const started = Date.now(), used = { page: null, from: 0 };
  const at = page => { used.page = page; used.from = (refused.get(page) || []).length; return page; };
  const row = { id, title, status: "PASS", detail: "", said: [], refused: [], seconds: 0 };
  try { row.detail = (await run(at)) || ""; }
  catch (e) { row.status = e instanceof Blocked ? "BLOCKED" : "BROKEN"; row.detail = String((e && e.message) || e).split("\n")[0].slice(0, 500); }
  if (used.page && !used.page.isClosed()) {
    if (row.status !== "PASS") row.said = await words(used.page);
    await sleep(100);
    row.refused = (refused.get(used.page) || []).slice(used.from).slice(-12);
    row.at = new URL(used.page.url()).pathname;
    await used.page.screenshot({ path: path.join(OUT, id + ".png"), fullPage: true }).catch(() => {});
  }
  row.seconds = Math.round((Date.now() - started) / 1000);
  results.push(row);
  console.log(`${id} ${row.status} ${title}${row.detail ? " - " + row.detail : ""}`);
  if (row.status !== "PASS") {
    for (const s of row.said) console.log(`    on the screen: ${s}`);
    for (const r of row.refused) console.log(`    refused: ${r.method} ${r.path} ${r.status} ${r.code}`);
  }
  save();
  return row.status === "PASS";
}
function save() {
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ synthetic: true, acceptance: false, web: WEB, prepared, results }, null, 1));
}
/** Presses a button and waits for the answer to the request it sends. */
async function press(page, button, re, timeout = 30000) {
  const wait = page.waitForResponse(r => r.request().method() === "POST" && re.test(new URL(r.url()).pathname), { timeout });
  wait.catch(() => {});
  await button.click({ timeout: 15000 });
  return wait.catch(() => { throw new Error(`pressing the button sent no request matching ${re.source}`); });
}
async function accepted(response, what) {
  const body = await response.json().catch(() => null);
  must(ok2xx(response), `${what} was refused: ${response.status()} ${body?.code || body?.error || ""}`);
  return body || {};
}

/* ---------------- 01 consultation point, 02 consultation fee ---------------- */
let point = null; // {id, name:{en,fr}}
async function pointThroughTheScreen(at) {
  const page = at(await as(WHO.admin));
  await go(page, ROUTES.settings);
  const area = page.locator('section[aria-labelledby="consultation-heading"]');
  await area.waitFor({ timeout: 30000 });
  await area.getByRole("button", { name: "New consultation point" }).first().click({ timeout: 15000 });
  const form = page.locator("dialog[open]").last();
  await form.getByLabel(/^Code/).fill(POINT.code);
  await form.getByLabel(/^Department/).fill("OPD");
  await form.getByLabel(/^Name in English/).fill(POINT.en);
  await form.getByLabel(/^Name in French/).fill(POINT.fr);
  const made = await accepted(await press(page, form.getByRole("button", { name: "Create point" }), /\/consultation\/points$/), "the new consultation point");
  must(UUID.test(made.pointId || ""), "the new consultation point answered without its number");
  const card = area.locator("li").filter({ has: page.getByRole("heading", { level: 3, name: POINT.en, exact: true }) }).first();
  await card.waitFor({ timeout: 20000 });
  must(await card.getByText("Active", { exact: true }).count() > 0, "the new point is not shown as active");
  point = { id: made.pointId, name: { en: POINT.en, fr: POINT.fr } }; // usable from here, even if the assignment below is refused
  const assign = card.locator("form").filter({ has: page.getByRole("button", { name: "Assign" }) }).first();
  await assign.waitFor({ timeout: 20000 });
  await assign.locator("select").nth(0).selectOption("DOCTOR");
  const people = assign.locator("select").nth(1), doctor = people.locator("option").filter({ hasText: DOCTOR_NAME }).first();
  await doctor.waitFor({ state: "attached", timeout: 15000 }).catch(async () => { throw new Error("the doctor cannot be chosen; the list offers: " + (await people.locator("option").allInnerTexts()).join(", ").slice(0, 300)); });
  await people.selectOption(await doctor.getAttribute("value"));
  await accepted(await press(page, assign.getByRole("button", { name: "Assign" }), /\/consultation\/points\/[^/]+\/staff$/), "assigning the doctor");
  await card.locator("ul li").filter({ hasText: DOCTOR_NAME }).first().waitFor({ timeout: 15000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await card.locator("ul li").filter({ hasText: DOCTOR_NAME }).first().waitFor({ timeout: 30000 });
  return `created "${POINT.en}" and assigned the doctor on the screen; still there after a reload`;
}
/** Only when the screen could not do it: the set-up script of the stack, said in the summary. The later steps then use its point. */
async function preparePoint() {
  try {
    execFileSync(process.execPath, ["deploy/synthetic/e2e/seed-demo-consultation-points.mjs"], { cwd: ROOT, encoding: "utf8", timeout: 180000 });
  } catch (e) { console.log("    set-up route for the consultation point ended with an error: " + String(e.stdout || e.message).slice(-300)); }
  const page = await as(WHO.admin);
  const listed = await page.evaluate(async () => (await fetch("/api/clinical/triage/consultation/points", { cache: "no-store" })).json()).catch(() => null);
  const found = (listed?.points || []).find(p => p.code === "GENERAL_CONSULT_1" && p.active);
  if (!found) return;
  point = { id: found.pointId, name: { en: found.nameEn, fr: found.nameFr } };
  prepared.push("consultation point GENERAL_CONSULT_1 and its staff: seed-demo-consultation-points.mjs, because the screen could not do it");
  save();
}
const feeCard = page => page.locator("section.cx-card").filter({ has: page.getByRole("heading", { level: 2, name: "Consultation fee", exact: true }) }).first();
async function feeThroughTheScreen(at) {
  need(point, "no consultation point to set a fee for (step 01)");
  const maker = at(await as(WHO.feeMaker));
  await go(maker, ROUTES.billingSetup);
  const card = feeCard(maker);
  await card.waitFor({ timeout: 30000 });
  await card.getByRole("button", { name: "Set the consultation fee" }).click({ timeout: 15000 });
  await card.locator("#f_item-q").fill(FEE_ITEM);
  await card.locator(`#f_item option[value="${FEE_ITEM}"]`).waitFor({ state: "attached", timeout: 15000 });
  await card.locator("#f_item").selectOption(FEE_ITEM);
  const choice = card.locator("#f_point option").filter({ hasText: point.name.en }).first();
  await choice.waitFor({ state: "attached", timeout: 15000 });
  await card.locator("#f_point").selectOption(await choice.getAttribute("value"));
  await accepted(await press(maker, card.getByRole("button", { name: "Send for approval" }), /\/config\/service-tariffs$/), "the proposed fee");
  // A different person approves, on their own screen.
  const checker = at(await as(WHO.feeChecker));
  await go(checker, ROUTES.billingSetup);
  const row = feeCard(checker).locator("tbody tr").filter({ hasText: point.name.en }).first();
  await row.waitFor({ timeout: 30000 });
  await accepted(await press(checker, row.getByRole("button", { name: "Second person: approve" }), /\/config\/service-tariffs\/[^/]+\/approve$/), "the approval of the fee");
  await row.getByText("Active", { exact: true }).waitFor({ timeout: 20000 });
  const shown = (await row.innerText()).replace(/\s+/g, " ").trim();
  must(!/No price in force/.test(shown), "the fee is active but has no price in force");
  return `proposed by one person, approved by another: ${shown.slice(0, 160)}`;
}

/* ---------------- 03, 04 reception ---------------- */
const person = (given, lang, dob) => ({ given: given + uniq, lang, dob, arrivalId: "", patientId: "", caseId: "", encounterId: "", sent: false, opened: false, paid: false, triaged: false });
const P1 = person("Amina", "en", "01/02/1986"), P2 = person("Bertrand", "en", "05/06/1979"), P3 = person("Clarisse", "en", "11/09/1991"), PF = person("Delphine", "fr", "20/03/1988"),
  P4 = person("Etienne", "en", "07/07/1969"); // arrives as an emergency: pays later
let documents = 0;
/** Walk-in, registration with document and consent, then "send to the queue". `document` false = "No document presented". */
async function registerAndSend(page, s, { document, consent, emergency = false }) {
  const t = T[s.lang];
  need(point, "no consultation point to send the patient to (step 01)");
  await go(page, "/workforce?desk=arrivals", s.lang);
  await page.locator("[data-reception-walk-in]").click({ timeout: 30000 });
  const walk = page.locator('[data-reception-form="walk-in"]');
  await walk.waitFor({ timeout: 15000 });
  await fieldByLabel(walk, t.fullName).first().fill(`${s.given} SYNTHETIC`);
  const service = fieldByLabel(walk, t.service).first();
  await service.locator(`option[value="${point.id}"]`).waitFor({ state: "attached", timeout: 15000 });
  await service.selectOption(point.id);
  // The reason is asked for only where the point has a written question to keep it in; otherwise the form says that triage asks.
  await walk.locator(".cx-note").waitFor({ timeout: 4000 }).catch(() => {});
  if (await fieldByLabel(walk, t.reason).count()) await fieldByLabel(walk, t.reason).first().fill("SYNTHETIC fever for two days");
  s.arrivalId = (await accepted(await press(page, walk.getByRole("button", { name: t.add, exact: true }), /\/api\/clinical\/triage\/arrivals$/), "the walk-in")).arrivalId;
  must(UUID.test(s.arrivalId || ""), "the walk-in answered without its number");

  await go(page, "/workforce?desk=register&arrival=" + s.arrivalId, s.lang);
  const reg = page.locator("[data-reception-register]");
  await reg.waitFor({ timeout: 30000 });
  await reg.locator("#rx-reg-fn").fill("SYNTHETIC");
  await reg.locator("#rx-reg-gn").fill(s.given);
  await fieldByLabel(reg, t.dobIs).first().selectOption("KNOWN");
  await reg.locator("#rx-reg-dob").fill(s.dob);
  await fieldByLabel(reg, t.sex).first().selectOption("female");
  await fieldByLabel(reg, t.language).first().selectOption(s.lang);
  const type = reg.locator("[data-reception-id-type]"), saveButton = reg.locator("[data-reception-save-patient]");
  await reg.locator("[data-reception-consent]").selectOption(consent);
  let compulsory = "";
  if (document) {
    // The type is compulsory: without it nothing is sent and the screen says why.
    must(await type.inputValue() === "", "a document type is chosen before anyone asked the patient");
    let sentEarly = false;
    const early = r => { if (r.method() === "POST" && /\/api\/registry\/proxy\/register$/.test(new URL(r.url()).pathname)) sentEarly = true; };
    page.on("request", early);
    await saveButton.click();
    await reg.locator('[role="alert"]').first().waitFor({ timeout: 10000 });
    compulsory = (await reg.locator('[role="alert"]').first().innerText()).trim();
    page.off("request", early);
    must(!sentEarly, "the patient was sent for registration without a document type");
    await type.locator('option:not([value=""]):not([value="NONE"])').first().waitFor({ state: "attached", timeout: 15000 });
    await type.selectOption(await type.locator('option:not([value=""]):not([value="NONE"])').first().getAttribute("value"));
    await reg.locator("#rx-reg-idn").fill(`SYN${uniq}${++documents}`.toUpperCase());
    await reg.locator("#rx-reg-iss").fill("SYNTHETIC");
  } else {
    await type.selectOption("NONE");
    must(await reg.locator("#rx-reg-idn").count() === 0, "\"No document presented\" still asks for a document number");
  }
  const consentAnswer = page.waitForResponse(r => r.request().method() === "POST" && /\/api\/privacy\/proxy\/(care-consents|consent-followups)$/.test(new URL(r.url()).pathname), { timeout: 60000 });
  consentAnswer.catch(() => {});
  const register = /\/api\/registry\/proxy\/register$/;
  const answer = page.waitForResponse(r => r.request().method() === "POST" && register.test(new URL(r.url()).pathname), { timeout: 45000 });
  answer.catch(() => {});
  await saveButton.click();
  // An empty consent is asked about once in words (launch test R5, 28 December 2026): the same press again saves.
  if (!consent) {
    const asked = await reg.locator("[data-reception-consent-ask]").waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (asked) await saveButton.click();
  }
  // "This may be the same person": the clerk ticks that it is somebody else, then saves again.
  const sameQuestion = reg.locator('[role="alert"] input[type="checkbox"]');
  const first = await Promise.race([answer.then(() => "sent"), sameQuestion.waitFor({ timeout: 45000 }).then(() => "asked")]).catch(() => "none");
  let registration;
  if (first === "asked") { await sameQuestion.check(); registration = await press(page, saveButton, register); }
  else { must(first === "sent", "saving the patient sent nothing"); registration = await answer; }
  s.patientId = (await accepted(registration, "the registration")).patientId;
  must(UUID.test(s.patientId || ""), "the registration answered without the patient's number");
  // Consent is optional (privacy.careConsentRequired is off by default): left empty, nothing is sent and the visit goes on.
  if (consent) {
    const consentBody = await accepted(await consentAnswer.catch(() => { throw new Error("the patient is registered but no consent was sent"); }), "the consent");
    const wanted = { given: "RECORDED", relative: "RECORDED", refused: "REFUSED" }[consent];
    if (wanted) must(consentBody.state === wanted, `the consent said at the desk is ${consentBody.state}, not ${wanted}`);
    must(consentBody.allowed === true, "the record is closed although this hospital does not require consent");
  }

  // The address names the desk only; the patient travels in the history entry (lib/patient-context/plain-address.ts).
  await page.waitForURL(u => u.searchParams.get("desk") === "identify" && !u.searchParams.has("patient"), { timeout: 20000 });
  await waitUntil(page, id => new URL(window.history.state?.__medicuriaRecord ?? "/", location.origin).searchParams.get("patient") === id, s.patientId, 20000);
  const identify = page.locator("[data-reception-identify-page]");
  await identify.locator("[data-reception-send-queue]").waitFor({ timeout: 20000 });
  // A hospital with one consultation point is not asked which: the list then does not stand on the page.
  if (await identify.locator("[data-reception-service-point]").count()) await identify.locator("[data-reception-service-point]").selectOption(point.id);
  await identify.locator("[data-reception-visit-type]").selectOption(emergency ? "EMERGENCY" : "NEW_PROBLEM");
  await identify.locator("[data-reception-payment-intent]").selectOption(emergency ? "EMERGENCY_PAY_LATER" : "SEND_TO_CASHIER");
  if (emergency) await identify.locator("[data-reception-pay-later]").fill("SYNTHETIC emergency, pays later");
  await accepted(await press(page, identify.locator("[data-reception-send-queue]"), /\/arrivals\/[^/]+\/identify$/), "sending the patient on");
  s.sent = true;
  return compulsory ? `without a document type the screen said: "${compulsory.slice(0, 120)}"` : "";
}
/** The patient's panel at reception, with the consent the service reports there. */
async function patientPanel(page, s) {
  const read = page.waitForResponse(r => r.request().method() === "GET" && /\/api\/privacy\/proxy\/care-consents$/.test(new URL(r.url()).pathname) && r.url().includes(s.patientId), { timeout: 45000 });
  read.catch(() => {});
  await go(page, "/workforce?desk=patients&patient=" + s.patientId, s.lang);
  return accepted(await read.catch(() => { throw new Error("the patient's panel did not read the consent"); }), "reading the consent");
}
async function fullRegistration(at, s, viewport) {
  const page = at(await as(WHO.reception, s.lang, viewport));
  const said = await registerAndSend(page, s, { document: true, consent: "given" });
  const consent = await patientPanel(page, s);
  must(consent.allowed === true && consent.state === "RECORDED", `after the registration the consent is ${consent.state}, allowed ${consent.allowed}`);
  must(await page.locator("section[data-care-consent]").count() === 0, "the patient's panel still warns about the consent");
  return `registered with an identity document, consent RECORDED at once, sent to the queue; ${said}`;
}

/* ---------------- 05 triage ---------------- */
async function triageRow(page, s) {
  return until(`${s.given} in the waiting list`, async () => {
    const row = page.locator('[data-nurse-triage-list] tbody tr[data-case-id]').filter({ hasText: is(s.given) }).first();
    if (await row.isVisible().catch(() => false)) return row;
    await sleep(3000);
    if (await row.isVisible().catch(() => false)) return row;
    await page.reload({ waitUntil: "domcontentloaded" });
    return null;
  }, 45000);
}
/** Presses Triage on the patient's row; the card opens. The words shown beside it say whether the fee is still unpaid. */
async function openCard(page, s) {
  await go(page, ROUTES.triage, s.lang);
  const row = await triageRow(page, s);
  await row.locator("[data-nurse-triage-start]").click({ timeout: 15000 });
  const card = page.locator("form[data-nurse-triage-card]");
  await card.waitFor({ timeout: 30000 });
  must(!/[0-9a-f]{8}-[0-9a-f]{4}-/i.test(page.url()), "the long number of the case is shown in the address");
  s.caseId = await page.evaluate(() => new URL(window.history.state?.__medicuriaRecord ?? "/", location.origin).searchParams.get("case")) || s.caseId;
  await sleep(1500);
  // An unpaid routine patient: the card itself says so before anything can be typed.
  const toast = (await page.locator("[data-nurse-triage-toast], [data-triage-waits-payment]").allInnerTexts()).join(" ").replace(/\s+/g, " ").trim();
  return { card, toast };
}
async function nurseOpens(at, s, viewport) {
  need(s.sent, `${s.given} was not sent to the queue`);
  const page = at(await as(WHO.nurse, s.lang, viewport));
  const { toast } = await openCard(page, s);
  s.opened = true;
  must(T[s.lang].unpaid.test(toast), `the card opened but does not say that the fee is still to be paid (it says "${toast || "nothing"}")`);
  must(await page.locator("#nt-cc").count() === 0, "the nurse can fill in a form that would be refused for the unpaid fee");
  must(await page.locator("form [data-triage-to-cashier]").isVisible(), "the card has no button that sends the patient to the cashier");
  return `the patient is in the waiting list; the card opens and says: "${toast.slice(0, 160)}"`;
}
async function nurseSigns(at, s, viewport) {
  need(s.opened, "the triage card of this patient never opened");
  need(s.paid, "the consultation fee was not taken, and a routine patient waits for it");
  const t = T[s.lang], page = at(await as(WHO.nurse, s.lang, viewport));
  // The payment reaches triage by a hand-off between two services, so the list is asked again for a while.
  const card = await until("the paid fee at triage", async () => { const o = await openCard(page, s); return t.unpaid.test(o.toast) ? null : o.card; }, 90000, 4000);
  await card.locator("#nt-arr").selectOption("0");
  await card.locator("#nt-cc").fill("Fever and headache for two days (SYNTHETIC)");
  await card.locator("#nt-ds").selectOption("none");
  await card.locator("#nt-al").selectOption("none");
  if (await card.locator("#nt-pg option").count() > 1) await card.locator("#nt-pg").selectOption("no");
  for (const [id, value] of Object.entries({ t: "36.8", sys: "122", dia: "78", hr: "78", rr: "16", o2: "98" })) await card.locator("#nt-" + id).fill(value);
  await card.locator("#nt-oxygen").selectOption("ROOM_AIR");
  // All readings are normal, so the routine priority is allowed.
  const routine = await card.locator("#nt-ac").evaluate(e => [...e.options].find(o => /routine|non.?urgent|standard/i.test(o.text + " " + o.value))?.value || "");
  must(routine, "no routine priority is offered on the card");
  await card.locator("#nt-ac").selectOption(routine);
  await card.locator("#nt-to").selectOption(point.id);
  await card.locator('button[type="submit"]').click();
  await page.locator("[data-nurse-triage-toast]").filter({ hasText: t.signed }).first().waitFor({ timeout: 45000 })
    .catch(async () => { throw new Error(`the triage was not signed; the screen says: "${(await page.locator("[data-nurse-triage-toast]").allInnerTexts()).join(" ").trim() || "nothing"}"`); });
  s.triaged = true;
  const answer = (await page.locator("[data-nurse-triage-toast]").allInnerTexts()).join(" ");
  must(!/priority not recorded|priorité non enregistrée/i.test(answer), `the triage is signed but the chosen priority was lost; the screen says: "${answer.trim()}"`);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator('[data-nurse-triaged] tr').filter({ hasText: is(s.given) }).first().waitFor({ timeout: 30000 });
  const level = page.locator('[data-nurse-triaged] tr').filter({ hasText: is(s.given) }).first().locator("td").nth(3);
  must(/[a-z]/i.test(await level.innerText()), "the priority of the signed triage is not shown under those triaged today");
  return "vital signs and priority recorded, triage signed; after a reload the patient is under those triaged today with the priority";
}

/* ---------------- 06 cashier ---------------- */
async function takeFee(at, s) {
  need(s.opened, "the nurse has not opened this patient, so no fee has arisen");
  const page = at(await as(WHO.cashier));
  await go(page, ROUTES.cashier);
  const amount = await until(`the consultation fee of ${s.given} at the cashier desk`, () => takePayment(page, s.given, 3000), 90000, 1000);
  s.paid = true;
  await receiptShown(page, s);
  return `fee ${amount} taken in cash; the receipt is shown with the patient's name`;
}
/** After a payment the receipt opens at the desk, over the list; closing it leaves the cashier ready for the next patient. */
async function receiptShown(page, s) {
  const paper = page.locator("[data-print-preview]");
  await paper.frameLocator("iframe").locator("body").filter({ hasText: is(s.given) }).waitFor({ timeout: 20000 })
    .catch(() => { throw new Error("the money was taken but the receipt with the patient's name is not shown"); });
  await paper.getByRole("button", { name: "Close", exact: true }).click();
}

/** Everything the patient owes now, until `settled` says so: orders of several departments may reach the desk one after the other. */
async function payEverything(at, s, settled) {
  const page = at(await as(WHO.cashier)), taken = [];
  await until(`${s.given}'s orders at the cashier desk, paid`, async () => {
    await go(page, ROUTES.cashier);
    const amount = await takePayment(page, s.given);
    if (amount) { taken.push(amount); await receiptShown(page, s); return false; }
    return taken.length > 0 && await settled();
  }, 240000, 4000);
  return "taken in cash: " + taken.join(", ");
}

/* ---------------- 07 doctor ---------------- */
const chartShown = page => page.locator("section.cvw").first();
async function startConsultation(at, s, viewport) {
  need(s.triaged, "this patient's triage is not signed, so the patient is not in the doctor's queue");
  const page = at(await as(WHO.doctor, s.lang, viewport));
  await go(page, ROUTES.doctor, s.lang);
  const row = page.locator("section[data-consultation-queue] tr[data-state]").filter({ hasText: is(s.given) }).first();
  await until(`${s.given} in the doctor's queue`, async () => {
    if (await row.isVisible().catch(() => false)) return true;
    await sleep(2500);
    if (await row.isVisible().catch(() => false)) return true;
    await page.reload({ waitUntil: "domcontentloaded" });
    return false;
  }, 45000);
  const started = await accepted(await press(page, row.getByRole("button", { name: T[s.lang].consult, exact: true }), /\/consultation\/queue\/[^/]+$/), "starting the consultation");
  must(UUID.test(started.encounterId || ""), `the consultation started without a visit (state ${started.state})`);
  s.encounterId = started.encounterId;
  await page.waitForURL(u => u.pathname === ROUTES.chart, { timeout: 30000 });
  return page;
}
/** Opens the doctor's page afresh; it must bring back the consultation in progress, by itself or from the list of the doctor's own consultations. */
async function reopenChart(page, s) {
  await go(page, ROUTES.chart, s.lang);
  await until("the consultation in progress after opening the page again", async () => {
    if (await chartShown(page).isVisible().catch(() => false)) return (await page.locator("main").innerText()).toLowerCase().includes(s.given.toLowerCase());
    const mine = page.locator("[data-own-consultations] tr").filter({ hasText: is(s.given) }).first();
    if (await mine.isVisible().catch(() => false)) await mine.getByRole("button").first().click().catch(() => {});
    return false;
  }, 60000, 1000);
}
/** A tab of the full record: the consultation is one page, and "Full record" on the patient's card opens the rest. */
async function openTab(page, tab) {
  const link = page.locator("#chart-tab-" + tab);
  if (!await link.isVisible().catch(() => false)) await page.locator("[data-patient-summary-card] button[aria-expanded][aria-controls]").first().click({ timeout: 20000 });
  await link.click({ timeout: 20000 });
}
async function consultation(at, s, viewport) {
  const page = await startConsultation(at, s, viewport);
  await page.locator('[data-visit-status="ready"]').first().waitFor({ state: "attached", timeout: 45000 });
  await chartShown(page).waitFor({ timeout: 30000 });
  await page.locator("main").getByText(is(s.given)).locator("visible=true").first().waitFor({ timeout: 20000 });
  return "the patient was in the queue; Consult opened the chart of this patient";
}
async function writeNote(at, s, viewport) {
  need(s.encounterId, "the consultation did not start");
  const t = T[s.lang], page = at(await as(WHO.doctor, s.lang, viewport));
  await reopenChart(page, s);
  await onePage(page);
  await page.locator('button[data-open-drawer="note"]').first().click({ timeout: 15000 });
  s.note = `Training note ${s.given}`;
  const drawer = page.locator('[data-clinical-drawer="note"]'); // the page itself has a field with the same name
  await drawer.getByRole("textbox", { name: t.noteTitle }).fill(s.note);
  await drawer.getByRole("textbox", { name: t.noteText }).fill("Fever and headache for two days. SYNTHETIC.");
  await drawer.getByRole("button", { name: t.noteSave, exact: true }).click();
  await page.locator('[role="status"]').filter({ hasText: t.noteSaved }).first().waitFor({ timeout: 45000 });
  // The save must survive: the page is opened again and the note read from the server.
  await reopenChart(page, s);
  await openTab(page, "notes");
  await page.locator(".cvw-note-title").filter({ hasText: s.note }).first().waitFor({ timeout: 30000 });
  s.noted = true;
  return "note saved as a draft; it is still in the chart after the page is opened again";
}
/** From the chart to the note's own page, as the doctor does. */
async function openNotePage(page, s) {
  await reopenChart(page, s);
  await openTab(page, "notes");
  const card = page.locator(".cvw-note-card").filter({ hasText: s.note }).first();
  await card.waitFor({ timeout: 30000 });
  await card.locator("a").first().click();
  await page.waitForURL(u => /\/clinical-notes\/note-/.test(u.pathname), { timeout: 20000 });
  await page.locator(".syn-note-head").waitFor({ timeout: 45000 });
}
async function pressSign(page) {
  await page.getByRole("button", { name: "Sign note", exact: true }).click({ timeout: 20000 });
  const sure = page.locator("dialog[open]").last();
  await accepted(await press(page, sure.getByRole("button", { name: "Sign note", exact: true }), /\/api\/clinical\/longitudinal\/.+\/commands$/), "signing the note");
}
/** The hospital's default (note.second_review_required = off) is that the doctor signs alone. */
async function signAlone(at, s) {
  need(s.noted, "there is no saved note to sign");
  const page = at(await as(WHO.doctor));
  await openNotePage(page, s);
  if (!/note-signing-review/.test(page.url())) {
    await page.locator('[data-m05-target="M05-S04"]').first().click({ timeout: 15000 });
    await page.waitForURL(u => u.pathname === ROUTES.noteReview, { timeout: 20000 });
    await page.locator(".syn-note-head").waitFor({ timeout: 45000 });
  }
  const sign = page.getByRole("button", { name: "Sign note", exact: true });
  await sign.waitFor({ timeout: 15000 });
  await sleep(2000);
  must(await sign.isEnabled(), "the doctor cannot sign the own note alone: \"Sign note\" stays off on a draft, although a second review is not required by default");
  await pressSign(page);
  s.signed = true;
  return "the doctor signed the own note";
}
/** The route with a colleague: request review, the colleague marks it ready, the author signs. */
async function signWithColleague(at, s) {
  need(s.noted, "there is no saved note to sign");
  if (s.signed) return "not needed: the doctor signed alone";
  const command = /\/api\/clinical\/longitudinal\/.+\/commands$/;
  let page = at(await as(WHO.doctor));
  await openNotePage(page, s);
  const reviewer = page.getByLabel("Reviewer").first(), colleague = reviewer.locator("option").filter({ hasText: COLLEAGUE_NAME }).first();
  await colleague.waitFor({ state: "attached", timeout: 20000 });
  await reviewer.selectOption(await colleague.getAttribute("value"));
  await accepted(await press(page, page.getByRole("button", { name: "Request review", exact: true }), command), "asking for the review");

  const second = at(await as(WHO.colleague));
  await go(second, ROUTES.noteReview);
  await second.locator("#note-patient-name").fill(`${s.given} SYNTHETIC`);
  await second.locator('[data-patient-picker="note-patient"]').getByRole("button").first().click();
  await second.locator(`#note-patient option[value="${s.patientId}"]`).waitFor({ state: "attached", timeout: 20000 });
  await second.locator("#note-patient").selectOption(s.patientId);
  // One visit opens by itself; with several the colleague chooses this one.
  const visit = second.locator("#note-encounter");
  await Promise.race([second.locator(".syn-note-head").waitFor({ timeout: 25000 }), visit.locator(`option[value="${s.encounterId}"]`).waitFor({ state: "attached", timeout: 25000 })]).catch(() => {});
  if (await visit.isVisible().catch(() => false)) await visit.selectOption(s.encounterId).catch(() => {});
  await second.locator(".syn-note-head").waitFor({ timeout: 30000 });
  await accepted(await press(second, second.getByRole("button", { name: "Mark ready to sign", exact: true }), command), "marking the note ready");

  page = at(await as(WHO.doctor));
  await openNotePage(page, s);
  await pressSign(page);
  await reopenChart(page, s);
  await openTab(page, "notes");
  await page.locator(".cvw-note-card").filter({ hasText: s.note }).filter({ hasText: /Signed/i }).first().waitFor({ timeout: 30000 });
  s.signed = true;
  return "a colleague reviewed it and the doctor signed; the chart shows it as signed after the page is opened again";
}
/** The one-page view of the consultation, after coming back from the full record when that is open. */
async function onePage(page) {
  const back = page.locator("[data-back-consultation]");
  if (await back.isVisible().catch(() => false)) await back.click();
}
/** Searches in a drawn box (4 prescription "rx", 5 laboratory "lab", 6 imaging "img") and chooses the line, as the doctor does. */
async function pickInBox(page, kind, search, name) {
  await onePage(page);
  const box = page.locator(`[data-pick="${kind}"]`).first(), field = box.getByRole("combobox");
  await field.click({ timeout: 20000 });
  await field.fill(search);
  const option = box.getByRole("option").filter({ hasText: is(name) }).first();
  await option.waitFor({ timeout: 25000 }).catch(async () => { throw new Error(`"${name}" is not found in the box; it says "${oneLine(await box.innerText().catch(() => "")).slice(0, 200) || "nothing"}"`); });
  await option.click();
  if (kind === "lab") await field.press("Escape"); // several tests can be ticked, so only this list stays open
}
/** The line of a request already sent, in its box, after the page is opened again. */
async function stillInBox(page, s, card, name) {
  await reopenChart(page, s);
  await onePage(page);
  await page.locator(`[data-consult-card="${card}"] li`).filter({ hasText: is(name) }).first().waitFor({ timeout: 30000 })
    .catch(() => { throw new Error(`${name} was sent but is not in its box after the page is opened again`); });
}
async function orderTest(at, s) {
  need(s.encounterId, "the consultation did not start");
  const page = at(await as(WHO.doctor));
  await reopenChart(page, s);
  await pickInBox(page, "lab", "glucose", LAB_TEST);
  const order = await accepted(await press(page, page.locator("[data-send-requests]").first(), /\/api\/lab\/proxy\/orders$/), "the laboratory order");
  s.orderedAt = Date.now(); s.orderId = order.id || order.orderId || "ordered";
  await page.locator('[data-page-says]').filter({ hasText: /Laboratory order sent to the laboratory\./ }).first().waitFor({ timeout: 15000 });
  await stillInBox(page, s, "lab", LAB_TEST);
  await openTab(page, "diagnostics");
  await page.locator("#chart-panel-diagnostics article").filter({ hasText: LAB_TEST }).first().waitFor({ timeout: 30000 });
  return `one test ordered (${LAB_TEST}); it is still on the page and in the full record after the page is opened again`;
}

/* ---------------- 08 laboratory ---------------- */
const labStep = page => page.locator('[role="dialog"][aria-labelledby="lab-step-title"]');
/** Opens the patient's order from a laboratory list by its action button. `chip` = the filter to choose first. */
async function openOrder(page, route, s, action, chip) {
  await go(page, route);
  await page.locator("section[data-lab-page]").waitFor({ timeout: 30000 });
  if (chip) await page.getByRole("button", { name: chip }).first().click({ timeout: 15000 });
  // The innermost box that holds both the patient's name and this button is the patient's row.
  const button = () => page.getByRole("button", { name: action, exact: true });
  const row = page.locator("section[data-lab-page] div").filter({ hasText: is(s.given) }).filter({ has: button() }).last();
  await row.waitFor({ timeout: 30000 }).catch(() => { throw new Error(`the laboratory list shows no "${action}" for ${s.given}`); });
  await row.getByRole("button", { name: action, exact: true }).first().click();
  const box = labStep(page);
  await box.waitFor({ timeout: 15000 });
  return box;
}
/** The payment words on the patient's row of the laboratory list, read again from the server. */
async function labPayment(page, s) {
  await go(page, ROUTES.labOrders);
  await page.locator("section[data-lab-page]").waitFor({ timeout: 30000 });
  const tag = page.locator("section[data-lab-page] div").filter({ hasText: is(s.given) }).filter({ has: page.locator("[data-payment]") }).last().locator("[data-payment]").first();
  return await tag.waitFor({ timeout: 10000 }).then(() => tag.getAttribute("data-payment"), () => "");
}
/** Fills the collection form and presses "Collected"; returns the server's answer. */
async function pressCollected(at, s) {
  const page = at(await as(WHO.collector));
  // The collection time is offered to the minute and the service refuses one before the request: the visit goes on in the next minute, as it would at a hospital.
  const nextMinute = (Math.floor(s.orderedAt / 60000) + 1) * 60000 + 2000 - Date.now();
  if (nextMinute > 0) await sleep(nextMinute);
  const box = await openOrder(page, ROUTES.labOrders, s, "Collect");
  // The panel reads the sample first ("Loading…"), then shows its number.
  await box.getByText(/LAB[A-HJ-NP-Z2-9]{10}/).first().waitFor({ timeout: 20000 }).catch(() => {});
  const read = (await box.innerText()).match(/LAB[A-HJ-NP-Z2-9]{10}/);
  must(read, "the collection panel shows no specimen number");
  s.accession = read[0];
  await box.getByLabel("Full name", { exact: true }).check();
  await box.getByLabel("Date of birth", { exact: true }).check();
  await box.locator("#lc-cont").fill("Grey top tube");
  await box.locator("#lc-read").fill(s.accession);
  return press(page, box.getByRole("button", { name: "Collected", exact: true }), /\/specimens\/[^/]+\/collect$/);
}
/** An answer that must be the refusal of an unpaid service, and the words the screen then shows. */
async function refusedUnpaid(response, page, what) {
  const body = await response.json().catch(() => ({}));
  must(!ok2xx(response), `${what} was accepted although it is not paid`);
  // "payment_price_missing" is the same wait, in the moment before the bill has reached the cashier.
  must(heldForPayment(body), `${what} was refused, but for ${response.status()} ${body.code || body.error || ""}`);
  const said = page.getByText(/Waiting for payment: send the patient to the cashier|Waiting for the bill/).locator("visible=true").first();
  await said.waitFor({ timeout: 10000 });
  must(await page.locator('[role="alert"]:visible').filter({ hasText: /Waiting for/ }).count() === 0, `${what}: the wait for the cashier is shown as an error`);
}
async function sampleRefusedUnpaid(at, s) {
  need(s.orderId, "no laboratory order was sent");
  const page = at(await as(WHO.collector));
  // The order reaches billing by a hand-off between two services: "No price yet" may be shown for a moment.
  await until("\"Not paid\" on the laboratory order", async () => await labPayment(page, s) === "unpaid", 90000, 3000);
  await refusedUnpaid(await pressCollected(at, s), page, "taking the sample");
  return "the laboratory list says Not paid; the sample is refused and the screen sends the patient to the cashier";
}
async function collectSample(at, s) {
  need(s.orderId, "no laboratory order was sent");
  must(!s.payLater || await labPayment(at(await as(WHO.collector)), s) !== "paid", "the order of a patient who pays later is shown as paid");
  await accepted(await pressCollected(at, s), "the collection");
  s.collected = true;
  return "the order is in the laboratory list; the sample is collected after two identity checks and the label read";
}
async function receiveAndEnter(at, s) {
  need(s.collected, "the sample was not collected");
  const page = at(await as(WHO.technician));
  let box = await openOrder(page, ROUTES.labOrders, s, "Receive");
  await box.locator("#lr-read").waitFor({ timeout: 20000 });   // the panel reads the sample first; the boxes come with it
  for (const check of await box.locator('input[type="checkbox"]').all()) await check.check();
  await box.locator("#lr-read").fill(s.accession);
  await accepted(await press(page, box.getByRole("button", { name: "Record receipt", exact: true }), /\/specimens\/[^/]+\/receive$/), "the receipt");
  box = await openOrder(page, ROUTES.labBench, s, "Enter result");
  await box.locator('input[id^="le-SYNTH-GLU"]').first().fill(LAB_VALUE.replace(".", ","));   // typed as staff type it here, with a comma
  const unit = box.getByLabel("Unit", { exact: true }).first();
  await sleep(1500); // the unit comes from the reference range, read after the panel opens
  if (!(await unit.inputValue())) await unit.fill("mmol/L");
  await accepted(await press(page, box.getByRole("button", { name: "Submit for verification", exact: true }), /\/specimens\/[^/]+\/results$/), "the result");
  s.entered = true;
  // The person who entered it is told that somebody else must validate it, and gets no Verify button.
  box = await openOrder(page, ROUTES.labBench, s, "Validate");
  await box.getByText(/another qualified person must validate them/).waitFor({ timeout: 15000 });
  must(await box.getByRole("button", { name: "Verify", exact: true }).count() === 0, "the person who entered the result may verify it");
  return `received by a second person, result ${LAB_VALUE} entered; the same person cannot validate it`;
}
async function validateAndRelease(at, s) {
  need(s.entered, "no result was entered");
  const page = at(await as(WHO.validator));
  let box = await openOrder(page, ROUTES.labBench, s, "Validate");
  await accepted(await press(page, box.getByRole("button", { name: "Verify", exact: true }), /\/results\/[^/]+\/verifications$/), "the validation");
  box = await openOrder(page, ROUTES.labOrders, s, "Release", /^Received \(/);
  await accepted(await press(page, box.getByRole("button", { name: "Release to doctor", exact: true }), /\/orders\/[^/]+\/report$/), "the release");
  s.released = true;
  return "validated by a person who neither collected nor entered it, then released to the doctor";
}
/** "Sign and finish" on the consultation page is one press. Only when the record leaves something to read (here for example no diagnosis) does the list
 * "Before you finish" open, with one button of the same name. The visit then leaves the doctor's own consultations. */
async function finishVisit(at, s) {
  need(s.signed && s.released, "the note is not signed or the result is not released");
  const page = at(await as(WHO.doctor));
  await reopenChart(page, s);
  const done = page.waitForResponse(r => r.request().method() === "POST" && /\/consultation\/queue\/[^/]+$/.test(new URL(r.url()).pathname), { timeout: 60000 });
  done.catch(() => {}); // a failure is reported where it is awaited
  await page.locator("#cvw-finish").getByRole("button", { name: "Sign and finish", exact: true }).click({ timeout: 20000 });
  const list = page.locator("[data-finish-gates]");
  const first = await Promise.race([done.then(() => "finished"), list.waitFor({ timeout: 60000 }).then(() => "list", () => "none")]);
  if (first === "list") {
    must(await list.locator("[data-critical-seen]").count() === 0, "a critical result is open for this patient, which this journey never made");
    await list.getByRole("button", { name: "Sign and finish", exact: true }).click({ timeout: 30000 });
  }
  await accepted(await done, "finishing the consultation");
  await page.waitForURL(u => u.pathname !== ROUTES.chart, { timeout: 30000 });
  return "the consultation is finished and the doctor is back at the queue";
}
async function doctorSeesResult(at, s) {
  need(s.released, "no result was released");
  const page = at(await as(WHO.doctor));
  await reopenChart(page, s);
  await openTab(page, "diagnostics");
  const value = page.locator("#chart-panel-diagnostics article").filter({ hasText: LAB_TEST }).locator("td strong").filter({ hasText: new RegExp("^\\s*" + reEsc(LAB_VALUE) + "0*\\s*$") }).first();
  await value.waitFor({ timeout: 30000 });
  return `the chart shows ${LAB_TEST} ${LAB_VALUE}`;
}

/* ---------------- 08e, 08f two medicines, from the doctor to the pharmacy ---------------- */
/** Chooses in a list; when it cannot, the error names what the list offered. */
async function choose(select, value, what) {
  await select.selectOption(value, { timeout: 20000 }).catch(async () => {
    const offered = (await select.locator("option").allInnerTexts().catch(() => [])).join(", ").slice(0, 200);
    throw new Error(`${what} (${value}) cannot be chosen; the list offers: ${offered || "nothing, or there is no list"}`);
  });
}
/** A published list is asked for only when more than one fits (or none is known by its name); with one fitting list its values are offered at once. */
async function chooseList(drawer, part, value, what) {
  const lists = drawer.locator(`#cvw-rx-${part}-s`), values = drawer.locator(`#cvw-rx-${part}-c option:not([value=""])`);
  await lists.or(values).first().waitFor({ state: "attached", timeout: 20000 }).catch(() => { throw new Error(`${what}: neither the list nor its values are on the form`); });
  if (await lists.count()) await choose(lists, value, what);
}
/** The requests the server refused on this page since `from`, with their codes. */
async function refusals(page, from) {
  await sleep(200); // the code is read from the answer's body
  return (refused.get(page) || []).slice(from).map(n => `${n.method} ${n.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "...")} ${n.status} ${n.code}`.trim()).join(", ") || "none";
}
const oneLine = text => String(text || "").replace(/\s+/g, " ").trim();
/** One prescription in the consultation's own form, signed and sent by the doctor in one press. */
async function prescribeOne(page, s, name) {
  await reopenChart(page, s);
  // Choosing the medicine in box 4 opens its form with the medicine already chosen.
  await pickInBox(page, "rx", name, name);
  const drawer = page.locator('[data-clinical-drawer="rx"]');
  await drawer.waitFor({ timeout: 20000 });
  // Allergies nobody recorded yet: the doctor asked the patient and says "none known"; the answer is saved in the record at once.
  const askedNone = drawer.locator("#cvw-rx-al-none"), noAllergy = drawer.getByText(/No active allergy is recorded for this patient/);
  await askedNone.or(noAllergy).first().waitFor({ timeout: 30000 }).catch(() => { throw new Error(`${name}: the allergies of the patient are neither read nor asked on the form`); });
  if (await askedNone.isVisible()) {
    await accepted(await press(page, askedNone, /\/api\/allergies\/proxy\/assess\/[^/]+$/), `${name}: "no known allergies"`);
    await noAllergy.waitFor({ timeout: 20000 });
  }
  // The medicine picked on the page is named on the form and is not asked for again.
  const chosen = drawer.locator("[data-rx-chosen]");
  await chosen.filter({ hasText: is(name) }).waitFor({ timeout: 20000 })
    .catch(async () => { throw new Error(`${name} was chosen in the box, but the form holds "${oneLine((await chosen.allInnerTexts()).join(", ")) || "no medicine"}"`); });
  await drawer.getByLabel(/^Dose/).first().fill("500");
  await chooseList(drawer, "u", RX.units, "the unit list");
  await choose(drawer.locator("#cvw-rx-u-c"), "MG", "the dose unit");
  await choose(drawer.locator("#cvw-rx-r"), "ORAL", "the route");
  await chooseList(drawer, "q", RX.frequencies, "the frequency list");
  await choose(drawer.locator("#cvw-rx-q-c"), "THREE_TIMES_DAILY", "the frequency");
  await drawer.locator("#cvw-rx-qty").fill(RX.quantity);
  await chooseList(drawer, "n", RX.units, "the dispensing unit list");
  await choose(drawer.locator("#cvw-rx-n-c"), "UNIT", "the dispensing unit");
  await drawer.getByLabel(/^Indication/).first().fill("SYNTHETIC fever and headache");
  // With no interaction list at the hospital the form asks the doctor for this tick; with one it does not.
  const interactions = drawer.locator("#cvw-rx-ix");
  if (await interactions.waitFor({ timeout: 10000 }).then(() => true, () => false)) await interactions.check();

  const from = (refused.get(page) || []).length, said = drawer.locator(".cvw-drawer-ok, .cvw-drawer-err").first();
  const answer = await press(page, drawer.getByRole("button", { name: "Prescribe and send to pharmacy", exact: true }), /\/api\/medication\/proxy\/draft$/)
    .catch(async e => { throw new Error(`${name}: ${e.message.split("\n")[0]}; the form says "${oneLine(await said.innerText({ timeout: 1000 }).catch(() => "")) || "nothing"}"`); });
  const orderId = (await accepted(answer, `the prescription of ${name}`)).orderId;
  must(UUID.test(orderId || ""), `the prescription of ${name} answered without its number`);
  await said.waitFor({ timeout: 45000 }).catch(() => { throw new Error(`${name}: the draft was saved but the form never said whether it was sent`); });
  const words = oneLine(await said.innerText());
  must(/Prescription sent to the pharmacy\./.test(words), `${name} was not signed and sent; the form says "${words.slice(0, 200)}"; refused: ${await refusals(page, from)}`);
  return { name, orderId };
}
async function prescribeTwo(at, s) {
  need(s.encounterId, "the consultation did not start");
  const page = at(await as(WHO.doctor));
  s.medicines = [];
  for (const name of RX.medicines) s.medicines.push(await prescribeOne(page, s, name));
  must(s.medicines[0].orderId !== s.medicines[1].orderId, "both medicines answered with the same prescription number");
  await reopenChart(page, s);
  await openTab(page, "meds");
  const shown = [];
  for (const m of s.medicines) {
    const row = page.locator("#chart-panel-meds tbody tr").filter({ hasText: is(m.name) }).first();
    await row.waitFor({ timeout: 30000 }).catch(() => { throw new Error(`${m.name} was sent but is not in the chart after the page is opened again`); });
    const text = oneLine(await row.innerText());
    must(/Authorized/i.test(text), `${m.name} is in the chart but not as signed: "${text.slice(0, 200)}"`);
    shown.push(text.slice(0, 120));
  }
  s.prescribed = true;
  return `the doctor alone signed and sent both; after the page is opened again the chart shows: ${shown.join(" | ")}`;
}
/** The prescription's row in the pharmacist's queue, found by the patient's name and the short number the queue shows. */
async function pharmacyRow(page, s, m) {
  await go(page, ROUTES.pharmacy);
  await page.locator('[data-pharmacy-page="queue"]').waitFor({ timeout: 30000 });
  await page.getByLabel("Search this list", { exact: true }).first().fill(s.given);
  const row = page.locator('[data-pharmacy-page="queue"] tbody tr[data-row]').filter({ hasText: is(s.given) }).filter({ hasText: is(m.orderId.slice(0, 8)) }).first();
  return await row.waitFor({ timeout: 10000 }).then(() => row, () => null);
}
/** "Dispense" on the row, the checks on the drawer, then "Reserve stock and mark ready": the medication service releases it or says why not. */
async function releaseOne(page, s, m) {
  const row = await pharmacyRow(page, s, m);
  must(row, "it is no longer in the queue");
  const dispense = row.getByRole("button", { name: "Dispense", exact: true });
  must(await dispense.count(), `the row offers no "Dispense": "${oneLine(await row.innerText()).slice(0, 160)}"`);
  await dispense.click({ timeout: 15000 });
  const drawer = page.locator('[data-testid="pharmacy-dispense-drawer"]');
  // A line with nothing open (no missing payment, no allergy, no hold) opens on the one-screen sheet of the patient's whole prescription
  // (DispenseSheet.tsx); "Step by step" on the medicine's line there opens the form with the checks, which this journey fills.
  const sheetLine = page.locator('[data-testid="pharmacy-dispense-sheet"] [data-sheet-line]').filter({ hasText: is(m.name) }).first();
  await drawer.or(sheetLine).first().waitFor({ timeout: 20000 }).catch(() => { throw new Error("neither the form nor the one-screen sheet opens on this medicine"); });
  if (await sheetLine.count())
    await sheetLine.getByRole("button", { name: "Step by step", exact: true }).click({ timeout: 20000 }).catch(() => { throw new Error('the one-screen sheet offers no "Step by step" on this medicine'); });
  await drawer.filter({ hasText: is(m.name) }).waitFor({ timeout: 20000 }).catch(() => { throw new Error("the drawer does not open on this medicine"); });
  for (const check of ["Product checked", "Label checked"])
    await drawer.getByLabel(check, { exact: true }).check({ timeout: 20000 }).catch(() => { throw new Error(`the preparation check "${check}" is not offered`); });
  const interaction = drawer.getByLabel("I reviewed this interaction", { exact: true });
  if (await interaction.waitFor({ timeout: 10000 }).then(() => true, () => false)) await interaction.check();
  const from = (refused.get(page) || []).length, ready = drawer.getByRole("button", { name: "Reserve stock and mark ready", exact: true });
  await ready.click({ timeout: 20000 }).catch(async () => {
    const why = await ready.evaluate(e => document.getElementById(e.getAttribute("aria-describedby") || "")?.textContent || "", null, { timeout: 1000 }).catch(() => "the button is not there");
    throw new Error(`"Reserve stock and mark ready" cannot be pressed: ${oneLine(why) || "no reason given"}`);
  });
  await until("an answer to \"Reserve stock and mark ready\"", async () => {
    const no = oneLine((await drawer.locator('[role="alert"]').allInnerTexts().catch(() => [])).join(" "));
    if (no) throw new Error(`not released; the drawer says "${no.slice(0, 160)}"; refused: ${await refusals(page, from)}`);
    const told = oneLine((await page.locator('[role="status"]').allInnerTexts().catch(() => [])).join(" "));
    if (/Sent for second check/.test(told)) throw new Error("it was sent for a second check, although it is not a controlled medicine");
    return /Stock reserved\. Ready to hand over/.test(told);
  }, 60000, 300);
}
/** Opens "Hand over" on the row and fills it; returns the server's answer. */
async function pressHandOver(page, s, m) {
  const row = await pharmacyRow(page, s, m);
  must(row, `${m.name} is not in the queue`);
  await row.getByRole("button", { name: "Hand over", exact: true }).click({ timeout: 15000 });
  const drawer = page.locator('[data-testid="pharmacy-dispense-drawer"]');
  await fieldByLabel(drawer, "Received by").selectOption("The patient", { timeout: 20000 });
  const check = fieldByLabel(drawer, "Identity check");
  await check.locator('option:not([value=""])').first().waitFor({ state: "attached", timeout: 15000 });
  await check.selectOption(await check.locator('option:not([value=""])').first().getAttribute("value"));
  await drawer.getByLabel("Instructions explained to the patient", { exact: true }).check();
  return press(page, drawer.getByRole("button", { name: "Hand over and print label", exact: true }), /\/dispenses\/[^/]+\/handover$/);
}
async function medicineRefusedUnpaid(at, s) {
  need(s.prepared, "the medicines were not prepared (step 08f)");
  const page = at(await as(WHO.pharmacist));
  for (const m of s.medicines) {
    await until(`"Not paid" on ${m.name}`, async () => { const row = await pharmacyRow(page, s, m); return row && /Not paid/.test(await row.innerText()); }, 90000, 3000);
    await refusedUnpaid(await pressHandOver(page, s, m), page, `handing over ${m.name}`);
  }
  return "both were prepared unpaid, the queue says Not paid, and neither can be handed over";
}
async function handOverBoth(at, s) {
  need(s.prepared, "the medicines were not prepared");
  need(s.medicinesPaid || s.payLater, "the medicines were not paid");
  const page = at(await as(WHO.pharmacist));
  for (const m of s.medicines) await accepted(await pressHandOver(page, s, m), `handing over ${m.name}`);
  return "both are handed over " + (s.payLater ? "without payment" : "after the payment");
}
const medicinesPaid = async s => {
  const page = await as(WHO.pharmacist);
  for (const m of s.medicines) { const row = await pharmacyRow(page, s, m); if (!row || !/Paid · not dispensed/.test(await row.innerText())) return false; }
  return s.medicinesPaid = true;
};

/* ---------------- 08i a scan: paid before the check-in ---------------- */
/** Box 6: the examination and the question; "Send requests" then opens the safety questions of the hospital, which the doctor answers before it is sent. */
async function requestScan(at, s) {
  need(s.encounterId, "the consultation did not start");
  const page = at(await as(WHO.doctor)), question = "SYNTHETIC cough for two weeks";
  await reopenChart(page, s);
  // Choosing the scan opens its form at once; the question is written there.
  await pickInBox(page, "img", "chest", SCAN);
  const drawer = page.locator('[data-clinical-drawer="img"]'), asked = drawer.locator("#cvw-scr-0");
  await asked.waitFor({ timeout: 30000 }).catch(async () => { throw new Error(`the safety questions are not asked; the form says "${oneLine(await drawer.innerText({ timeout: 1000 }).catch(() => "")).slice(0, 250) || "nothing"}"`); });
  for (const field of await drawer.locator('[id^="cvw-scr-"]').all())
    if (await field.evaluate(e => e.tagName === "SELECT")) await field.selectOption("NO"); else await field.fill("No");
  await drawer.getByLabel(/^Screening result/).selectOption("CLEARED");
  await drawer.getByLabel(/^Clinical question for radiologist/).fill(question);
  await accepted(await press(page, drawer.getByRole("button", { name: "Send to radiology", exact: true }), /\/api\/imaging\/proxy\/requests$/), "the scan request");
  await drawer.locator(".cvw-drawer-ok").filter({ hasText: /Imaging request sent to radiology\./ }).waitFor({ timeout: 20000 });
  await stillInBox(page, s, "img", SCAN);
  s.scan = true;
  return `${SCAN} requested with its safety questions answered; it is still on the page after it is opened again`;
}
/** The patient's row on the radiographer's arrival queue. */
async function scanRow(page, s) {
  await go(page, ROUTES.scans);
  const row = page.locator("main table tbody tr").filter({ hasText: is(s.given) }).first();
  await row.waitFor({ timeout: 20000 }).catch(() => {});
  await page.locator('main input[type="search"], main input[type="text"]').first().fill(s.given).catch(() => {});
  return await row.isVisible().catch(() => false) ? row : null;
}
/** "Check in" on the row puts the order in the side panel, where the identity is confirmed. A patient without a booking is checked in the same way. */
async function pressCheckIn(page, row) {
  await row.getByRole("button", { name: "Check in", exact: true }).click({ timeout: 15000 });
  const form = page.locator("aside form").filter({ hasText: "Arrival and identity check" }).first();
  await form.waitFor({ timeout: 15000 });
  for (const box of (await form.locator('input[type="checkbox"]').all()).slice(0, 3)) await box.check();
  return press(page, form.locator('button[type="submit"]'), /\/requests\/[^/]+\/check-in$/);
}
async function scanRefusedUnpaid(at, s) {
  need(s.scan, "no scan was requested");
  const page = at(await as(WHO.radiographer));
  const row = await until("\"Not paid\" on the scan", async () => { const found = await scanRow(page, s); return found && /Not paid/.test(await found.innerText()) ? found : null; }, 90000, 3000);
  await refusedUnpaid(await pressCheckIn(page, row), page, "the check-in for the scan");
  return "the arrival queue says Not paid; the check-in is refused";
}
async function scanCheckedIn(at, s) {
  need(s.scan, "no scan was requested");
  need(s.scanPaid || s.payLater, "the scan was not paid");
  const page = at(await as(WHO.radiographer));
  const row = await until("the scan in the arrival queue", () => scanRow(page, s), 60000, 3000);
  await accepted(await pressCheckIn(page, row), "the check-in for the scan");
  return "the patient is let in for the scan " + (s.payLater ? "without payment" : "after the payment");
}
const scanPaid = async s => { const row = await scanRow(await as(WHO.radiographer), s); return s.scanPaid = Boolean(row && /Paid · not done yet/.test(await row.innerText())); };

/** A bed for this patient by the real roles through the set-up script; the visit then goes on through the screens. */
async function admit(at, s) {
  need(s.encounterId, "the consultation did not start");
  try { execFileSync(process.execPath, ["deploy/synthetic/e2e/test-ward-admission-chain.mjs", s.patientId, s.encounterId], { cwd: ROOT, encoding: "utf8", timeout: 240000, env: { ...process.env, STOP_AFTER: "bed" } }); }
  catch (e) { throw new Blocked("no bed for this patient: " + oneLine(e.stdout || e.message).slice(-300)); }
  prepared.push("bed of " + s.given + ": test-ward-admission-chain.mjs up to the placement"); save();
  s.payLater = true;
  return "admission requested, approved, and the patient placed in a bed";
}

/** Signing the second medicine must not stop the first: the earlier one is released first, and a failure of one never hides the other. */
async function releaseBoth(at, s) {
  need(s.prescribed, "the two medicines were not both signed by the doctor (step 08e)");
  const page = at(await as(WHO.pharmacist));
  // The prescriptions reach the pharmacy by a hand-off between two services, so the queue is asked again for a while.
  let missing = s.medicines;
  await until("both medicines in the pharmacy queue", async () => {
    const left = [];
    for (const m of missing) if (!await pharmacyRow(page, s, m)) left.push(m);
    missing = left;
    return !missing.length;
  }, 120000, 3000).catch(e => { throw new Error(`${e.message}; missing: ${missing.map(m => m.name).join(", ") || "none"}`); });
  const problems = [];
  for (const [i, m] of s.medicines.entries())
    try { await releaseOne(page, s, m); }
    catch (e) { problems.push(`${m.name} (signed ${i ? "second" : "first"}): ${String(e.message).split("\n")[0].slice(0, 230)}`); }
  must(!problems.length, problems.join(" || "));
  // Read again from the server: both wait for the hand-over.
  for (const m of s.medicines) {
    const row = await pharmacyRow(page, s, m), text = row ? oneLine(await row.innerText()) : "not in the queue";
    must(/Ready to hand over/i.test(text), `${m.name} was released but the queue then shows: "${text.slice(0, 200)}"`);
  }
  s.prepared = true;
  return `both were in the queue and both are released, the one signed first (${s.medicines[0].name}) included; after a reload both are ready to hand over`;
}

/** The ward's own stock supplies the two (not controlled) medicines: for a while after the doctor signed, neither comes into the pharmacist's queue. */
async function wardSupplies(at, s) {
  need(s.prescribed, "the two medicines were not both signed by the doctor");
  const page = at(await as(WHO.pharmacist));
  // The hand-off between the two services took a few seconds for the patients before; the queue is read again for 45 s.
  for (const end = Date.now() + 45000; Date.now() < end; await sleep(5000))
    for (const m of s.medicines)
      must(!await pharmacyRow(page, s, m), `${m.name} of a patient in a bed is in the pharmacy queue, although the ward gives it from its own stock (rule medication.ward_orders_from_department_stock)`);
  return "neither medicine came into the pharmacy queue in 45 s; the ward gives them from its own stock";
}

/* ---------------- 04c, 09, 10 ---------------- */
async function refuseConsent(at, s) {
  const page = at(await as(WHO.reception));
  await registerAndSend(page, s, { document: true, consent: "refused" });
  await patientPanel(page, s);
  await page.locator('section[data-care-consent="REFUSED"]:not([data-stops])').waitFor({ timeout: 20000 });
  s.refusedConsent = true;
  return "the refusal is recorded on the registration form and shown in the patient's panel; the visit goes on";
}
async function doctorOpensAnyway(at, s) {
  need(s.refusedConsent, "the refusal was not recorded");
  const page = await startConsultation(at, s);
  // The doctor has the last word: the record opens, and the refusal is said on it.
  await chartShown(page).waitFor({ timeout: 45000 }).catch(() => { throw new Error("the doctor cannot open the record of a patient who refused consent"); });
  const said = page.locator('section[data-care-consent="REFUSED"]').first();
  await said.waitFor({ timeout: 20000 }).catch(() => { throw new Error("the doctor is not told that the patient refused consent"); });
  must(await page.locator("section[data-care-consent][data-stops]").count() === 0, "the notice still says that the record is closed");
  return `the record opens and says: "${(await said.innerText()).replace(/\s+/g, " ").trim().slice(0, 200)}"`;
}
const emergency = { patientId: "" };
async function emergencyArrival(at) {
  const page = at(await as(WHO.emergency));
  await go(page, ROUTES.emergencyArrival);
  const form = page.locator("form[data-drawn-arrival]").first();
  await form.waitFor({ timeout: 30000 });
  await form.locator('select[name="arrival"]').selectOption("WALK_IN");
  await form.locator("#ei-concern-in").fill("SYNTHETIC chest pain");
  const made = await accepted(await press(page, form.getByRole("button", { name: "Register arrival" }), /\/triage\/emergency-intake$/), "the emergency arrival");
  await page.getByRole("heading", { name: /^Arrival registered/ }).waitFor({ timeout: 15000 });
  emergency.patientId = made.patientId || "";
  must(UUID.test(emergency.patientId), "the emergency arrival answered without the patient's number");
  // Care opens at once: the assessment is one press away, for this patient, with no payment and no papers.
  await page.getByRole("link", { name: "Start triage assessment" }).click();
  await waitUntil(page, () => location.pathname !== "/workforce/emergency" || String(window.history.state?.__medicuriaRecord ?? "").includes("case="), null, 20000);
  await sleep(4000);
  const said = await words(page), closed = said.find(x => /not allowed|do not have access|cannot open|not in your care|payment at the cashier/i.test(x));
  must(!closed, `the assessment does not open: "${closed}"`);
  const controls = await page.locator("main input:visible, main select:visible, main textarea:visible").count();
  must(controls > 0, "the assessment opened without anything to fill in");
  return "registered with no name, sex, age or document; the assessment opened at once";
}
async function emergencyConsent(at) {
  need(emergency.patientId, "no emergency arrival was registered");
  // What the emergency nurse is told on the assessment that is open since step 09a: reported, whatever it is.
  const nurse = await as(WHO.emergency);
  const toldNurse = /consent for care is not recorded/i.test(await nurse.locator("main").innerText().catch(() => ""));
  // The follow-up is opened by a hand-off between two services, so the patient's panel at reception is asked again for a while.
  const desk = at(await as(WHO.reception)), pending = desk.locator('section[data-care-consent="EMERGENCY"]').first();
  await until("\"consent still to be collected\" in the patient's panel at reception", async () => {
    await go(desk, "/workforce?desk=patients&patient=" + emergency.patientId);
    return pending.waitFor({ timeout: 7000 }).then(() => true, () => false);
  }, 90000, 1000);
  const told = (await pending.innerText()).replace(/\s+/g, " ").trim();
  must(/Consent for care is not recorded\. Care goes on/.test(told), `the notice says "${told.slice(0, 200)}"`);
  return `at reception: "${told.slice(0, 160)}"; on the emergency nurse's assessment the notice is ${toldNurse ? "shown too" : "not shown: it stands on the patient's emergency record, so nothing comes before the first care"}`;
}
async function cashierIsRefused(at, s) {
  need(s.encounterId, "there is no visit whose record could be tried (the consultation did not start)");
  const page = at(await as(WHO.cashier));
  await go(page, ROUTES.chart + "?patientId=" + s.patientId);
  await sleep(8000);
  must(!(await chartShown(page).isVisible().catch(() => false)), "the cashier sees the patient's clinical record");
  const shown = (await page.locator("main").innerText()).replace(/\s+/g, " ").trim();
  must(!shown.includes(s.note || "\u0000"), "the cashier's page shows the doctor's note");
  // The hidden page is not the protection: the same read, sent from the cashier's own session, must be refused by the server.
  const status = await page.evaluate(async u => (await fetch(u, { cache: "no-store", credentials: "same-origin" })).status, `/api/clinical/longitudinal/${s.patientId}/${s.encounterId}/summary`);
  must([401, 403, 404].includes(status), `the server answered ${status} to the cashier's read of the clinical record`);
  return `the page shows: "${shown.slice(0, 160)}"; the server answers ${status}`;
}

/* ---------------- the visits ---------------- */
/** A patient who pays later, after the sample: the scan and the medicines are given unpaid too. */
async function servedUnpaid(id, s, who, fromWard = false) {
  await step(id + "2-scan-requested", `A routine scan is requested for ${who}`, at => { need(s.payLater, `${who} is not one who pays later`); return requestScan(at, s); });
  await step(id + "3-scan-unpaid", `Imaging checks ${who} in without payment`, at => scanCheckedIn(at, s));
  await step(id + "4-medicines", `Doctor prescribes two medicines for ${who}`, at => prescribeTwo(at, s));
  // A medicine prescribed for a patient in a bed is given from the stock of the ward (hospital rule medication.ward_orders_from_department_stock,
  // on as shipped since V1641; a controlled medicine stays with the pharmacy): the pharmacy is not asked to prepare or hand over anything.
  if (fromWard) { await step(id + "5-medicines-ward", `The pharmacy is not asked for the medicines of ${who}: the ward gives them from its own stock`, at => wardSupplies(at, s)); return; }
  await step(id + "5-medicines-ready", `Pharmacist prepares the medicines of ${who}`, at => releaseBoth(at, s));
  await step(id + "6-medicines-unpaid", `Pharmacist hands over the medicines of ${who} without payment`, at => handOverBoth(at, s));
}
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  prepared.push("price item, currency, cash tender, an open cashier shift and a general consultation fee: seed-demo-registration-payments.mjs",
    "practitioner register and signing privileges: seed-demo-signing-authority.mjs", "laboratory test catalogue and ranges: seed-demo-clinical-config.mjs",
    "medicines, prescribing rules, release policy, product controls, preparation checks and opening stock: seed-demo-clinical-config.mjs", "safety input registry: seed-demo-staff-config.mjs allergy");
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true,
    args: ["--no-sandbox", `--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`] });
  try {
    if (!await step("01-consultation-point", "Administrator creates a consultation point and assigns the doctor", pointThroughTheScreen)) await preparePoint().catch(e => console.log("    set-up route failed: " + e.message));
    await step("02-consultation-fee", "The consultation fee of the point is proposed and approved in Billing setup", feeThroughTheScreen);
    await step("03-register-consent-send", "Reception registers patient 1: compulsory document type, consent that counts at once, sent to triage", at => fullRegistration(at, P1));
    await step("04a-no-document", "Reception registers patient 2 with \"No document presented\" and no consent", async at => {
      const page = at(await as(WHO.reception));
      await registerAndSend(page, P2, { document: false, consent: "" });
      return "registered without a document number and without any consent, sent to the queue";
    });
    await step("04b-consent-refused", "Reception records that patient 3 refuses consent", at => refuseConsent(at, P3));
    if (FRENCH) await step("03-fr-register-consent-send", "French, 375 px: reception registers a patient, consent counts at once", at => fullRegistration(at, PF, PHONE));

    await step("05a-triage-opens", "Triage nurse sees patient 1 waiting and opens the card; the unpaid fee is said", at => nurseOpens(at, P1));
    await step("05a-triage-opens-patient-3", "Triage nurse opens patient 3 (needed for step 04c)", at => nurseOpens(at, P3));
    if (FRENCH) await step("05a-fr-triage-opens", "French, 375 px: the nurse opens the patient's card", at => nurseOpens(at, PF, PHONE));
    await step("06-cashier", "Cashier sees the consultation fee of patient 1, takes the payment, receipt", at => takeFee(at, P1));
    await step("06-cashier-patient-3", "Cashier takes the fee of patient 3 (needed for step 04c)", at => takeFee(at, P3));
    if (FRENCH) await step("06-cashier-french-patient", "Cashier takes the fee of the French-speaking patient (needed for the French steps)", at => takeFee(at, PF));
    await step("05b-triage-signed", "Triage nurse records the vital signs of patient 1 and signs", at => nurseSigns(at, P1));
    await step("05b-triage-signed-patient-3", "Triage nurse signs the triage of patient 3 (needed for step 04c)", at => nurseSigns(at, P3));
    if (FRENCH) await step("05b-fr-triage-signed", "French, 375 px: the nurse records the vital signs and signs", at => nurseSigns(at, PF, PHONE));

    await step("07a-consultation", "Doctor sees patient 1 in the queue and starts the consultation", at => consultation(at, P1));
    await step("07b-note", "Doctor writes a note; it survives a reload", at => writeNote(at, P1));
    await step("07c-sign-alone", "Doctor signs the own note alone (the default of the hospital setting)", at => signAlone(at, P1));
    await step("07d-sign-with-colleague", "Doctor's note is signed after a colleague's review", at => signWithColleague(at, P1));
    await step("07e-laboratory-order", "Doctor orders one laboratory test; it survives a reload", at => orderTest(at, P1));
    await step("04c-doctor-not-stopped", "Doctor opens the record of patient 3, who refused consent, and is told so", at => doctorOpensAnyway(at, P3));
    if (FRENCH) {
      await step("07a-fr-consultation", "French, 375 px: the doctor starts the consultation", at => consultation(at, PF, PHONE));
      await step("07b-fr-note", "French, 375 px: the doctor writes a note; it survives a reload", at => writeNote(at, PF, PHONE));
    }

    await step("07f-scan-requested", "A routine scan is requested for patient 1", at => requestScan(at, P1));
    await step("07g-sample-unpaid", "Laboratory cannot take the sample of patient 1 before the payment", at => sampleRefusedUnpaid(at, P1));
    await step("07h-scan-unpaid", "Imaging cannot let patient 1 in before the payment", at => scanRefusedUnpaid(at, P1));
    await step("07i-cashier-test-and-scan", "Cashier takes the payment; the laboratory and imaging queues then say Paid", at => {
      need(P1.orderId || P1.scan, "nothing was ordered");
      return payEverything(at, P1, async () => (!P1.orderId || await labPayment(await as(WHO.collector), P1) === "paid") && (!P1.scan || await scanPaid(P1)));
    });
    await step("07j-scan-let-in", "Imaging checks patient 1 in for the paid scan", at => scanCheckedIn(at, P1));
    await step("08a-sample", "Laboratory sees the order and takes the sample", at => collectSample(at, P1));
    await step("08b-result-entered", "A second person receives the sample and enters the result, and cannot validate it", at => receiveAndEnter(at, P1));
    await step("08c-result-validated", "A third person validates and releases the result", at => validateAndRelease(at, P1));
    await step("08d-doctor-sees-result", "Doctor sees the result in the chart", at => doctorSeesResult(at, P1));
    await step("08e-two-medicines", "Doctor prescribes two different medicines for patient 1 and signs both alone", at => prescribeTwo(at, P1));
    await step("08f-pharmacy-releases-both", "Pharmacist sees both medicines in the queue and releases both, the earlier one included", at => releaseBoth(at, P1));

    await step("08g-medicines-unpaid", "Pharmacist cannot hand over the medicines before the payment", at => medicineRefusedUnpaid(at, P1));
    await step("08h-cashier-medicines", "Cashier takes the payment; the pharmacy queue then says \"Paid · not dispensed\"", at => { need(P1.prescribed, "nothing was prescribed"); return payEverything(at, P1, () => medicinesPaid(P1)); });
    await step("08i-hand-over", "Pharmacist hands over both paid medicines", at => handOverBoth(at, P1));

    await step("08i2-finish", "Doctor signs and finishes the consultation of patient 1", at => finishVisit(at, P1));

    await step("08j-admitted-bed", "Patient 3 is admitted and placed in a bed", at => admit(at, P3));
    await step("08k-admitted-order", "Doctor orders a test for the admitted patient", at => { need(P3.payLater, "patient 3 has no bed"); return orderTest(at, P3); });
    await step("08l-admitted-unpaid", "The sample of the admitted patient is taken without payment", at => collectSample(at, P3));
    await servedUnpaid("08l", P3, "the admitted patient", true);
    await step("08m-emergency-register", "Reception registers patient 4 as an emergency who pays later", async at => {
      await registerAndSend(at(await as(WHO.reception)), P4, { document: false, consent: "", emergency: true });
      P4.payLater = P4.paid = true; // nothing to take: triage and the doctor do not wait
      return "sent to triage without the cashier";
    });
    await step("08n-emergency-triage", "The nurse signs the triage of the emergency patient, unpaid", async at => {
      need(P4.sent, "patient 4 was not sent to the queue");
      await openCard(at(await as(WHO.nurse)), P4); P4.opened = true;
      return nurseSigns(at, P4);
    });
    await step("08o-emergency-order", "Doctor sees the emergency patient and orders a test", async at => { await consultation(at, P4); return orderTest(at, P4); });
    await step("08p-emergency-unpaid", "The sample of the emergency patient is taken without payment", at => collectSample(at, P4));
    await servedUnpaid("08p", P4, "the emergency patient");

    await step("09a-emergency", "Emergency arrival without identity: care opens at once", emergencyArrival);
    await step("09b-emergency-consent", "\"Consent is still to be collected\" is shown for the emergency patient at reception", emergencyConsent);
    await step("10-wrong-role", "Cashier cannot open the clinical record of patient 1", at => cashierIsRefused(at, P1));
  } finally { await browser.close().catch(() => {}); save(); }
  const count = s => results.filter(r => r.status === s).length;
  console.log(`\n${count("PASS")} PASS, ${count("BROKEN")} BROKEN, ${count("BLOCKED")} BLOCKED of ${results.length} steps. Synthetic data only; no acceptance is implied.`);
  process.exitCode = results.length && count("PASS") === results.length ? 0 : 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
