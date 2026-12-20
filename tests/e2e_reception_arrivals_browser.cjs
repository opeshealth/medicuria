#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY browser evidence for the drawn Reception desk (R08 receptionist, persona "registrar"): My work tiles, Arrivals
// (Add walk-in, chips, Call / Call again / Gone in / Remove, ticket and arrivals-register print previews), Register patient (all fields,
// consent "Not possible now" -> M32 consent follow-up), patient search and Confirm identity (Service, Visit type, Payment).
// Screens: apps/web/components/dashboards/office/ReceptionPages.tsx (ArrivalsPage, WalkInForm, IdentifyPage, RegisterPage, PatientsPage),
// ReceptionDesk.tsx (My work), ReceptionOutputs.tsx / ReceptionWorkflows.tsx (SheetButton, PrintPreview -> M31 print release).
// Modelled on tests/e2e_nav_m02_browser.cjs: persona sign-in, SQL readback through the stack's postgres container, EN + FR at 1280x800 and
// 375x812, reload persists, a replayed command (same commandId / Idempotency-Key) writes no duplicate, wrong role (labtech) refused.
// Every case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED; hospital settings are proven at both values. Nothing here is clinical, security or
// production acceptance.
// Usage: node tests/e2e_reception_arrivals_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-reception-arrivals-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
const desk = (v, extra = "") => `/workforce?desk=${v}${extra ? "&" + extra : ""}`;
const { releaseArrival } = require("./helpers/release-arrival.cjs");
const settingsKit = require("./helpers/reception-settings.cjs");
const CLIN = "clinical_synthetic_test", PRIV = "privacy_synthetic_test", OPS = "operations_synthetic_test";

function sql(db, query) {
  // Evidence reads through the stack's own postgres container as admin; the app itself uses restricted roles.
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}
const newUuid = () => execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "cat", "/proc/sys/kernel/random/uuid"], { encoding: "utf8" }).trim();
// Prefer the proposed stable data-* selector; the label/role/class fallback stays until the screen carries it.
const pref = (a, b) => a.or(b).first();
const uuidOk = v => /^[0-9a-f-]{36}$/i.test(String(v || ""));

// Visible words (ReceptionPages.tsx P.en / P.fr; reception-kit.tsx LT; ReceptionWorkflows.tsx workflowText).
const T = {
  en: { walkIn: "Add walk-in", fullName: "Full name", phoneOpt: "Phone (optional)", service: "Service", visitReason: "Reason for visit", add: "Add",
    family: "Family name *", given: "Given names *", aka: "Also known as", dobIs: "Date of birth is *", dob: "Date of birth (day/month/year)",
    age: "Age in years, if the date is not known", sex: "Sex *", language: "Language *", phone: "Phone", town: "Town and quarter", kin: "Next of kin",
    kinPhone: "Next of kin phone", idDoc: "ID document", docNumber: "Document number", issuedBy: "Issued by", consent: "Consent to keep this record *",
    visitType: "Visit type", payment: "Payment", joined: "Joined the triage queue.", saved: "Patient saved",
    chips: ["All", "To confirm", "At cashier", "Waiting", "Called", "Seen", "Removed"], call: "Call", callAgain: "Call again", goneIn: "Gone in",
    remove: "Remove", reason: "Reason", printRegister: "Print arrivals register", printTicket: "Print queue ticket", print: "Print", close: "Close" },
  fr: { walkIn: "Ajouter sans rendez-vous", fullName: "Nom complet", phoneOpt: "Téléphone (facultatif)", service: "Service", visitReason: "Motif de la visite", add: "Ajouter",
    family: "Nom de famille *", given: "Prénoms *", aka: "Aussi connu sous", dobIs: "La date de naissance est *", dob: "Date de naissance (jour/mois/année)",
    age: "Âge en années, si la date n’est pas connue", sex: "Sexe *", language: "Langue *", phone: "Téléphone", town: "Ville et quartier", kin: "Proche à prévenir",
    kinPhone: "Téléphone du proche", idDoc: "Pièce d’identité", docNumber: "Numéro du document", issuedBy: "Délivré par", consent: "Consentement à la tenue de ce dossier *",
    visitType: "Type de visite", payment: "Paiement", joined: "Dans la file du triage.", saved: "Patient enregistré",
    chips: ["Tout", "À confirmer", "À la caisse", "En attente", "Appelé", "Vu", "Retiré"], call: "Appeler", callAgain: "Rappeler", goneIn: "Entré",
    remove: "Retirer", reason: "Motif", printRegister: "Imprimer le registre des arrivées", printTicket: "Imprimer le ticket", print: "Imprimer", close: "Fermer" },
};

