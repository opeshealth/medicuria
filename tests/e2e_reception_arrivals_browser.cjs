#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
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
const { randomUUID } = require("node:crypto");

const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { revealAccount } = require("../deploy/synthetic/e2e/reveal-account.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const e2eEnv = require("./helpers/e2e-env.cjs");
const WEB = e2eEnv.WEB_ORIGIN; // E2E_WEB_ORIGIN, default the CI host
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-reception-arrivals-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
const desk = (v, extra = "") => `/workforce?desk=${v}${extra ? "&" + extra : ""}`;
const { releaseArrival } = require("./helpers/release-arrival.cjs");
const settingsKit = require("./helpers/reception-settings.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const CLIN = "clinical_synthetic_test", PRIV = "privacy_synthetic_test", OPS = "operations_synthetic_test";

function sql(db, query) {
  // Evidence reads through the stack's own postgres container as admin; the app itself uses restricted roles.
  return e2eEnv.sql(db, query); // E2E_PG_EXEC: CI compose postgres by default, "demo" for the Patroni leader
}
const newUuid = () => e2eEnv.newUuid();
// Prefer the proposed stable data-* selector; the label/role/class fallback stays until the screen carries it.
const { fieldByLabel } = require("./helpers/field-by-label.cjs");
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
    age: "Âge en années, si la date est inconnue", sex: "Sexe *", language: "Langue *", phone: "Téléphone", town: "Ville et quartier", kin: "Proche à prévenir",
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
  await waitUntil(page, l => document.querySelector("main")?.lang === l, lang, 10000);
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
let documentsMade = 0; // Each registered person has an own document number: a number already on a record is refused (409).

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
// A fresh CI stack starts with no consultation point, so the walk-in form has no Service to choose. Once per run, create one
// SYNTHETIC point through the web app's own BFF (POINTS_BASE /points, apps/web/lib/consultation/admin.ts) as a persona holding
// consultation:manage (default "orgeditor", E2E_POINT_ADMIN_PERSONA). Returns true only when a new active point now exists.
let pointEnsured = false;
async function ensureActivePoint(browser) {
  if (pointEnsured) return false;
  pointEnsured = true;
  if (Number(sql(CLIN, "SELECT count(*) FROM consultation_points WHERE active")) > 0) return false;
  const persona = process.env.E2E_POINT_ADMIN_PERSONA || "orgeditor";
  const { ctx, page } = await adminPage(browser, persona);
  try {
    const base = "/api/clinical/triage/consultation/points";
    const code = "E2E" + String(uniq).replace(/[^A-Za-z0-9]/g, "").slice(-8).toUpperCase();
    const commandId = newUuid();
    const r = await bff(page, "POST", base, { commandId, code, nameEn: "SYNTHETIC-E2E point", nameFr: "Point SYNTHETIC-E2E", department: "OPD" }, { "Idempotency-Key": commandId });
    if (![200, 201].includes(r.status)) throw new Blocked(`no active consultation point and ${persona} could not create one (${r.status})`);
    const id = r.json?.pointId;
    if (id && sql(CLIN, `SELECT active FROM consultation_points WHERE point_id='${id}'`) !== "t") {
      const cur = ((await bff(page, "GET", base)).json?.points || []).find(p => p.pointId === id);
      const a = await bff(page, "POST", base + "/" + id, { expectedRevision: cur?.revision ?? 0, nameEn: cur?.nameEn, nameFr: cur?.nameFr, department: cur?.department, active: true }, { "Idempotency-Key": newUuid() });
      if (![200, 201].includes(a.status)) throw new Blocked(`created point ${id} but could not activate it (${a.status})`);
    }
    return Number(sql(CLIN, "SELECT count(*) FROM consultation_points WHERE active")) > 0;
  } finally { await ctx.close().catch(() => {}); }
}
async function addWalkIn(page, lang, s, name) {
  const t = T[lang];
  await openArrivals(page, lang);
  await page.locator("[data-reception-walk-in]").click();
  const form = page.locator('[data-reception-form="walk-in"]');
  await form.waitFor({ timeout: 15000 });
  await pref(form.locator('[data-reception-field="name"]'), fieldByLabel(form, t.fullName)).fill(name);
  await pref(form.locator('[data-reception-field="phone"]'), fieldByLabel(form, t.phoneOpt)).fill("+237 6 99 00 00 00");
  const svc = pref(form.locator('[data-reception-field="point"]'), fieldByLabel(form, t.service));
  // The Service list is filled after the points are read: give it time before judging it empty.
  await svc.locator("option:not([value=''])").first().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
  let opts = await svc.locator("option").evaluateAll(o => o.map(x => x.value).filter(Boolean));
  if (!opts.length && await ensureActivePoint(page.context().browser())) {
    // A fresh CI stack has no consultation point: one SYNTHETIC point was created, so the form is reopened to read it.
    return addWalkIn(page, lang, s, name);
  }
  if (!opts.length) {
    const active = Number(sql(CLIN, "SELECT count(*) FROM consultation_points WHERE active"));
    throw new Blocked(`no consultation point offered as Service (${active} active in the database${active ? "; the form does not list them" : ""})`);
  }
  await svc.selectOption(opts[0]);
  s.pointId = opts[0];
  // The reason is asked for only where the consultation point has a written question to keep it in; otherwise the form says who asks it.
  const reason = pref(form.locator('[data-reception-field="reason"]'), fieldByLabel(form, t.visitReason));
  if (await reason.count()) await reason.fill("SYNTHETIC-E2E walk-in");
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
  const f = label => pref(reg.locator(`[data-reception-field="${KEY[label]}"]`), fieldByLabel(reg, label));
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
  // The type is compulsory (22 December 2026) and starts empty; "No document presented" is always offered.
  const idType = reg.locator("[data-reception-id-type]");
  if (await idType.inputValue() !== "") throw new Error("the identity document type is chosen before anyone asked the patient");
  const ids = await idType.locator("option").evaluateAll(o => o.map(x => x.value).filter(Boolean));
  if (!ids.includes("NONE")) throw new Error("no choice for a person without papers");
  const real = ids.filter(x => x !== "NONE");
  await idType.selectOption(real[0] || "NONE");
  if (real.length) { await reg.locator("#rx-reg-idn").fill(`SYN${uniq}${++documentsMade}`.toUpperCase()); await reg.locator("#rx-reg-iss").fill("SYNTHETIC"); }
  await reg.locator("[data-reception-consent]").selectOption("notpossible");
  const watch = () => [awaitResponse(page, r => isPost(r, /\/api\/registry\/proxy\/register$/)), awaitResponse(page, r => isPost(r, /consent-followups$/))];
  let saved, follow;
  // A record with the same name or phone (every run registers the same synthetic number): the desk sends nothing and asks to rule it out first.
  const tick = pref(reg.locator("[data-reception-not-same]"), reg.locator('[role=alert] input[type="checkbox"]')).first();
  // The service limits searches per person and minute, and this run searches faster than a person: the desk then says so and saves nothing.
  // Like the receptionist, wait for the minute to pass and press Save again (once).
  const limited = reg.getByRole("alert").filter({ hasText: /in one minute|en une minute/ }).first();
  const press = async () => {
    [saved, follow] = watch();
    await reg.locator("[data-reception-save-patient]").click();
    const none = p => p.then(() => {}, () => new Promise(() => {}));   // a wait that ran out decides nothing
    return Promise.race([saved.catch(() => undefined), none(tick.waitFor({ state: "visible", timeout: 20000 })).then(() => null),
      none(limited.waitFor({ state: "visible", timeout: 20000 })).then(() => "limited")]);
  };
  let sr = await press();
  if (sr === "limited") { await page.waitForTimeout(61000); sr = await press(); }
  if (sr === "limited") throw new Error("the patient search limit still refused the save after a minute");
  if (sr === undefined) throw new Error("registration was not sent and no duplicate question was shown");
  if (sr === null) {
    await tick.check();
    [saved, follow] = watch();
    await reg.locator("[data-reception-save-patient]").click();
    sr = await saved;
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
  // The address names the desk only; the patient travels in the history entry (lib/patient-context/plain-address.ts).
  await page.waitForURL(u => u.searchParams.get("desk") === "identify" && !u.searchParams.has("patient"), { timeout: 15000 });
  await waitUntil(page, id => new URL(window.history.state?.__medicuriaRecord ?? "/", location.origin).searchParams.get("patient") === id, s.patientId, 15000);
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
  await pg.locator("[data-reception-send-queue]").waitFor({ timeout: 20000 });
  // A hospital with one consultation point is not asked which: the list then does not stand on the page.
  if (await pg.locator("[data-reception-service-point]").count()) await pg.locator("[data-reception-service-point]").selectOption(s.pointId);
  if ((await fieldByLabel(pg, t.visitType).count()) !== 1) throw new Error(`no field labelled ${t.visitType}`);
  await pg.locator("[data-reception-visit-type]").selectOption("NEW_PROBLEM");
  await pg.locator("[data-reception-payment-intent]").selectOption("INSURANCE_CHECKED");
  const sent = awaitResponse(page, r => isPost(r, new RegExp(`/arrivals/${s.arrivalId}/identify$`)));
  await pg.locator("[data-reception-send-queue]").click();
  const r = await sent; if (!okStatus(r?.status())) throw new Error(`identify ${r?.status()}`);
  s.idCap = await capture(r);
  // The page says it, then goes to the list, which says it again with the ticket number; on a quick stack only the second is still there.
  await page.getByText(/(^|G-\d+ )(Joined the triage queue\.|Dans la file du triage\.|joined the triage queue|est dans la file du triage)/).first().waitFor({ timeout: 15000 });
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
  const first = await act(/\/arrivals\/queue\/[^/]+$/, call);
  const callCap = await capture(first);
  row = arrivalRow(page, s.arrivalId);
  await row.getByRole("button", { name: t.callAgain, exact: true }).waitFor({ timeout: 15000 });
  // Call again is its own desk action (CALL_AGAIN) on the front-desk queue (/api/clinical/triage/arrivals/queue/{entryId}).
  await act(/\/arrivals\/queue\/[^/]+$/, row.locator('[data-reception-queue="CALL_AGAIN"]'));
  const sent = row.locator('[data-reception-queue="SENT_IN"]');
  await act(/\/arrivals\/queue\/[^/]+$/, sent);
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
  await pref(form.locator("[data-reception-remove-reason]"), fieldByLabel(form, t.reason)).selectOption({ index: 2 });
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
  // The ticket is a large number with label and value lines, not a table: wait for the sheet itself.
  await pv.locator("[data-reception-sheet] .mc-lh-paper").first().waitFor({ timeout: 15000 });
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
  // The arrivals proxy answers a refusal of the service as 404 not_found (lib/clinical-cell.mjs), so an outsider cannot tell what exists.
  if (![401, 403, 404].includes(r)) throw new Error(`arrivals answered ${r} to a lab technician`);
  if (sql(CLIN, `SELECT count(*) FROM consultation_arrivals WHERE command_id='${cmd}'`) !== "0") throw new Error("arrival written for a refused role");
  const reg = await page.evaluate(async () => (await fetch("/api/registry/proxy/page?order=recent&limit=1", { cache: "no-store" })).status);
  if (![401, 403].includes(reg)) throw new NotVerified(`registry page read answered ${reg} to a lab technician (lab may hold patient:read)`);
}

// Unsaved entries on Register patient (m01.reception.unsavedChangesWarning, reception-kit.tsx useUnsavedWarning): ON -> leaving by a menu link
// with typed entries asks (the shared dialog, while html carries data-reception-unsaved-dialog) and, answered "stay", keeps the page;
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
    await pref(reg.locator('[data-reception-field="fn"]'), fieldByLabel(reg, t.family)).fill("SYNTHETIC unsaved");
    const away = page.locator('#app-sidebar nav a[href^="/workforce"]:not([href*="desk=register"])').first(); // the closed profile menu has links too
    if (!(await away.count())) throw new NotVerified("no sidebar link to leave by");
    if (!(await away.isVisible())) await shellControls.openPhoneMenu(page); // a phone keeps the menu closed
    // The question is the shared dialog of the app (reception-kit.tsx, confirmAccessible), not the browser's own box.
    const asked = await settingsKit.leaveAndStay(page, lang, () => away.click());
    const desk = new URL(page.url()).searchParams.get("desk");
    if (value === "ON") {
      if (!asked) throw new Error("unsavedChangesWarning=ON: leaving with typed entries did not ask");
      if (!asked.marked) throw new Error("unsavedChangesWarning=ON: [data-reception-unsaved-dialog] not set while asking");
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
    const sel = pref(reg.locator('[data-reception-field="lg"]'), fieldByLabel(reg, t.language));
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
  const says = (text, w) => text.toLowerCase().includes(w.toLowerCase()); // the French drawing writes "Serveur : en ligne (local)"
  await chip.waitFor({ state: "attached", timeout: 15000 });
  await page.context().setOffline(true);
  try {
    await waitUntil(page, () => document.querySelector("[data-online]")?.getAttribute("data-online") === "false", null, 10000);
    const off = (await chip.textContent()) || "";
    if (!says(off, word[1])) throw new Error(`connection chip did not say ${word[1]} while offline: ${off.trim()}`);
  } finally { await page.context().setOffline(false); }
  await waitUntil(page, () => document.querySelector("[data-online]")?.getAttribute("data-online") === "true", null, 10000);
  const back = (await chip.textContent()) || "";
  if (!says(back, word[0])) throw new Error(`connection chip did not say ${word[0]} after reconnecting: ${back.trim()}`);
}

/* ---------------- Both-ways settings that need a fresh identified arrival (CI and demo synthetic data only) ---------------- */
// Each run makes a new walk-in, registers a new SYNTHETIC patient and confirms identity with the given visit type and payment choice,
// through the same screens as above. Settings are changed through the web app's own BFF routes by a persona holding the right, and the
// value read before the change is written back in finally.
const { api: bff } = require("./helpers/release-arrival.cjs");
const BILL = "/api/billing-and-cashier/proxy/";
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function adminPage(browser, persona) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  try { await signIn(page, persona); } catch (e) { await ctx.close().catch(() => {}); throw e; }
  return { ctx, page };
}
// M19 facility setting (FacilitySettings.change: {value, expectedVersion, reason, commandId}; m19:config, held by persona "billingconfigmaker"; a cashier is refused unless the hospital allows it,
// deploy/synthetic/init/personas.catalog). A two-person M19 would answer a proposal: reported as Blocked, never approved here.
async function withM19Setting(browser, key, value) {
  const persona = process.env.E2E_M19_CONFIG_PERSONA || "billingconfigmaker";
  const { ctx, page } = await adminPage(browser, persona);
  const read = async () => {
    const r = await bff(page, "GET", BILL + "settings");
    const row = (r.json?.settings || []).find(x => x.key === key);
    // Only a setting that itself waits for a second person carries "proposal"; other settings of the module may still be changed by one person.
    return { status: r.status, row, twoPerson: !!row && "proposal" in row };
  };
  const put = async v => {
    const cur = await read();
    if (cur.status !== 200 || !cur.row) return { status: cur.status, json: null };
    const commandId = randomUUID();
    return bff(page, "POST", BILL + "settings/" + key, { value: v, expectedVersion: Number(cur.row.version ?? 0), reason: "E2E synthetic both-ways check", commandId }, { "Idempotency-Key": commandId });
  };
  try {
    const before = await read();
    if (before.status !== 200 || !before.row) throw new Blocked(`${persona} cannot read M19 setting ${key} (${before.status})`);
    if (before.twoPerson) throw new Blocked(`M19 setting ${key} needs a second person here; not changed by the test`);
    const original = before.row.value ?? "TRIAGE";
    const r = await put(value);
    if (![200, 201].includes(r.status)) throw new Blocked(`${persona} could not set ${key}=${value}: ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    const after = await read();
    if (after.row?.value !== value) throw new Error(`${key} reads ${after.row?.value} after setting ${value}`);
    return { cashierPage: page, async restore() {
      try { const b = await put(original); return [200, 201].includes(b.status) ? null : `WARNING: M19 ${key} not restored (${b.status}); restore to ${original}`; }
      catch (e) { return `WARNING: M19 ${key} not restored: ${e.message}`; }
      finally { await ctx.close().catch(() => {}); } } };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}
// Clinical workflow rule (WorkflowRulesHttpHandler: POST {key, commandId, enabled, reasonCode, version}; clinical:workflow_rules, persona
// "hospitaldirector" with MEDICURIA_SYNTHETIC_PILOT_ROLES=1).
async function withWorkflowRule(browser, key, enabled) {
  const persona = settingsKit.REOPEN_ADMIN;
  const URL_ = "/api/hospital-settings/proxy/workflow-rules";
  const { ctx, page } = await adminPage(browser, persona);
  const read = async () => { const r = await bff(page, "GET", URL_); return { status: r.status, rule: (r.json?.rules || []).find(x => x.key === key) }; };
  const put = async v => {
    const cur = await read();
    if (cur.status !== 200 || !cur.rule) return { status: cur.status, json: null };
    const commandId = randomUUID();
    return bff(page, "POST", URL_, { key, commandId, enabled: v, reasonCode: settingsKit.REASON, version: Number(cur.rule.version ?? 0) }, { "Idempotency-Key": commandId });
  };
  try {
    const before = await read();
    if (before.status !== 200 || !before.rule) throw new Blocked(`${persona} cannot read workflow rule ${key} (${before.status})`);
    const original = before.rule.enabled === true;
    const r = await put(enabled);
    if (![200, 201].includes(r.status)) throw new Blocked(`${persona} could not set ${key}=${enabled}: ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    return { async restore() {
      try { const b = await put(original); return [200, 201].includes(b.status) ? null : `WARNING: workflow rule ${key} not restored (${b.status}); restore to ${original}`; }
      catch (e) { return `WARNING: workflow rule ${key} not restored: ${e.message}`; }
      finally { await ctx.close().catch(() => {}); } } };
  } catch (e) { await ctx.close().catch(() => {}); throw e; }
}
/** New walk-in, new SYNTHETIC patient, Confirm identity with visitType / paymentIntent (and a pay-later reason). Returns the run's state. */
async function freshIdentified(page, lang, vp, tag, { visitType, paymentIntent, payLater }) {
  const s = { vp, name: `SYNTHETIC-E2E ${tag} ${lang} ${vp} ${uniq}` };
  const w = await addWalkIn(page, lang, s, s.name);
  s.arrivalId = w.id;
  await register(page, lang, s);
  const pg = page.locator("[data-reception-identify-page]");
  await pg.waitFor({ timeout: 15000 });
  await pg.locator("[data-reception-send-queue]").waitFor({ timeout: 20000 });
  // A hospital with one consultation point is not asked which: the list then does not stand on the page.
  if (await pg.locator("[data-reception-service-point]").count()) await pg.locator("[data-reception-service-point]").selectOption(s.pointId);
  await pg.locator("[data-reception-visit-type]").selectOption(visitType);
  await pg.locator("[data-reception-payment-intent]").selectOption(paymentIntent);
  if (payLater) await pg.locator("[data-reception-pay-later]").fill(payLater);
  const sent = awaitResponse(page, r => isPost(r, new RegExp(`/arrivals/${s.arrivalId}/identify$`)));
  await pg.locator("[data-reception-send-queue]").click();
  const r = await sent; if (!okStatus(r?.status())) throw new Error(`identify ${r?.status()}`);
  return s;
}
const readArrivalApi = async (page, s) =>
  ((await bff(page, "GET", "/api/clinical/triage/arrivals?pointId=" + s.pointId)).json?.arrivals || []).find(a => a.arrivalId === s.arrivalId) || null;
/** Polls the cashier's consultation-fee worklist (BillingApi /worklists/consultation-fees, view PENDING) for a row of this visit ref. */
async function feeRow(cashier, visitRef, seconds) {
  for (let i = 0; i < seconds; i++) {
    const r = await bff(cashier, "GET", BILL + "worklists/consultation-fees?view=PENDING&limit=200");
    if (r.status === 200) { const row = (r.json?.items || []).find(x => x.visitRef === visitRef); if (row) return row; }
    else if (![502, 503, 504].includes(r.status)) throw new Error(`consultation fee list answered ${r.status}`);
    await sleep(1000);
  }
  return null;
}
async function stageText(page, lang, s) {
  await openArrivals(page, lang);
  const row = await findArrival(page, s);
  return { row, stage: (await pref(row.locator("[data-reception-stage]"), row.locator(".pill")).innerText()).trim() };
}
// Drives the arrival through triage up to the payment check with a persona that cannot take money, so it stops where the gate holds it for
// the cashier (or goes on when no payment is due). Nothing is bypassed: the refusal is the cashier route answering a non-cashier.
const triageUntilCashier = (browser, s, personas = { cashier: "labtech" }) =>
  releaseArrival({ browser, signIn, web: WEB, arrivalId: s.arrivalId, patientId: s.patientId, pointId: s.pointId, personas, timeoutMs: 60000 });

// consultation_fee_charge_point (M19, registers/facility-settings.d/consultation-charge-point.json; ReceptionArrivalCharges.java).
// RECEPTION (shipped): confirming identity creates the consultation fee keyed on the arrival id (visitRef = arrivalId) and the held visit shows
// At cashier. TRIAGE: no fee at identify; the fee appears for the triage case once triage asks for payment.
async function chargePoint(page, lang, vp, value) {
  const t = T[lang];
  const browser = page.context().browser();
  const h = await withM19Setting(browser, "consultation_fee_charge_point", value);
  try {
    const s = await freshIdentified(page, lang, vp, "charge " + value.toLowerCase(), { visitType: "NEW_PROBLEM", paymentIntent: "SEND_TO_CASHIER" });
    if (value === "RECEPTION") {
      const fee = await feeRow(h.cashierPage, s.arrivalId, 60);
      if (!fee) throw new Error("RECEPTION: no consultation fee with visitRef = arrival id in the cashier worklist after identify");
      if (fee.state === "NOT_CONFIGURED") throw new Blocked(`RECEPTION: fee NOT_CONFIGURED (${fee.reason}): no price mapped for the reception source`);
      const rel = await triageUntilCashier(browser, s);
      const { stage } = await stageText(page, lang, s);
      if (stage !== t.chips[2]) throw new Error(`RECEPTION: stage "${stage}", expected ${t.chips[2]} (release: ${rel.blockedReason || "released"})`);
    } else {
      if (await feeRow(h.cashierPage, s.arrivalId, 20)) throw new Error("TRIAGE: a consultation fee was created at identify (visitRef = arrival id)");
      const rel = await releaseArrival({ browser, signIn, web: WEB, arrivalId: s.arrivalId, patientId: s.patientId, pointId: s.pointId, timeoutMs: 90000 });
      if (!rel.caseId) throw new Error(`TRIAGE: no triage case opened: ${rel.blockedReason}`);
      const collected = rel.steps.some(x => x.step === "cashier-collect" && x.status === "PASS");
      if (!collected) {
        if (rel.released) throw new NotVerified("TRIAGE: visit queued without a payment step (triage.payment_before_consultation off?); fee after triage not observed");
        throw new Error(`TRIAGE: fee for triage case ${rel.caseId} not taken after triage: ${rel.blockedReason}`);
      }
    }
  } finally { const w = await h.restore(); if (w) console.log(w); }
}

// reception.emergency_visit_bypasses_payment (registers/facility-settings.d/reception-emergency.json; V1152 stamp on the arrival).
// ON: EMERGENCY + Emergency pay later + reason -> paymentDeferred, triage still required, reaches the queue without the cashier and shows
// "Pay later (emergency)". OFF: the same visit is held At cashier after triage.
async function emergencyPayLater(page, lang, vp, on) {
  const t = T[lang];
  const words = lang === "fr" ? "Payer plus tard (urgence)" : "Pay later (emergency)";
  const browser = page.context().browser();
  const h = await withWorkflowRule(browser, "reception.emergency_visit_bypasses_payment", on);
  try {
    const s = await freshIdentified(page, lang, vp, "emergency " + (on ? "on" : "off"),
      { visitType: "EMERGENCY", paymentIntent: "EMERGENCY_PAY_LATER", payLater: "SYNTHETIC no money on arrival" });
    const first = await readArrivalApi(page, s);
    if (!first) throw new Error("identified arrival not in the arrivals read");
    if (first.paymentDeferred !== on) throw new Error(`paymentDeferred=${first.paymentDeferred} with the rule ${on ? "ON" : "OFF"}`);
    if (first.admission === "QUEUED" || first.queueState) throw new Error(`queued before triage (admission=${first.admission}, queueState=${first.queueState})`);
    const rel = await triageUntilCashier(browser, s);
    const { row, stage } = await stageText(page, lang, s);
    if (on) {
      if (!rel.released) throw new Error(`ON: emergency pay-later did not reach the queue: ${rel.blockedReason}`);
      if (rel.steps.some(x => x.step.startsWith("cashier"))) throw new Error("ON: the visit went to the cashier");
      if (stage === t.chips[2]) throw new Error("ON: row shows At cashier");
      await row.click().catch(() => {});
      await page.waitForTimeout(800);
      const text = await page.locator("main").innerText();
      if (!text.includes(words)) throw new NotVerified(`ON: queued and paymentDeferred=true, but "${words}" is not shown (stage "${stage}")`);
    } else {
      if (rel.released) throw new Error("OFF: emergency pay-later reached the queue without the cashier");
      // Payment is asked for at the triage desk here (charge point TRIAGE): the call itself is refused until the cashier has the money, and
      // reception's row says the same.
      if (!rel.steps.some(x => x.step === "triage-QUEUE_CALL" && /payment_not_cleared/.test(x.detail ?? "")))
        throw new Error(`OFF: the triage call was not refused for payment (stage "${stage}", release: ${rel.blockedReason})`);
      if (stage !== t.chips[2]) throw new Error(`OFF: triage holds the patient for payment, but reception shows "${stage}"`);
    }
  } finally { const w = await h.restore(); if (w) console.log(w); }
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
  // Two both-ways settings that each need fresh identified arrivals: run once per language, at desktop width.
  if (vp === "desktop") {
    for (const v of ["RECEPTION", "TRIAGE"]) await step(page, lang, screen, "setting-charge-point-both-ways-" + v.toLowerCase(), () => chargePoint(page, lang, vp, v));
    for (const v of [true, false]) await step(page, lang, screen, "setting-emergency-pay-later-both-ways-" + (v ? "on" : "off"), () => emergencyPayLater(page, lang, vp, v));
  }
  await step(page, lang, screen, "offline-connection-chip", () => offlineChip(page, lang));
  await step(page, lang, screen, "no-horizontal-overflow", () => noOverflow(page));
  await step(page, lang, screen, "wrong-role-refused", () => wrongRole(page, lang, s));
}

drawnNav.run({
  module: "RECEPTION", out: "e2e-reception-arrivals-results", failOnBlocked: true,
  api: "/api/clinical/triage/arrivals", deniedPersona: "labtech",
  // The arrivals BFF answers a session without facility:view as 404 not_found (lib/clinical-cell.mjs admission), never 403.
  deniedStatuses: [401, 403, 404],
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
