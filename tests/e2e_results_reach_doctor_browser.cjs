#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. A laboratory result and an imaging report reach the doctor who asked, without searching: on My work ("Results to review"), in the
// Results inbox and in the bell, whose link opens that one result. Acknowledging removes it. English on a desktop, French at 375 px, two patients.
// Before that, the alert of triage: the nurse finds an emergency at the first look and the doctor's open page says so by itself, without a reload; the test
// ordered for that patient is not held for the payment. Its steps stand alone: a failure there blocks nothing of the results, and the reverse.
// The rule of payment is walked too: an outpatient pays at the cashier before the sample and the scan, and both are refused before that.
// What the doctor and the cashier do is done on their screens. What only prepares it (registration, triage, the orders, the work of the laboratory and of
// radiology) goes through the same web routes their screens call, each as the person whose job it is; it is listed as "prepared" in summary.json.
// Results: PASS, BROKEN or BLOCKED (an earlier step this one needs did not succeed). Exit 1 unless every step is PASS.
// Navigation and engineering evidence only. No clinical, security, legal or production acceptance is implied.
// Usage: node tests/e2e_results_reach_doctor_browser.cjs [--no-french]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const { releaseArrival, api } = require("./helpers/release-arrival.cjs");
const { DESK, heldForPayment, takePayment } = require("./helpers/pay-at-cashier.cjs");
const { WEB_ORIGIN: WEB, WEB_PORT } = require("./helpers/e2e-env.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const OUT = process.env.E2E_OUT || path.join(path.resolve(__dirname, ".."), "e2e-results-reach-doctor-results");
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const FRENCH = !process.argv.includes("--no-french");
const DESKTOP = { width: 1280, height: 900 }, PHONE = { width: 375, height: 812 };
const uniq = Date.now().toString(36).slice(-6);
const HOME = "/workforce/doctor", INBOX = "/workforce/laboratory/critical-result-acknowledgement";
const LAB = "/api/lab/proxy/", IMG = "/api/imaging/proxy/", BILL = "/api/billing-and-cashier/proxy/", QUEUE = "/api/clinical/triage/consultation/queue";
// Sign-in names of the synthetic stack (deploy/synthetic/init/personas.catalog). The other doctor is a job account with the same job.
const WHO = { reception: "registrar", nurse: "wardnurse", cashier: "cashier", doctor: "clinician", otherDoctor: "jobdoctor2", collector: "labtech", receiver: "labreceiver",
  validator: "labverifier", radiographer: "imagingtech", radiologist: "imagingreporter", reportVerifier: "imagingverifier", feeMaker: "billingconfigmaker", feeChecker: "billingconfigchecker",
  routeProposer: "routeproposer", routeActivator: "routeactivator" };
const POINT_CODE = "GENERAL_CONSULT_1"; // seed-demo-consultation-points.mjs
const TEST = { code: "SYNTH-GLU", analyte: "GLU", unit: "mmol/L", value: "5.2" }, SCAN = { code: "SYN-CXR", name: "Chest X-ray", modality: "DX" };
const PATIENTS = [{ lang: "en", view: DESKTOP, given: "Amina" + uniq }, { lang: "fr", view: PHONE, given: "Delphine" + uniq }].slice(0, FRENCH ? 2 : 1);
const EMERGENCY = { lang: "en", given: "Estelle" + uniq }, TRIAGE = "/workforce/triage/triage-queue", ALERT = /a patient needs a doctor now/i, ROUTES = "/api/operations/proxy/connectors/M37/role-routes";
const MARK = { en: /^Mark reviewed, then next$/, fr: /^Marquer comme lu, puis suivant$/ };

class Blocked extends Error {}
const must = (ok, why) => { if (!ok) throw new Error(why); };
const need = (ok, why) => { if (!ok) throw new Blocked(why); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const oneLine = s => String(s || "").replace(/\s+/g, " ").trim();
async function until(what, probe, timeout = 90000, interval = 2000) {
  const end = Date.now() + timeout;
  for (;;) {
    const found = await probe();
    if (found) return found;
    if (Date.now() > end) throw new Error(`${what}: not seen after ${Math.round(timeout / 1000)} s`);
    await sleep(interval);
  }
}

let browser = null, pointId = "";
const sessions = new Map(), results = [];
const prepared = ["registration, triage, consultation fee and start of the consultation", "the laboratory order and the imaging request", "sample, receipt, value, validation and release",
  "scan, report, verification", "price of the scan (invented)", "the name of the doctor who is told when nobody is on the rota"].map(x => x + ": through the web routes of the screens, as the person whose job it is");
/** One signed-in page per person, language and width. */
async function as(persona, lang = "en", viewport = DESKTOP) {
  const key = [persona, lang, viewport.width].join("|");
  if (sessions.has(key)) return sessions.get(key);
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport });
  const page = await ctx.newPage();
  try { await personaSignIn(page, WEB, persona, Blocked); } catch (e) { await ctx.close().catch(() => {}); throw e; }
  sessions.set(key, page);
  return page;
}
async function go(page, route, lang = "en") {
  await page.goto(WEB + route, { waitUntil: "domcontentloaded" });
  await setShellLanguage(page, lang);
}
/** A web route called from the person's own signed-in page. */
async function call(persona, method, route, body, what) {
  const r = await api(await as(persona), method, route, body);
  must(r.status >= 200 && r.status < 300, `${what || route} was refused for ${persona}: ${r.status} ${r.json?.code || r.json?.error || ""}`);
  return r.json || {};
}
const command = (persona, route, body, what) => call(persona, "POST", route, { commandId: randomUUID(), ...body }, what);
async function step(id, title, run) {
  const row = { id, title, status: "PASS", detail: "" }, used = { page: null }, started = Date.now();
  try { row.detail = (await run(p => (used.page = p))) || ""; }
  catch (e) { row.status = e instanceof Blocked ? "BLOCKED" : "BROKEN"; row.detail = String(e?.message || e).split("\n")[0].slice(0, 500); }
  if (used.page && !used.page.isClosed()) {
    if (row.status !== "PASS") row.said = (await used.page.locator('[role="alert"]:visible, [role="status"]:visible').allInnerTexts().catch(() => [])).map(oneLine).filter(Boolean).slice(0, 6);
    await used.page.screenshot({ path: path.join(OUT, id + ".png"), fullPage: true }).catch(() => {});
  }
  row.seconds = Math.round((Date.now() - started) / 1000);
  results.push(row); save();
  console.log(`${id} ${row.status} ${title}${row.detail ? " - " + row.detail : ""}${row.said?.length ? `\n    on the screen: ${row.said.join(" | ").slice(0, 500)}` : ""}`);
}
const save = () => fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify({ synthetic: true, acceptance: false, web: WEB, prepared, results }, null, 1));