const { Blocked, NotVerified } = drawnNav;
let report = () => {};
const record = (lang, screen, id, status, detail) => report(screen, lang, id, status, detail);
const shot = (page, lang, screen, id) => page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen}-${id}.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
async function step(page, lang, screen, id, fn) {
  try { await fn(); record(lang, screen, id, "PASS", ""); }
  catch (e) {
    const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
    record(lang, screen, id, status, String(e.message).slice(0, 300));
  }
  await shot(page, lang, screen, id);
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };
const isPost = (r, re) => r.request().method() === "POST" && re.test(new URL(r.url()).pathname);
const okStatus = s => [200, 201].includes(s);

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  if (!(await button.count())) throw new Blocked(`persona ${persona} not offered on the synthetic sign-in page`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname.startsWith("/workforce"), { timeout: 30000 }), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  await setShellLanguage(page, lang);
  await page.waitForFunction(l => document.querySelector("main")?.lang === l, lang, { timeout: 10000 });
}
async function open(page, lang, view, extra) {
  await page.goto(WEB + desk(view, extra), { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
}
async function openArrivals(page, lang) {
  await open(page, lang, "arrivals");
  await page.locator("[data-reception-walk-in]").waitFor({ timeout: 15000 });
  await page.locator('[data-reception-list="arrivals"], main [role=alert], .cx-empty').first().waitFor({ timeout: 15000 }).catch(() => {});
}
// Replays a captured request exactly (body and headers, so the same commandId / Idempotency-Key and the session CSRF header).
async function replay(page, captured) {
  return page.evaluate(async ([u, b, h]) => {
    const r = await fetch(u, { method: "POST", cache: "no-store", credentials: "same-origin", body: b, headers: h });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [captured.url, captured.body, captured.headers]);
}
async function capture(resp) {
  const req = resp.request(), all = await req.allHeaders();
  const headers = {};
  for (const [k, v] of Object.entries(all)) if (/^(content-type|accept|idempotency-key|x-[a-z-]*csrf[a-z-]*)$/i.test(k)) headers[k] = v;
  return { url: new URL(req.url()).pathname, body: req.postData(), headers };
}
const arrivalRow = (page, id) => page.locator(`[data-reception-list="arrivals"] tbody tr[data-row="${id}"]`);
async function findArrival(page, s) {
  const list = page.locator('[data-reception-list="arrivals"]');
  await list.locator("[data-reception-search], .cx-search input").first().fill(s.name);
  await arrivalRow(page, s.arrivalId).waitFor({ timeout: 15000 });
  return arrivalRow(page, s.arrivalId);
}
const arrivalState = id => sql(CLIN, `SELECT state FROM consultation_arrivals WHERE arrival_id='${id}'`);

const uniq = Date.now().toString(36);

/* ---------------- My work ---------------- */
async function myWork(page, lang) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const home = page.locator("[data-reception-home]").first();
  if (!(await home.count())) await open(page, lang, "home");
  await page.locator("[data-reception-counts]").waitFor({ timeout: 15000 });
  for (const n of [1, 2, 3, 4, 5]) {
    const tile = page.locator(`[data-reception-count="${n}"]`);
    if ((await tile.count()) !== 1) throw new Error(`My work tile ${n} missing`);
  }
  await page.locator("[data-reception-next]").waitFor({ state: "attached", timeout: 5000 });
  // Tile 1 (To confirm) opens Arrivals.
  const t1 = page.locator('[data-reception-count="1"]');
  if ((await t1.evaluate(e => e.tagName)) === "A" || (await t1.locator("a").count())) {
    await ((await t1.evaluate(e => e.tagName)) === "A" ? t1 : t1.locator("a").first()).click();
    await page.waitForURL(u => u.searchParams.get("desk") === "arrivals", { timeout: 15000 });
  } else throw new NotVerified("tile 1 rendered without a link (count not read?)");
}

/* ---------------- Add walk-in ---------------- */
async function addWalkIn(page, lang, s, name) {
  const t = T[lang];
  await openArrivals(page, lang);
  await page.locator("[data-reception-walk-in]").click();
  const form = page.locator('[data-reception-form="walk-in"]');
  await form.waitFor({ timeout: 15000 });
  await pref(form.locator('[data-reception-field="name"]'), form.getByLabel(t.fullName, { exact: true })).fill(name);
  await pref(form.locator('[data-reception-field="phone"]'), form.getByLabel(t.phoneOpt, { exact: true })).fill("+237 6 99 00 00 00");
  const svc = pref(form.locator('[data-reception-field="point"]'), form.getByLabel(t.service, { exact: true }));
  const opts = await svc.locator("option").evaluateAll(o => o.map(x => x.value).filter(Boolean));
  if (!opts.length) throw new Blocked("no active consultation point to choose as Service");
  await svc.selectOption(opts[0]);
  s.pointId = opts[0];
  await pref(form.locator('[data-reception-field="reason"]'), form.getByLabel(t.visitReason, { exact: true })).fill("SYNTHETIC-E2E walk-in");
  const created = awaitResponse(page, r => isPost(r, /\/api\/clinical\/triage\/arrivals$/));
  await pref(form.locator("[data-reception-walk-in-add]"), form.getByRole("button", { name: t.add, exact: true })).click();
  const cr = await created; if (!okStatus(cr?.status())) throw new Error(`walk-in ${cr?.status()}`);
  const id = (await cr.json()).arrivalId;
  if (!uuidOk(id)) throw new Error("walk-in answered no arrivalId");
  const cap = await capture(cr);
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE arrival_id='${id}' AND state='AWAITING_IDENTITY' AND queue_number>0`) !== "1")
    throw new Error("walk-in not read back AWAITING_IDENTITY with a queue number");
  return { id, cap };
}
async function walkIn(page, lang, s) {
  const r = await addWalkIn(page, lang, s, s.name);
  s.arrivalId = r.id; s.walkCap = r.cap;
  s.number = sql(CLIN, `SELECT queue_number FROM consultation_arrivals WHERE arrival_id='${r.id}'`);
  // The desk goes on to Confirm identity for the new ticket.
  await page.waitForURL(u => u.searchParams.get("desk") === "identify", { timeout: 15000 }).catch(() => {});
}
async function walkInPersists(page, lang, s) {
  await openArrivals(page, lang);
  await page.reload({ waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const row = await findArrival(page, s);
  if (!(await row.innerText()).includes(String(s.number))) throw new Error(`arrival row does not show its number ${s.number}`);
  const again = await replay(page, s.walkCap);
  if (!okStatus(again.status) || again.json?.arrivalId !== s.arrivalId) throw new Error(`replayed walk-in answered ${again.status} ${again.json?.arrivalId ?? ""}`);
  const cmd = JSON.parse(s.walkCap.body).commandId;
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE command_id='${cmd}'`) !== "1") throw new Error("replayed walk-in wrote a second arrival");
}

