#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY navigation evidence for M02 (worker w2). Since 13 Dec 2026 staff see the drawn job menus (role-nav.json drawn.<role>;
// no breadcrumbs, undrawn pages hidden): navigation is walked on the drawn items that hold M02 pages (scheduler R09: "Doctor and room
// availability", "Waiting list and moves"; reception R08: "Appointments", which replaces the old M02 pages; doctor R01: "Appointments",
// "Follow-ups") through tests/helpers/drawn-module-nav.cjs. The record journeys below still run on the M02 pages by address. Drives system Chrome through deploy/synthetic (compose.yaml + compose.e2e.yaml).
// Every case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED. Nothing here is a clinical, security or production acceptance.
// Usage: node tests/e2e_nav_m02_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const {revealAccount} = require("../deploy/synthetic/e2e/reveal-account.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const shellControls = require("./helpers/shell-controls.cjs");
const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-nav-m02-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const SCREENS = ["M02-S01", "M02-S02", "M02-S03", "M02-S04", "M02-S05"];
// The plain address of each screen (coded /workforce/clinical/M02-Sxx paths are redirected there by apps/web/proxy.ts).
const ROUTE = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/catalog.json"), "utf8")).groups
  .flatMap(g => g.modules).flatMap(m => m.screens).filter(s => SCREENS.includes(s.id)).map(s => [s.id, s.route.split("#")[0]]));

function sql(db, query) {
  // Evidence reads (and the one synthetic proof seed) through the stack's own postgres container as admin; the app itself uses restricted roles.
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${query}"`],
  { encoding: "utf8" }).trim();
}
const newUuid = () => execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "cat", "/proc/sys/kernel/random/uuid"], { encoding: "utf8" }).trim();

const T = {
  en: { group: "Patient access", module: "Appointments and scheduling",
    titles: { "M02-S01": "Appointment calendar", "M02-S02": "Appointment booking", "M02-S03": "Appointment detail", "M02-S04": "Waitlist and rescheduling", "M02-S05": "Resource availability" },
    h1: { "M02-S01": "Appointment calendar", "M02-S02": "Appointment booking", "M02-S03": "Appointment details", "M02-S04": "Waitlist and rescheduling", "M02-S05": "Resource availability" },
    register: "Register provisional patient", registered: "Registered",
    addResource: "Register resource", resourceCode: "Resource code", resource: "Resource ID", publish: "Publish availability", showOpen: "Show open slots", bookSlot: "Use this slot for booking",
    book: "Book appointment", subject: "Verified patient", proof: "Independent patient proof ID", slot: "Available slot ID", carried: "Carried over from the previous screen",
    openDetail: "Open appointment detail", confirm: "Confirm", back: "Back to appointment calendar", offline: "Offline: commands unavailable.", refresh: "Refresh",
    role: "Your role does not have access", signin: "Sign-in required", findSlots: "Find open slots for this resource", createWait: "Add to waitlist" },
  fr: { group: "Accueil des patients", module: "Rendez-vous et planification",
    titles: null, h1: { "M02-S01": "Calendrier des rendez-vous", "M02-S02": "Réservation d'un rendez-vous", "M02-S03": "Détails du rendez-vous", "M02-S04": "Liste d'attente et reprogrammation", "M02-S05": "Disponibilité des ressources" },
    register: "Enregistrer un patient provisoire", registered: "Enregistré",
    addResource: "Ajouter une ressource", resourceCode: "Code de ressource", resource: "Identifiant de la ressource", publish: "Publier la disponibilité", showOpen: "Afficher les créneaux ouverts", bookSlot: "Utiliser ce créneau pour la réservation",
    book: "Réserver le rendez-vous", subject: "Patient vérifié", proof: "Identifiant de preuve d'identité indépendante", slot: "Identifiant du créneau disponible", carried: "Repris de l'écran précédent",
    openDetail: "Ouvrir le détail du rendez-vous", confirm: "Confirmer", back: "Retour au calendrier des rendez-vous", offline: "Hors connexion : modifications indisponibles.", refresh: "Actualiser",
    role: "Votre rôle", signin: "Connexion", findSlots: "Chercher les créneaux ouverts de cette ressource", createWait: "Ajouter à la liste d'attente" },
};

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

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await revealAccount(page, button);
  await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname.startsWith("/workforce"), {timeout:30000}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function setLang(page, lang) {
  // The language switch lives in the top bar's language menu or the account menu (tests/helpers/shell-lang.cjs).
  await setShellLanguage(page, lang);
  await page.waitForFunction(l => document.querySelector("main")?.lang === l, lang, { timeout: 10000 });
}
async function open(page, screen, lang) {
  await page.goto(WEB + ROUTE[screen], { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
}
async function expectH1(page, lang, screen) {
  await page.locator("main h1", { hasText: T[lang].h1[screen] }).first().waitFor({ timeout: 15000 });
}
async function liveRecords(page) {
  // The real task: a hospital-scoped list or an honest empty state from the service, never a refusal or service-unavailable placeholder.
  await page.locator("main table, main [role=status]").first().waitFor({ timeout: 15000 });
  if (await page.locator("main [role=alert]").count()) throw new Error("screen shows an alert instead of the task: " + (await page.locator("main [role=alert]").first().innerText()).slice(0, 120));
}

const uniq = Date.now().toString(36);
const ctxState = {};

// A coded bookmark of a scheduling screen (/workforce/scheduling/M02-Sxx) leads to the screen's plain address (workforce-routes.mjs screenPath).
async function legacyAddress(page, screen) {
  const { screenPath } = await import("../apps/web/lib/app-shell/workforce-routes.mjs");
  const target = screenPath(screen).split("#")[0];
  const legacy = await page.goto(WEB + `/workforce/scheduling/${screen}`, { waitUntil: "domcontentloaded" });
  await page.waitForURL(u => u.pathname === target, { timeout: 15000 })
    .catch(() => { throw new Error("legacy URL did not lead to the screen's address, status " + legacy?.status()); });
}
async function mobile(page, lang, screen) {
  await page.setViewportSize({ width: 375, height: 812 });
  try {
    await open(page, screen, lang); await expectH1(page, lang, screen);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) throw new Error(`horizontal page overflow ${over}px at 375px`);
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => document.activeElement && document.activeElement !== document.body);
    if (!focused) throw new Error("keyboard focus did not land on an element");
  } finally { await page.setViewportSize({ width: 1280, height: 900 }); }
}