/* ---------------- preparation ---------------- */
/** The scan has a price: one person proposes it, another approves it, as in Billing setup. The laboratory tests get theirs from seed-demo-charge-tariff.mjs. */
async function priceOfTheScan() {
  const rows = await call(WHO.feeMaker, "GET", BILL + "config/service-tariffs");
  const row = (Array.isArray(rows) ? rows : []).find(r => r.source_kind === "IMAGING" && r.source_code === SCAN.code && ["ACTIVE", "DRAFT"].includes(r.status));
  if (row?.status === "ACTIVE") return "the scan already has a price";
  const key = row ? row.mapping_id : (await call(WHO.feeMaker, "POST", BILL + "config/service-tariffs", { sourceKind: "IMAGING", sourceCode: SCAN.code, chargeCode: "SYN-DEMO-LAB-TEST" }, "the price of the scan")).key;
  await call(WHO.feeChecker, "POST", `${BILL}config/service-tariffs/${encodeURIComponent(key)}/approve`, {}, "the approval of the price");
  return "price proposed by one person and approved by another";
}
/** Reception registers an ordinary outpatient who still has to pay, and sends the patient on to triage. */
async function atReception(s) {
  const points = (await call(WHO.nurse, "GET", "/api/clinical/triage/consultation/points")).points || [];
  pointId = points.find(p => p.code === POINT_CODE)?.pointId || "";
  need(pointId, `the consultation point ${POINT_CODE} is not set up`);
  s.patientId = (await command(WHO.reception, "/api/registry/proxy/register", { legalName: `${s.given} SYNTHETIC`, dateOfBirth: "1988-03-20", estimatedAgeYears: null, birthInformation: "KNOWN",
    language: s.lang, administrativeSex: "female", duplicateReviewCleared: true, identityDocumentType: "NONE" }, "the registration")).patientId;
  s.arrivalId = (await command(WHO.reception, "/api/clinical/triage/arrivals", { pointId, name: `${s.given} SYNTHETIC` }, "the arrival")).arrivalId;
  const today = (await call(WHO.reception, "GET", "/api/clinical/triage/arrivals?pointId=" + pointId)).arrivals || [];
  const arrival = today.find(a => a.arrivalId === s.arrivalId);
  must(arrival, "the arrival is not in the list of today");
  await call(WHO.reception, "POST", `/api/clinical/triage/arrivals/${s.arrivalId}/identify`, { expectedRevision: arrival.revision, patientId: s.patientId, visitType: "NEW_PROBLEM", paymentIntent: "SEND_TO_CASHIER" }, "sending the patient on");
}
async function consultationStarted(s) {
  await atReception(s);
  const out = await releaseArrival({ pageFor: persona => as(persona), arrivalId: s.arrivalId, patientId: s.patientId, pointId });
  must(out.released, `triage did not send the patient to the doctor: ${out.blockedReason}`);
  await started(s);
  return "an outpatient, registered today, is with the doctor";
}
async function started(s) {
  const mine = await call(WHO.doctor, "GET", QUEUE), entry = (mine.entries || mine.items || []).find(e => e.patientId === s.patientId);
  must(entry, "the patient is not in the doctor's queue");
  s.encounterId = (await command(WHO.doctor, `${QUEUE}/${entry.entryId}`, { action: "START", expectedRevision: entry.revision }, "starting the consultation")).encounterId;
  must(s.encounterId, "the consultation started without a visit");
}
async function testOrdered(s) {
  need(s.encounterId, "the consultation did not start");
  const lab = await command(WHO.doctor, LAB + "orders", { patientId: s.patientId, encounterId: s.encounterId, priority: "ROUTINE", tests: [TEST.code], indication: "SYNTHETIC fever" }, "the laboratory order");
  s.orderId = lab.id || lab.orderId;
}
async function ordered(s) {
  await testOrdered(s);
  const protocols = (await call(WHO.doctor, "GET", IMG + "config/screening-protocols")).items || [];
  const questions = protocols.find(p => p.configKey === SCAN.modality && p.status === "ACTIVE")?.content?.questions || [];
  s.requestId = (await command(WHO.doctor, IMG + "requests", { patientId: s.patientId, encounterId: s.encounterId, procedureSystem: "LOCAL", procedureCode: SCAN.code, procedureDisplay: SCAN.name, modalityCode: SCAN.modality,
    priority: "ROUTINE", indication: "SYNTHETIC cough", contrastRequired: false, screeningOutcome: "CLEARED", screeningAnswers: Object.fromEntries(questions.map((q, i) => [q.code || "Q" + (i + 1), "No"])) }, "the imaging request")).requestId;
  must(s.orderId && s.requestId, "an order answered without its number");
  s.orderedAt = Date.now();
  return "one laboratory test and one X-ray, both routine";
}
const specimenOf = async s => ((await call(WHO.collector, "GET", LAB + "orders/" + s.orderId)).specimens || [])[0];
const collectBody = x => ({ commandId: randomUUID(), identifiersVerified: ["NAME", "BIRTH_DATE"], labelReadback: x.accessionNo, containerCode: "SYNTH-TUBE", collectedAt: new Date().toISOString() });
const scan = async s => call(WHO.radiographer, "GET", IMG + "requests/" + s.requestId);
const scanBody = r => ({ commandId: randomUUID(), outcome: "COMPLETED", numberOfSeries: 1, numberOfInstances: 2, performedAt: new Date().toISOString(), identityConfirmed: true, expectedVersion: r.version });
/** Before the payment neither the sample nor the scan goes on. */
async function refusedUnpaid(s) {
  need(s.requestId, "the orders were not sent");
  const x = await until("the sample to collect", () => specimenOf(s), 30000);
  const sample = await api(await as(WHO.collector), "POST", `${LAB}specimens/${x.specimenId}/collect`, collectBody(x));
  const picture = await api(await as(WHO.radiographer), "POST", `${IMG}requests/${s.requestId}/acquire`, scanBody(await scan(s)));
  const why = r => `${r.status} ${r.json?.code || r.json?.error || ""}`;
  for (const [what, r] of [["the sample", sample], ["the scan", picture]])
    must(r.status === 409 && heldForPayment(r.json), `${what} was not held for the payment of an outpatient: ${why(r)}`);
  return `sample: ${why(sample)}; scan: ${why(picture)}`;
}
/** The cashier takes what this patient owes, on the desk; the test and the scan may stand in one line or in two. */
async function paid(at, s) {
  need(s.requestId, "the orders were not sent");
  const page = at(await as(WHO.cashier)), took = [];
  await until("the test and the scan at the cashier desk, paid", async () => {
    await go(page, DESK);
    const amount = await takePayment(page, s.given, 6000);
    if (!amount) return took.length > 0 && await settled(s);
    took.push(amount);
    return settled(s);
  }, 180000, 3000);
  s.paid = true;
  return `${took.length} payment(s) in cash: ${took.join(", ")}; the sample is taken and the scan is made`;
}
/** Billing's own answer for both services, by asking for the services again: they are given now, or still held. */
async function settled(s) {
  if (!s.sampled) {
    const x = await specimenOf(s);
    const r = await api(await as(WHO.collector), "POST", `${LAB}specimens/${x.specimenId}/collect`, collectBody(x));
    if (r.status < 300) { s.sampled = true; s.specimen = x; }
  }
  if (!s.scanned) {
    const r = await api(await as(WHO.radiographer), "POST", `${IMG}requests/${s.requestId}/acquire`, scanBody(await scan(s)));
    if (r.status < 300) s.scanned = true;
  }
  return s.sampled && s.scanned;
}
const inbox = async () => {
  const j = await call(WHO.doctor, "GET", "/api/operations/proxy/connectors/M37/inbox");
  return Array.isArray(j) ? j : j.items || j.notifications || [];
};
const messagesOf = async id => (await inbox()).filter(i => String(i.deep_link || i.deepLink || "").toLowerCase().includes(String(id).toLowerCase()));
/** Validation alone tells the doctor; the release that follows is not a second message. */
async function laboratoryReleases(s) {
  need(s.sampled, "the sample was not taken");
  await command(WHO.receiver, `${LAB}specimens/${s.specimen.specimenId}/receive`, { labelReadback: s.specimen.accessionNo, conditionAcceptable: true }, "the receipt");
  await command(WHO.receiver, `${LAB}specimens/${s.specimen.specimenId}/results`, { testCode: TEST.code, analyteCode: TEST.analyte, valueKind: "QUANTITY", value: TEST.value, unit: TEST.unit, observedAt: new Date().toISOString() }, "the value");
  const values = (await call(WHO.validator, "GET", `${LAB}orders/${s.orderId}/results`)).results || [];
  must(values.length === 1, `${values.length} values to validate instead of one`);
  must((await messagesOf(s.orderId)).length === 0, "the doctor was told before the result was validated");
  await command(WHO.validator, `${LAB}results/${values[0].resultId}/verifications`, { decision: "VERIFIED" }, "the validation");
  await until("the message to the doctor after the validation, before any release", async () => (await messagesOf(s.orderId)).length > 0, 120000);
  await command(WHO.validator, `${LAB}orders/${s.orderId}/report`, {}, "the release");
  await sleep(20000); // the time a second message would need
  const n = (await messagesOf(s.orderId)).length;
  must(n === 1, `the doctor got ${n} messages for one result`);
  s.labOut = true;
  return "told once, at the validation; the release sent no second message";
}
async function radiologyReleases(s) {
  need(s.scanned, "the scan was not made");
  const draft = await command(WHO.radiologist, `${IMG}requests/${s.requestId}/reports`, { findings: "SYNTHETIC clear lungs", impression: "SYNTHETIC normal chest", comparison: "None", criticalFinding: false }, "the report");
  const version = async () => ((await call(WHO.radiologist, "GET", IMG + "requests/" + s.requestId)).reports || []).find(r => r.versionId === draft.versionId);
  await command(WHO.radiologist, `${IMG}reports/${draft.versionId}/submit`, { expectedRowVersion: (await version()).rowVersion }, "sending the report");
  await command(WHO.reportVerifier, `${IMG}reports/${draft.versionId}/verify`, { expectedRowVersion: (await version()).rowVersion }, "the verification");
  await until("the message to the doctor", async () => (await messagesOf(s.requestId)).length > 0, 120000);
  must((await messagesOf(s.requestId)).length === 1, "the doctor got more than one message for one report");
  s.imgOut = true;
  return "told once, when the report is verified";
}