/* ---------------- Register patient ---------------- */
async function register(page, lang, s) {
  const t = T[lang];
  await open(page, lang, "register", "arrival=" + encodeURIComponent(s.arrivalId));
  const reg = page.locator("[data-reception-register]");
  await reg.waitFor({ timeout: 15000 });
  const KEY = { [t.family]: "fn", [t.given]: "gn", [t.aka]: "al", [t.dobIs]: "bk", [t.dob]: "dob", [t.age]: "age", [t.sex]: "sex", [t.language]: "lg", [t.phone]: "ph", [t.town]: "addr",
    [t.kin]: "kin", [t.kinPhone]: "kph", [t.idDoc]: "idt", [t.docNumber]: "idn", [t.issuedBy]: "iss" };
  const f = label => pref(reg.locator(`[data-reception-field="${KEY[label]}"]`), reg.getByLabel(label, { exact: true }));
  await f(t.family).fill(`SYNTHETIC ${uniq}`);
  await f(t.given).fill(`E2E ${lang} ${s.vp}`);
  await f(t.aka).fill("Syn");
  // Date of birth: exercise Age only and Unknown, then save as Known.
  await f(t.dobIs).selectOption("ESTIMATED_AGE"); await f(t.age).fill("40");
  await f(t.dobIs).selectOption("UNKNOWN");
  await f(t.dobIs).selectOption("KNOWN"); await f(t.dob).fill("01/02/1986");
  const sexValues = await f(t.sex).locator("option").evaluateAll(o => o.map(x => x.value).filter(Boolean));
  if (sexValues.sort().join() !== "female,male") throw new Error(`sex options are ${sexValues.join(",")}, not male|female only`);
  await f(t.sex).selectOption("female");
  await f(t.language).selectOption(lang);
  await f(t.phone).fill("+237 6 77 00 00 01");
  await f(t.town).fill("Douala, Akwa");
  await f(t.kin).fill("SYNTHETIC kin");
  await f(t.kinPhone).fill("+237 6 77 00 00 02");
  const ids = await f(t.idDoc).locator("option").evaluateAll(o => o.map(x => x.value).filter(Boolean));
  if (ids.length) { await f(t.idDoc).selectOption(ids[0]); await f(t.docNumber).fill(`SYN${uniq}`.toUpperCase()); await f(t.issuedBy).fill("SYNTHETIC"); }
  await reg.locator("[data-reception-consent]").selectOption("notpossible");
  const saved = awaitResponse(page, r => isPost(r, /\/api\/registry\/proxy\/register$/));
  const follow = awaitResponse(page, r => isPost(r, /consent-followups$/));
  await reg.locator("[data-reception-save-patient]").click();
  let sr = await saved;
  if (!sr) {
    // A same-name record found: the desk asks to rule it out.
    const tick = pref(reg.locator("[data-reception-not-same]"), reg.locator('[role=alert] input[type="checkbox"]'));
    if (!(await tick.count())) throw new Error("registration was not sent and no duplicate question was shown");
    await tick.check();
    const again = awaitResponse(page, r => isPost(r, /\/api\/registry\/proxy\/register$/));
    await reg.locator("[data-reception-save-patient]").click();
    sr = await again;
  }
  if (!okStatus(sr?.status())) throw new Error(`register ${sr?.status()}`);
  s.patientId = (await sr.json()).patientId; s.regCap = await capture(sr);
  if (sql(CLIN, `SELECT count(*) FROM patient_master_index WHERE patient_id='${s.patientId}'`) !== "1") throw new Error("registered patient not in the master index");
  const fr = await follow;
  if (!okStatus(fr?.status())) throw new Error(`consent follow-up ${fr?.status()}`);
  s.followCap = await capture(fr);
  if (sql(PRIV, `SELECT count(*) FROM medicuria_privacy.consent_followups WHERE subject_ref='${s.patientId}' AND status='OPEN' AND source='RECEPTION'`) !== "1")
    throw new Error("consent follow-up row not read back OPEN in the privacy database");
  const attrs = sql(CLIN, `SELECT count(*) FROM patient_identity_attributes WHERE patient_id='${s.patientId}'`);
  if (Number(attrs) < 3) throw new Error(`only ${attrs} contact/address/ID attributes were kept`);
  // With ?arrival= the desk returns to Confirm identity with the patient chosen.
  await page.waitForURL(u => u.searchParams.get("desk") === "identify" && u.searchParams.get("patient") === s.patientId, { timeout: 15000 });
}
async function registerReplay(page, lang, s) {
  const again = await replay(page, s.regCap);
  if (!okStatus(again.status) || again.json?.patientId !== s.patientId) throw new Error(`replayed registration answered ${again.status} ${again.json?.patientId ?? ""}`);
  const cmd = JSON.parse(s.regCap.body).commandId;
  if (sql(CLIN, `SELECT count(*) FROM patient_registration_command_claim WHERE command_id='${cmd}'`) !== "1") throw new Error("replayed registration claimed twice");
  const f = await replay(page, s.followCap);
  if (f.status >= 500) throw new Error(`replayed consent follow-up answered ${f.status}`);
  if (sql(PRIV, `SELECT count(*) FROM medicuria_privacy.consent_followups WHERE subject_ref='${s.patientId}'`) !== "1") throw new Error("replayed consent follow-up wrote a second row");
}