async function registerPatient(page, lang) {
  await signIn(page, "registrar");
  // Reception registers through its drawn desk (R08 replaces the old registration page; M01 lanes drive that page), so this M02 journey
  // registers its synthetic patient through the same registry BFF the desk calls, as the signed-in receptionist.
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  const resp = await page.evaluate(async body => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const r = await fetch("/api/registry/proxy/register", { method: "POST", cache: "no-store", body: JSON.stringify(body),
      headers: { accept: "application/json", "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": body.commandId } });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, patientId: json?.patientId ?? null };
  }, { commandId: newUuid(), legalName: `SYNTHETIC-E2E nav ${lang} ${uniq}`, dateOfBirth: "1980-01-01", estimatedAgeYears: null, birthInformation: "KNOWN",
    language: lang, administrativeSex: "female", duplicateReviewCleared: true });
  if (resp.status !== 201 || !resp.patientId) throw new Blocked(`M01 registration unavailable (${resp.status})`);
  return resp.patientId;
}

// S05 -> S02 -> S03 -> S01: resource, slot, open-slot hand-off, booking, detail with context carried, confirm, return.
async function verifyProof(page,lang,purpose,proof,patient){
  await page.locator("summary",{hasText:lang==="fr"?"J'ai déjà une preuve":"I already have a proof"}).first().click();
  await page.getByLabel(T[lang].proof).fill(proof);
  const selected=awaitResponse(page,r=>new URL(r.url()).pathname==="/api/scheduling/proxy/patient-selection"&&r.request().method()==="POST");
  await page.getByRole("button",{name:lang==="fr"?"Vérifier le patient":"Verify patient",exact:true}).click();
  const response=await selected;
  if(response?.status()!==200||(await response.json()).patientRef!==patient)throw new Error("independent proof did not verify the expected patient");
  await page.waitForFunction(([selector,id])=>document.querySelector(selector)?.textContent.includes(id),[purpose==="BOOK"?"#bk-patient":"#wl-patient",patient]);
}
async function journey(page, lang) {
  const t = T[lang], code = `SYN_NAV_${lang}_${uniq}`.toUpperCase();
  const patient = await registerPatient(page, lang);
  await signIn(page, "scheduler");
  await open(page, "M02-S05", lang);
  await page.getByLabel(t.resourceCode).fill(code);
  const made = awaitResponse(page, r => /\/api\/scheduling\/proxy\/resources$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.addResource }).click();
  const res = await made; if (![200, 201].includes(res?.status())) throw new Error(`resource create ${res?.status()}`);
  const resourceId = (await res.json()).id;
  await page.getByLabel(t.resource).first().fill(resourceId);
  const start = new Date(Date.now() + 3 * 3600e3), end = new Date(start.getTime() + 1800e3);
  const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.locator('input[type="datetime-local"]').nth(0).fill(local(start));
  await page.locator('input[type="datetime-local"]').nth(1).fill(local(end));
  const pub = awaitResponse(page, r => /proxy\/slots$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.publish }).click();
  const pr = await pub; if (![200, 201].includes(pr?.status())) throw new Error(`slot publish ${pr?.status()}`);
  const slotId = (await pr.json()).id;
  if (sql("scheduling_synthetic_test", `SELECT status FROM medicuria_schedule.slots WHERE id='${slotId}'`) !== "OPEN") throw new Error("published slot not OPEN in database");
  await page.getByLabel(t.resource).last().fill(resourceId);
  await page.getByRole("button", { name: t.showOpen }).click();
  await Promise.all([page.waitForURL(u => u.pathname === ROUTE["M02-S02"], { timeout: 15000 }),
    page.getByRole("link", { name: new RegExp(t.bookSlot + " " + slotId.slice(0, 8)) }).click()]);
  await setLang(page, lang);
  if ((await page.getByLabel(t.slot).first().inputValue()) !== slotId) throw new Error("slot context was not carried from M02-S05 to M02-S02");
  if (page.url().includes(slotId)) throw new Error("record identifier leaked into the URL");
  const proof = newUuid();
  sql("scheduling_synthetic_test", `INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) SELECT '${proof}',cell_id,facility_id,'${patient}','SYNTHETIC-E2E',gen_random_uuid(),now()-interval '1 minute',now()+interval '1 hour' FROM medicuria_schedule.resources WHERE id='${resourceId}'`);
  await verifyProof(page,lang,"BOOK",proof,patient);
  const booked = awaitResponse(page, r => /proxy\/appointments$/.test(new URL(r.url()).pathname) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.book }).click();
  const br = await booked; if (![200, 201].includes(br?.status())) throw new Error(`booking ${br?.status()}`);
  const appointmentId = (await br.json()).id;
  if (sql("scheduling_synthetic_test", `SELECT count(*) FROM medicuria_schedule.appointments WHERE id='${appointmentId}' AND patient_ref='${patient}'`) !== "1") throw new Error("booked appointment not read back from database");
  await Promise.all([page.waitForURL(u => u.pathname === ROUTE["M02-S03"], { timeout: 15000 }),
    page.getByRole("link", { name: new RegExp(t.openDetail) }).click()]);
  await setLang(page, lang);
  await page.locator(`main button[aria-pressed="true"]`, { hasText: appointmentId.slice(0, 8) }).waitFor({ timeout: 15000 });
  const conf = awaitResponse(page, r => new URL(r.url()).pathname.endsWith(`/appointments/${appointmentId}/confirm`) && r.request().method() === "POST");
  await page.getByRole("button", { name: t.confirm, exact: true }).click();
  const cr = await conf; if (![200, 201].includes(cr?.status())) throw new Error(`confirm ${cr?.status()}`);
  const status = sql("scheduling_synthetic_test", `SELECT status FROM medicuria_schedule.appointments WHERE id='${appointmentId}'`);
  if (status !== "CONFIRMED") throw new Error(`appointment status read back ${status}`);
  await Promise.all([page.waitForURL(u => u.pathname === ROUTE["M02-S01"], { timeout: 15000 }), page.getByRole("link", { name: t.back }).click()]);
  ctxState[lang] = { resourceId, slotId, appointmentId, proof, patient };
}
async function waitlistContext(page, lang) {
  const t = T[lang];
  if (!ctxState[lang]) throw new Blocked("journey did not produce a resource in this run");
  await signIn(page, "scheduler");
  await open(page, "M02-S04", lang);
  await liveRecords(page);
  const {resourceId,proof,patient}=ctxState[lang];
  await verifyProof(page,lang,"WAITLIST",proof,patient);
  await page.getByLabel(t.resource).first().fill(resourceId);
  const saved=awaitResponse(page,r=>new URL(r.url()).pathname==="/api/scheduling/proxy/waitlist"&&r.request().method()==="POST");
  await page.getByRole("button",{name:t.createWait,exact:true}).click();
  const response=await saved;
  if(response?.status()!==201)throw new Error("waitlist save was not confirmed: "+response?.status());
  const {id}=await response.json();
  if(sql("scheduling_synthetic_test", "SELECT count(*) FROM medicuria_schedule.waitlist WHERE id='"+id+"' AND resource_id='"+resourceId+"' AND patient_ref='"+patient+"' AND status='WAITING'")!=="1")
    throw new Error("waitlist entry was not read back in the scheduling database");
}
async function denied(page, lang, screen) {
  await signIn(page, "dietitian");
  await open(page, screen, lang);
  // Refused in the screen (an alert) or sent away from it by the other role's drawn menu; either way no appointment rows.
  await Promise.race([page.locator("main [role=alert]").first().waitFor({ timeout: 15000 }),
    page.waitForURL(u => !u.pathname.startsWith("/workforce/appointments/"), { timeout: 15000 })]).catch(() => {});
  if (await page.locator("main table").count()) throw new Error("records rendered for a persona without m02 permissions");
  const net = await page.evaluate(async () => (await fetch("/api/scheduling/proxy/appointments/page?limit=1", { cache: "no-store" })).status);
  if (![401, 403].includes(net)) throw new Error(`BFF answered ${net} to a persona without m02 permissions`);
}
async function expired(page, lang, screen) {
  await signIn(page, "scheduler");
  await open(page, screen, lang); await liveRecords(page);
  await page.context().clearCookies();
  // The screen's own Refresh shows a sign-in link when it is still drawn; otherwise a reload must sign the visitor out.
  const refresh = page.locator("main").getByRole("button", { name: T[lang].refresh });
  if (await refresh.count()) {
    await refresh.first().click();
    await page.locator("main [role=alert] a[href='/login']").waitFor({ timeout: 15000 });
  } else {
    await page.reload({ waitUntil: "domcontentloaded" });
    await shellControls.waitSignedOut(page, 10000);
  }
  const net = await page.evaluate(async () => (await fetch("/api/scheduling/proxy/appointments/page?limit=1", { cache: "no-store" })).status);
  if (net !== 401) throw new Error(`BFF answered ${net} after the session cookie was cleared`);
}
async function offlineDirty(page, lang) {
  const t = T[lang];
  await signIn(page, "scheduler");
  await open(page, "M02-S02", lang); await liveRecords(page);
  if (!(await page.getByLabel(t.proof).first().isVisible().catch(() => false)))
    await page.locator("summary", { hasText: lang === "fr" ? "J'ai déjà une preuve" : "I already have a proof" }).first().click();
  await page.getByLabel(t.proof).first().fill(newUuid());
  let asked = false;
  page.once("dialog", d => { asked = true; void d.dismiss(); });
  await page.locator('main nav a[href="/workforce/appointments/appointment-calendar"]').click();
  await page.waitForTimeout(800);
  if (!asked || new URL(page.url()).pathname !== ROUTE["M02-S02"]) throw new Error("leaving with unsaved entries did not ask or did not stay");
  await page.context().setOffline(true);
  try {
    await page.getByText(t.offline).first().waitFor({ timeout: 10000 });
    if (!(await page.getByRole("button", { name: t.book }).isDisabled())) throw new Error("booking stays enabled while offline");
  } finally { await page.context().setOffline(false); }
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
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
      let signed = true;
      try { await signIn(page, "scheduler"); } catch (e) { signed = false; for (const s of SCREENS) record(lang, s, "all", "BLOCKED", e.message); }
      if (signed) {
        for (const s of SCREENS) {
          await step(page, lang, s, "legacy-coded-address", () => legacyAddress(page, s));
          await step(page, lang, s, "mobile-keyboard", () => mobile(page, lang, s));
        }
        await step(page, lang, "M02-S05>S02>S03>S01", "journey-save-readback", () => journey(page, lang));
        await step(page, lang, "M02-S04", "waitlist-write", () => waitlistContext(page, lang));
        await step(page, lang, "M02-S02", "unsaved-and-offline", () => offlineDirty(page, lang));
        for (const s of SCREENS) {
          await step(page, lang, s, "denied", () => denied(page, lang, s));
          await step(page, lang, s, "session-expired", () => expired(page, lang, s));
        }
      }
      await ctx.close();
    }
  },
}).catch(e => { console.error(e); process.exit(2); });