/* ---------------- an emergency at the first look ---------------- */
/** This stack has no staff accounts with a job, so the hospital names the doctor who is told when nobody is on the rota: one person proposes, another activates. */
async function doctorIsAddressed() {
  const token = (await (await as(WHO.doctor)).context().cookies(WEB)).find(c => c.name === "__Host-synq_ops_access")?.value || "";
  const doctor = "staff:" + JSON.parse(Buffer.from(token.split(".")[1] || "e30", "base64url").toString("utf8")).sub;
  const routes = await call(WHO.routeProposer, "GET", ROUTES, undefined, "the alert addresses");
  if (routes.some(r => r.roleKey === "DOCTOR" && r.status === "ACTIVE" && r.escalationRef === doctor)) return "already set";
  const { version } = await call(WHO.routeProposer, "POST", ROUTES, { roleKey: "DOCTOR", resourceIds: [randomUUID()], escalationRef: doctor, reason: "Doctor told when nobody is on the rota" }, "the proposal");
  await call(WHO.routeActivator, "POST", ROUTES + "/activate", { roleKey: "DOCTOR", version }, "the activation");
  return "proposed by one person and activated by another";
}
/** The doctor opens My work and leaves it open. The mark on the window is lost by any reload. */
async function doctorWaits(at) {
  const page = at(await as(WHO.doctor));
  const read = page.waitForResponse(r => r.url().includes("/connectors/M37/inbox") && r.ok(), { timeout: 60000 });
  read.catch(() => {});
  await go(page, HOME);
  await read.catch(() => { throw new Error("the page never read the doctor's messages"); });
  await sleep(3000);
  await page.evaluate(() => { window.__leftOpen = true; });
  EMERGENCY.before = (await inbox()).map(i => i.item_id);
  return `${EMERGENCY.before.length} message(s) before`;
}
async function emergencyAtFirstLook(at) {
  const s = EMERGENCY, page = at(await as(WHO.nurse)), sent = [];
  need(s.before, "the doctor's page is not open");
  await atReception(s);
  page.on("request", r => { if (r.method() === "POST" && r.url().includes("/api/clinical/triage/commands/")) { const b = r.postDataJSON(); sent.push(b.action + (b.action === "FIRST_LOOK" ? " " + b.text : "")); } });
  await go(page, TRIAGE);
  const row = page.locator("[data-nurse-triage-list] tbody tr").filter({ hasText: word(s) }).first();
  await row.waitFor({ timeout: 60000 });
  await row.locator("[data-nurse-triage-start]").click();
  const card = page.locator("form[data-nurse-triage-card]");
  await card.waitFor({ timeout: 30000 });
  must(!sent.length, `opening the card already sent ${sent.join(", ")}`);
  // Not paid yet: the card asks for the danger signs first, and one opens the whole card at once.
  await card.locator("#nt-ds").selectOption("bleeding");
  await card.locator("#nt-arr").selectOption("0");
  await card.locator("#nt-cc").fill("SYNTHETIC heavy bleeding from the arm");
  await card.locator("#nt-al").selectOption("none");
  if (await card.locator("#nt-pg option").count() > 1) await card.locator("#nt-pg").selectOption("no");
  for (const [id, value] of Object.entries({ t: "36.8", sys: "118", dia: "76", hr: "88", rr: "18", o2: "98" })) await card.locator("#nt-" + id).fill(value);
  await card.locator("#nt-oxygen").selectOption("ROOM_AIR");
  const emergency = await card.locator("#nt-ac").evaluate(e => [...e.options].find(o => /emerg/i.test(o.text + " " + o.value))?.value || "");
  must(emergency, "the card offers no emergency priority");
  await card.locator("#nt-ac").selectOption(emergency);
  await card.locator("#nt-to").selectOption(pointId);
  await card.locator('button[type="submit"]').click();
  await page.locator("[data-nurse-triage-toast]").filter({ hasText: "Triage signed" }).first().waitFor({ timeout: 60000 })
    .catch(async () => { throw new Error(`the triage was not saved; the screen says "${oneLine((await page.locator("[data-nurse-triage-toast]").allInnerTexts()).join(" "))}"`); });
  must(sent[0] === "FIRST_LOOK EMERGENCY" && sent.indexOf("ASSESSMENT_BEGIN") > 0, `the first look was not the first thing recorded: ${sent.join(", ")}`);
  s.marked = true;
  return sent.join(", ");
}
/** Nobody touches the doctor's page: the alert comes in front of the work, and is in the bell. */
async function doctorIsTold(at) {
  need(EMERGENCY.marked, "the nurse did not record the emergency");
  const page = at(await as(WHO.doctor));
  await page.locator("[data-new-critical]:visible").filter({ hasText: ALERT }).waitFor({ timeout: 150000 })
    .catch(async () => { const n = (await inbox()).filter(i => !EMERGENCY.before.includes(i.item_id) && ALERT.test(i.title)).length; throw new Error(`the doctor's open page shows no alert; the doctor's messages hold ${n}`); });
  await page.locator("[data-shell-notifications]:visible").first().click();
  await page.locator('[role="dialog"] li button').filter({ hasText: ALERT }).first().waitFor({ timeout: 20000 });
  must(await page.evaluate(() => window.__leftOpen === true), "the doctor's page was loaded again");
  const fresh = (await inbox()).filter(i => !EMERGENCY.before.includes(i.item_id) && ALERT.test(i.title));
  must(fresh.length === 1, `the doctor got ${fresh.length} messages for one emergency`);
  return "in front of the work and in the bell, one message, the page never loaded again";
}
/** The ordinary outpatient of the next steps is held at the same place (03-unpaid), so the rule is on. */
async function emergencyNotHeld() {
  const s = EMERGENCY;
  need(s.marked, "the nurse did not record the emergency");
  await until("the emergency in the doctor's queue", async () => { const j = await call(WHO.doctor, "GET", QUEUE); return (j.entries || j.items || []).some(e => e.patientId === s.patientId); }, 60000);
  await started(s);
  await testOrdered(s);
  const x = await until("the sample to collect", () => specimenOf(s), 30000);
  const r = await api(await as(WHO.collector), "POST", `${LAB}specimens/${x.specimenId}/collect`, collectBody(x));
  must(r.status < 300, `the sample of an emergency was held: ${r.status} ${r.json?.code || r.json?.error || ""}`);
  return "a routine test, nothing paid, the sample is taken";
}