/* ---------------- Patient search ---------------- */
async function patientSearch(page, lang, s) {
  await open(page, lang, "patients");
  const list = page.locator('[data-reception-list="patients"]');
  await list.waitFor({ timeout: 15000 });
  await list.locator("[data-reception-search], .cx-search input").first().fill(`E2E ${lang} ${s.vp} SYNTHETIC ${uniq}`);
  await list.locator(`tbody tr[data-row="${s.patientId}"]`).waitFor({ timeout: 15000 });
  await list.locator("[data-reception-search], .cx-search input").first().fill(s.patientId.slice(0, 8));
  await list.locator(`tbody tr[data-row="${s.patientId}"]`).waitFor({ timeout: 15000 });
}

/* ---------------- Confirm identity ---------------- */
async function confirmIdentity(page, lang, s) {
  const t = T[lang];
  await open(page, lang, "identify", `arrival=${encodeURIComponent(s.arrivalId)}&patient=${encodeURIComponent(s.patientId)}`);
  const pg = page.locator("[data-reception-identify-page]");
  await pg.waitFor({ timeout: 15000 });
  await pg.locator("[data-reception-service-point]").selectOption(s.pointId);
  if ((await pg.getByLabel(t.visitType, { exact: true }).count()) !== 1) throw new Error(`no field labelled ${t.visitType}`);
  await pg.locator("[data-reception-visit-type]").selectOption("NEW_PROBLEM");
  await pg.locator("[data-reception-payment-intent]").selectOption("INSURANCE_CHECKED");
  const sent = awaitResponse(page, r => isPost(r, new RegExp(`/arrivals/${s.arrivalId}/identify$`)));
  await pg.locator("[data-reception-send-queue]").click();
  const r = await sent; if (!okStatus(r?.status())) throw new Error(`identify ${r?.status()}`);
  s.idCap = await capture(r);
  await pg.getByText(t.joined, { exact: true }).waitFor({ timeout: 15000 });
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE arrival_id='${s.arrivalId}' AND state='REGISTERED' AND patient_id='${s.patientId}' AND visit_type='NEW_PROBLEM'`) !== "1")
    throw new Error("arrival not REGISTERED for the patient with the visit type in the database");
}
async function identifyPersistsAndReplay(page, lang, s) {
  await openArrivals(page, lang);
  const row = await findArrival(page, s);
  const stage = (await pref(row.locator("[data-reception-stage]"), row.locator(".pill")).innerText()).trim();
  const known = T[lang].chips.slice(1);
  if (!known.includes(stage) || stage === known[0]) throw new Error(`stage shown after identify is "${stage}"`);
  s.stage = stage;
  const again = await replay(page, s.idCap);
  if (again.status >= 500) throw new Error(`replayed identify answered ${again.status}`);
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE patient_id='${s.patientId}' AND state='REGISTERED'`) !== "1") throw new Error("replayed identify changed the arrival count");
}