/* ---------------- the doctor ---------------- */
const drawer = page => page.locator("dialog[open]").last();
const word = s => new RegExp(s.given, "i");
const rowsIn = (page, s) => page.locator("[data-drawn-results] table.list-rows tbody tr").filter({ hasText: word(s) });
/** Both results stand on My work without a reload by hand; pressing one opens that result. */
async function onMyWork(at, s) {
  need(s.labOut && s.imgOut, "the two results were not both released");
  const page = at(await as(WHO.doctor, s.lang, s.view));
  await go(page, HOME, s.lang);
  const mine = page.locator('[data-doctor-panel="results"] li').filter({ hasText: word(s) });
  await until("both results under Results to review", async () => await mine.count() >= 2, 60000);
  const said = (await mine.allInnerTexts()).map(oneLine);
  await mine.first().locator("a").first().click();
  await page.waitForURL(u => u.pathname === INBOX, { timeout: 30000 });
  await drawer(page).filter({ hasText: word(s) }).waitFor({ timeout: 45000 }).catch(() => { throw new Error("pressing the result on My work does not open it"); });
  must(!new URL(page.url()).searchParams.has("result"), "the number of the result stays in the address");
  return said.join(" | ").slice(0, 300);
}
async function inTheInbox(at, s) {
  need(s.labOut && s.imgOut, "the two results were not both released");
  const page = at(await as(WHO.doctor, s.lang, s.view));
  await go(page, INBOX, s.lang);
  await until("both results in the Results inbox", async () => await rowsIn(page, s).count() >= 2, 60000);
  s.listed = true;
  return (await rowsIn(page, s).allInnerTexts()).map(oneLine).join(" | ").slice(0, 300);
}
/** The bell: the message whose link names this result, opened, then followed. */
async function throughTheBell(page, s, id, content) {
  await go(page, HOME, s.lang);
  const bell = page.locator("[data-shell-notifications]:visible").first();
  await bell.waitFor({ timeout: 30000 });
  const title = String((await messagesOf(id))[0]?.title || "").split(" / ")[s.lang === "fr" ? 1 : 0] || "";
  must(title, "the message has no title in this language");
  await bell.click();
  const items = page.locator('[role="dialog"] li button').filter({ hasText: title });
  await items.first().waitFor({ timeout: 20000 }).catch(() => { throw new Error(`the bell does not show "${title}"`); });
  const link = page.locator(`a[href*="${id}" i]`).first(), count = await items.count();
  for (let i = 0; i < count; i++) {
    if (i) await bell.click();
    await items.nth(i).click();
    if (await link.waitFor({ timeout: 4000 }).then(() => true, () => false)) break;
    await page.keyboard.press("Escape");
    await go(page, HOME, s.lang);
  }
  must(await link.count(), `no message "${title}" leads to this result`);
  await link.click();
  await page.waitForURL(u => u.pathname === INBOX, { timeout: 30000 });
  await drawer(page).filter({ hasText: word(s) }).filter({ hasText: content }).waitFor({ timeout: 45000 }).catch(() => { throw new Error("the link of the message does not open this result"); });
  return title;
}
/** Bell, result, "Mark reviewed": it leaves the inbox and My work, also after the pages are read again. */
async function acknowledged(at, s, id, content, left) {
  need(s.listed, "the results were not in the inbox");
  const page = at(await as(WHO.doctor, s.lang, s.view));
  const title = await throughTheBell(page, s, id, content);
  const kept = page.waitForResponse(r => r.request().method() === "POST" && /\/result-reviews$/.test(new URL(r.url()).pathname), { timeout: 45000 });
  kept.catch(() => {});
  await drawer(page).getByRole("button", { name: MARK[s.lang] }).click({ timeout: 20000 });
  const answer = await kept.catch(() => { throw new Error("marking the result reviewed sent nothing"); });
  must(answer.ok(), `marking the result reviewed was refused: ${answer.status()}`);
  await go(page, INBOX, s.lang);
  await until("the inbox without this result", async () => await page.locator('[data-drawn-results]').count() > 0 && await rowsIn(page, s).count() === left, 45000);
  await sleep(3000);
  must(await rowsIn(page, s).count() === left, "the acknowledged result came back");
  await go(page, HOME, s.lang);
  const panel = page.locator('[data-doctor-panel="results"]:not([data-phase="loading"])');
  await panel.waitFor({ timeout: 45000 });
  await until("My work without this result", async () => await panel.locator("li").filter({ hasText: word(s) }).count() === left, 45000);
  return `"${title}" opened it; ${left} left to review`;
}
/** Another doctor who covers: sees both before the first doctor has read them. */
async function coveringDoctor(at, s) {
  need(s.labOut && s.imgOut, "the two results were not both released");
  const page = at(await as(WHO.otherDoctor));
  await go(page, INBOX);
  await until("both results in the inbox of the other doctor", async () => await rowsIn(page, s).count() >= 2, 60000);
  return "the other doctor sees both";
}
async function wrongRole(at, s) {
  need(s.labOut && s.imgOut, "the two results were not both released");
  const page = at(await as(WHO.cashier));
  await go(page, INBOX);
  await sleep(6000);
  must(await page.locator("[data-drawn-results]").count() === 0, "the cashier sees the doctor's results inbox");
  // The hidden page is not the protection: the same reads, sent from the cashier's own session, are refused by the server.
  const said = [];
  for (const route of [LAB + "orders/" + s.orderId, `${LAB}orders/${s.orderId}/reports`, IMG + "requests/" + s.requestId]) {
    const r = await api(page, "GET", route);
    must([401, 403, 404].includes(r.status), `the server answered ${r.status} to the cashier for ${route.split("/").slice(0, 5).join("/")}`);
    said.push(r.status);
  }
  return `the server answers ${said.join(", ")}`;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: true,
    args: ["--no-sandbox", `--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`] });
  try {
    await step("00-price", "The scan has a price", priceOfTheScan);
    await step("emergency-01-address", "the hospital says which doctor is told", doctorIsAddressed);
    await step("emergency-02-doctor", "the doctor opens My work and leaves it open", doctorWaits);
    await step("emergency-03-first-look", "the nurse finds an emergency at the first look and saves", emergencyAtFirstLook);
    await step("emergency-04-alert", "the alert appears on the doctor's open page by itself", doctorIsTold);
    await step("emergency-05-not-held", "the test of the emergency is not held for the payment", emergencyNotHeld);
    for (const s of PATIENTS) {
      const id = n => `${s.lang}-${n}`, name = s.lang === "fr" ? "French, 375 px: " : "";
      await step(id("01-visit"), name + "an outpatient is with the doctor", () => consultationStarted(s));
      await step(id("02-orders"), name + "the doctor asks for a laboratory test and a scan", () => ordered(s));
      await step(id("03-unpaid"), name + "neither the sample nor the scan goes on before the payment", () => refusedUnpaid(s));
      await step(id("04-cashier"), name + "the cashier takes the payment, then the sample and the scan are made", at => paid(at, s));
      await step(id("05-laboratory"), name + "the laboratory validates, then releases: one message", () => laboratoryReleases(s));
      await step(id("06-radiology"), name + "radiology releases the report: one message", () => radiologyReleases(s));
      await step(id("07-my-work"), name + "both are on My work; pressing one opens it", at => onMyWork(at, s));
      await step(id("08-inbox"), name + "both are in the Results inbox", at => inTheInbox(at, s));
      if (s.lang === "en") {
        await step(id("09-covering-doctor"), "another doctor sees them too", at => coveringDoctor(at, s));
        await step(id("10-wrong-role"), "the cashier cannot read them", at => wrongRole(at, s));
      }
      await step(id("11-laboratory-read"), name + "the bell opens the laboratory result; acknowledged, it is gone", at => acknowledged(at, s, s.orderId, /5[.,]2/, 1));
      await step(id("12-scan-read"), name + "the bell opens the report; acknowledged, it is gone", at => acknowledged(at, s, s.requestId, /SYNTHETIC normal chest/, 0));
    }
  } finally { await browser.close().catch(() => {}); save(); }
  const count = k => results.filter(r => r.status === k).length;
  console.log(`\n${count("PASS")} PASS, ${count("BROKEN")} BROKEN, ${count("BLOCKED")} BLOCKED of ${results.length} steps. Synthetic data only; no acceptance is implied.`);
  process.exitCode = results.length && count("PASS") === results.length ? 0 : 1;
}
main().catch(e => { console.error(e); process.exitCode = 1; });