/* ---------------- Chips and queue row actions ---------------- */
async function chips(page, lang) {
  await openArrivals(page, lang);
  const bar = page.locator('[data-reception-list="arrivals"]').locator("[data-reception-chips], .cx-chips").first();
  await bar.waitFor({ timeout: 15000 });
  for (const label of T[lang].chips) {
    const k = ["all", "toConfirm", "atCashier", "waiting", "called", "seen", "removed"][T[lang].chips.indexOf(label)];
    const chip = pref(bar.locator(`[data-reception-chip="${k}"]`), bar.locator("button", { hasText: label }));
    await chip.click();
    if ((await chip.getAttribute("aria-pressed")) !== "true") throw new Error(`chip ${label} did not select`);
  }
  await bar.locator("button").first().click();
}
async function queueActions(page, lang, s) {
  const t = T[lang];
  await openArrivals(page, lang);
  let row = await findArrival(page, s);
  let call = row.locator('[data-reception-queue="CALL"]');
  if (!(await call.count())) {
    // Held at the queue gate (triage first look / payment check settings): release it the way those desks do (tests/helpers/release-arrival.cjs,
    // personas wardnurse and cashier; wardnurse holds triage:* only with MEDICURIA_SYNTHETIC_PILOT_ROLES=1, init/pilot-roles.catalog:10).
    if (!s.patientId) throw new NotVerified("no registered patient to release the arrival for");
    const res = await releaseArrival({ arrivalId: s.arrivalId, patientId: s.patientId, pointId: s.pointId, browser: page.context().browser(), signIn, web: WEB });
    for (const st of res.steps || []) record(lang, `reception-arrivals-${s.vp}`, "release-" + st.step, st.status, st.detail);
    if (!res.released) throw new Blocked(`arrival "${s.stage}" could not be released for Call: ${res.blockedReason}`);
    await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
    row = await findArrival(page, s);
    call = row.locator('[data-reception-queue="CALL"]');
    await call.first().waitFor({ timeout: 20000 }).catch(() => {});
    if (!(await call.count())) throw new Error(`arrival released (queued) but Call is not offered on its row`);
  }
  if (await call.isDisabled()) throw new NotVerified(`Call is switched off: ${await call.getAttribute("title")}`);
  const act = async (re, btn) => { const p = awaitResponse(page, r => isPost(r, re)); await btn.click(); const r = await p; if (!okStatus(r?.status())) throw new Error(`${re} ${r?.status()}`); return r; };
  const first = await act(/\/consultation\/queue\/[^/]+$/, call);
  const callCap = await capture(first);
  row = arrivalRow(page, s.arrivalId);
  await row.getByRole("button", { name: t.callAgain, exact: true }).waitFor({ timeout: 15000 });
  await act(/\/consultation\/queue\/[^/]+$/, row.locator('[data-reception-queue="CALL"]'));
  const sent = row.locator('[data-reception-queue="SENT_IN"]');
  await act(/\/consultation\/queue\/[^/]+$/, sent);
  await pref(row.locator('[data-reception-stage-gone-in]'), row.locator(".pill", { hasText: t.goneIn })).waitFor({ timeout: 15000 });
  const again = await replay(page, callCap);
  if (again.status >= 500) throw new Error(`replayed call answered ${again.status}`);
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  row = await findArrival(page, s);
  await pref(row.locator('[data-reception-stage-gone-in]'), row.locator(".pill", { hasText: t.goneIn })).waitFor({ timeout: 15000 });
}
async function removeArrival(page, lang, s) {
  const t = T[lang];
  const name = `${s.name} remove`;
  const r = await addWalkIn(page, lang, s, name);
  await openArrivals(page, lang);
  const list = page.locator('[data-reception-list="arrivals"]');
  await list.locator("[data-reception-search], .cx-search input").first().fill(name);
  await arrivalRow(page, r.id).click();
  const panel = page.locator("[data-reception-panel]");
  await panel.waitFor({ timeout: 15000 });
  await pref(panel.locator("[data-reception-remove]"), panel.getByRole("button", { name: t.remove, exact: true })).click();
  const form = page.locator('[data-reception-form="remove"]');
  await pref(form.locator("[data-reception-remove-reason]"), form.getByLabel(t.reason, { exact: true })).selectOption({ index: 2 });
  const p = awaitResponse(page, x => isPost(x, new RegExp(`/arrivals/${r.id}/cancel$`)));
  await pref(form.locator("[data-reception-remove-confirm]"), form.getByRole("button", { name: t.remove, exact: true })).click();
  const rr = await p; if (!okStatus(rr?.status())) throw new Error(`remove ${rr?.status()}`);
  if (arrivalState(r.id) !== "CANCELLED") throw new Error("removed arrival not CANCELLED in the database");
  const again = await replay(page, await capture(rr));
  if (again.status >= 500) throw new Error(`replayed remove answered ${again.status}`);
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  await pref(list.locator('[data-reception-chip="removed"]'), list.locator(".cx-chips button", { hasText: T[lang].chips[6] })).click();
  await list.locator("[data-reception-search], .cx-search input").first().fill(name);
  await arrivalRow(page, r.id).waitFor({ timeout: 15000 });
}

/* ---------------- Print previews (M31 print release) ---------------- */
const releases = () => Number(sql(OPS, "SELECT count(*) FROM medicuria_operations.m31_print_releases WHERE document_kind='RECEPTION_SHEET'"));
async function printFrom(page, lang, button) {
  const t = T[lang];
  await button.click();
  const pv = page.locator("[data-reception-preview]");
  await pv.waitFor({ timeout: 15000 });
  await pv.locator("[data-reception-sheet] table").first().waitFor({ timeout: 15000 });
  const before = releases();
  const p = awaitResponse(page, r => isPost(r, /\/M31\/print-releases$/));
  await pref(pv.locator("[data-reception-preview-print]"), pv.getByRole("button", { name: t.print, exact: true })).click();
  const r = await p; if (!okStatus(r?.status())) throw new Error(`print release ${r?.status()}`);
  if (releases() !== before + 1) throw new Error("print release row not written in the operations database");
  const again = await replay(page, await capture(r));
  if (again.status >= 500) throw new Error(`replayed print release answered ${again.status}`);
  if (releases() !== before + 1) throw new Error("replayed print release wrote a second row");
  await pref(pv.locator("[data-reception-preview-close]"), pv.getByRole("button", { name: t.close, exact: true })).click();
  await pv.waitFor({ state: "detached", timeout: 10000 });
}
async function printTicket(page, lang, s) {
  await openArrivals(page, lang);
  const row = await findArrival(page, s);
  await row.click();
  const panel = page.locator("[data-reception-panel]");
  await panel.waitFor({ timeout: 15000 });
  await printFrom(page, lang, pref(panel.locator('[data-reception-print="ticket"]'), panel.locator("[data-reception-print]", { hasText: T[lang].printTicket })));
}
async function printRegister(page, lang) {
  await openArrivals(page, lang);
  await printFrom(page, lang, pref(page.locator('[data-reception-print="register"]'), page.locator("[data-reception-print]", { hasText: T[lang].printRegister })));
}

async function noOverflow(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) throw new Error(`horizontal page overflow ${over}px`);
}
// Wrong role: a lab technician sees no reception walk-in action and the arrivals and registry commands are refused, writing nothing.
async function wrongRole(page, lang, s) {
  await signIn(page, "labtech");
  await page.goto(WEB + desk("arrivals"), { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const walk = page.locator("[data-reception-walk-in]");
  if ((await walk.count()) && !(await walk.isDisabled())) throw new Error("Add walk-in offered to a lab technician");
  const cmd = newUuid();
  const body = s.walkCap ? { ...JSON.parse(s.walkCap.body), commandId: cmd } : { commandId: cmd, pointId: newUuid(), name: "SYNTHETIC denied" };
  const r = await page.evaluate(async b => {
    const csrf = (document.cookie.split("; ").find(c => /csrf=/.test(c)) || "").split("=").slice(1).join("=");
    const res = await fetch("/api/clinical/triage/arrivals", { method: "POST", cache: "no-store", body: JSON.stringify(b), headers: { "Content-Type": "application/json", "x-synq-ops-csrf": csrf } });
    return res.status;
  }, body);
  if (![401, 403].includes(r)) throw new Error(`arrivals answered ${r} to a lab technician`);
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE command_id='${cmd}'`) !== "0") throw new Error("arrival written for a refused role");
  const reg = await page.evaluate(async () => (await fetch("/api/registry/proxy/page?order=recent&limit=1", { cache: "no-store" })).status);
  if (![401, 403].includes(reg)) throw new NotVerified(`registry page read answered ${reg} to a lab technician (lab may hold patient:read)`);
}

// Unsaved entries on Register patient (m01.reception.unsavedChangesWarning, reception-kit.tsx useUnsavedWarning): ON -> leaving by a menu link
// with typed entries asks (window.confirm, while html carries data-reception-unsaved-dialog) and, answered "stay", keeps the page;
// OFF (default) -> leaves freely. Both values are proven; the setting is restored in finally.
async function unsavedGuard(page, lang, value) {
  const t = T[lang];
  const browser = page.context().browser();
  const h = await settingsKit.withReceptionSettings({ browser, signIn, changes: { unsavedChangesWarning: value }, Blocked });
  try {
    await open(page, lang, "register");
    const reg = page.locator("[data-reception-register]");
    await reg.waitFor({ timeout: 15000 });
    await page.waitForTimeout(1000); // settings read
    await pref(reg.locator('[data-reception-field="fn"]'), reg.getByLabel(t.family, { exact: true })).fill("SYNTHETIC unsaved");
    const away = page.locator('nav a[href^="/workforce"]:not([href*="desk=register"])').first();
    if (!(await away.count())) throw new NotVerified("no sidebar link to leave by");
    let asked = null;
    const onDialog = async d => { asked = { message: d.message(), hook: await page.evaluate(() => document.documentElement.hasAttribute("data-reception-unsaved-dialog")).catch(() => false) }; await d.dismiss(); };
    page.on("dialog", onDialog);
    try { await away.click(); await page.waitForTimeout(1500); } finally { page.off("dialog", onDialog); }
    const desk = new URL(page.url()).searchParams.get("desk");
    if (value === "ON") {
      if (!asked) throw new Error("unsavedChangesWarning=ON: leaving with typed entries did not ask");
      if (!asked.hook) throw new Error("unsavedChangesWarning=ON: [data-reception-unsaved-dialog] not set while asking");
      if (desk !== "register") throw new Error("unsavedChangesWarning=ON: answering stay still left the page");
    } else {
      if (asked) throw new Error(`unsavedChangesWarning=OFF: leaving asked "${asked.message}"`);
      if (desk === "register") throw new Error("unsavedChangesWarning=OFF: the link did not leave the register page");
    }
  } finally { const w = await h.restore(); if (w) console.log(w); }
}
// m01.reception.defaultRegistrationLanguage: the register form's Language select starts on the setting (ReceptionPages.tsx:565-570).
async function registrationLanguage(page, lang, value) {
  const t = T[lang];
  const browser = page.context().browser();
  const h = await settingsKit.withReceptionSettings({ browser, signIn, changes: { defaultRegistrationLanguage: value }, Blocked });
  try {
    await open(page, lang, "register");
    const reg = page.locator("[data-reception-register]");
    await reg.waitFor({ timeout: 15000 });
    const sel = pref(reg.locator('[data-reception-field="lg"]'), reg.getByLabel(t.language, { exact: true }));
    const deadline = Date.now() + 10000; let got = "";
    while (Date.now() < deadline) { got = await sel.inputValue(); if (got === value) return; await page.waitForTimeout(300); }
    throw new Error(`defaultRegistrationLanguage=${value}: form preselects "${got}"`);
  } finally { const w = await h.restore(); if (w) console.log(w); }
}
// Offline: the shell's connection chip ([data-online], AppShell.tsx) says Offline / Hors ligne without a connection and Online / En ligne after.
async function offlineChip(page, lang) {
  const word = { en: ["Online", "Offline"], fr: ["En ligne", "Hors ligne"] }[lang];
  await openArrivals(page, lang);
  const chip = page.locator("[data-online]").first();
  await chip.waitFor({ state: "attached", timeout: 15000 });
  await page.context().setOffline(true);
  try {
    await page.waitForFunction(() => document.querySelector("[data-online]")?.getAttribute("data-online") === "false", null, { timeout: 10000 });
    const off = (await chip.textContent()) || "";
    if (!off.includes(word[1])) throw new Error(`connection chip did not say ${word[1]} while offline: ${off.trim()}`);
  } finally { await page.context().setOffline(false); }
  await page.waitForFunction(() => document.querySelector("[data-online]")?.getAttribute("data-online") === "true", null, { timeout: 10000 });
  const back = (await chip.textContent()) || "";
  if (!back.includes(word[0])) throw new Error(`connection chip did not say ${word[0]} after reconnecting: ${back.trim()}`);
}

async function journey(page, lang, vp) {
  const screen = `reception-arrivals-${vp}`;
  const s = { vp, name: `SYNTHETIC-E2E walkin ${lang} ${vp} ${uniq}` };
  await page.addInitScript(() => { window.print = () => {}; });
  try { await signIn(page, "registrar"); }
  catch (e) { record(lang, screen, "setup", e instanceof Blocked ? "BLOCKED" : "BROKEN", String(e.message).slice(0, 300)); return; }
  await step(page, lang, screen, "my-work-tiles", () => myWork(page, lang));
  await step(page, lang, screen, "walk-in-add", () => walkIn(page, lang, s));
  if (!s.arrivalId) return;
  await step(page, lang, screen, "walk-in-reload-replay", () => walkInPersists(page, lang, s));
  await step(page, lang, screen, "register-all-fields-consent-followup", () => register(page, lang, s));
  if (s.patientId) {
    await step(page, lang, screen, "register-replay-no-duplicate", () => registerReplay(page, lang, s));
    await step(page, lang, screen, "patient-search", () => patientSearch(page, lang, s));
    await step(page, lang, screen, "confirm-identity-registered", () => confirmIdentity(page, lang, s));
    await step(page, lang, screen, "identify-reload-replay-stage", () => identifyPersistsAndReplay(page, lang, s));
  }
  await step(page, lang, screen, "arrivals-chips", () => chips(page, lang));
  await step(page, lang, screen, "call-callagain-gonein", () => queueActions(page, lang, s));
  await step(page, lang, screen, "remove-arrival", () => removeArrival(page, lang, s));
  await step(page, lang, screen, "print-ticket-release", () => printTicket(page, lang, s));
  await step(page, lang, screen, "print-arrivals-register-release", () => printRegister(page, lang));
  for (const v of ["ON", "OFF"]) await step(page, lang, screen, "setting-unsaved-warning-" + v.toLowerCase(), () => unsavedGuard(page, lang, v));
  for (const v of ["en", "fr"]) await step(page, lang, screen, "setting-registration-language-" + v, () => registrationLanguage(page, lang, v));
  await step(page, lang, screen, "offline-connection-chip", () => offlineChip(page, lang));
  await step(page, lang, screen, "no-horizontal-overflow", () => noOverflow(page));
  await step(page, lang, screen, "wrong-role-refused", () => wrongRole(page, lang, s));
}

drawnNav.run({
  module: "RECEPTION", out: "e2e-reception-arrivals-results", failOnBlocked: true,
  api: "/api/clinical/triage/arrivals", deniedPersona: "labtech",
  roles: [{ role: "R08", persona: "registrar", items: ["Arrivals", "Register patient", "Patients"] /* "My work" is the menu home, not a drawn item; its tiles are walked above */ }],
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
