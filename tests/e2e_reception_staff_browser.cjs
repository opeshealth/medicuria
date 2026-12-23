#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
const { waitUntil } = require("./helpers/wait-until.cjs");
// SYNTHETIC-DATA ONLY browser evidence for the drawn Reception staff pages (ReceptionPages.tsx, ReceptionStock.tsx; docs/drawings/4-reception.INTEGRATION.md):
// Messages, My workday, Tasks (+ consents to collect), Handover, Incidents, Team & roster, Reports, Help, Stock requests, lock screen, EN/FR switch, My profile.
// Signed-in persona "registrar" (R08) against the real BFF, services and PostgreSQL of deploy/synthetic (compose.yaml + compose.e2e.yaml).
// Each case reports exactly one of PASS, NOT_VERIFIED, BROKEN or BLOCKED, with a screenshot. EN and FR, desktop 1280x800 and phone 375x812.
// A missing selector is NOT_VERIFIED ("missing selector: ...") so the gap list is visible in the report. Nothing here is a clinical, security or production acceptance.
// Usage: node tests/e2e_reception_staff_browser.cjs [--lang en|fr|both]
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), E2E_OUT, E2E_ADMIN_PERSONA (reception settings changer, default "identityadmin":
//      patient:identity-settings, secrets.sh:535), E2E_STORES_PERSONA (pick + issue, m22:reserve/m22:issue, default "storekeeper"),
//      E2E_STORES_APPROVER_PERSONA (m22:approve, default "storessupervisor"), E2E_NURSE_PERSONA (nursing_handover:submit, default "nurseplanner"),
//      E2E_COMPOSER_PERSONA (m37:create, default "notificationcomposer"), E2E_HR_PERSONA (m24:roster_manage, default "hrofficer").
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const drawnNav = require("./helpers/drawn-module-nav.cjs");
const shellControls = require("./helpers/shell-controls.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const e2eEnv = require("./helpers/e2e-env.cjs");
const WEB = e2eEnv.WEB_ORIGIN; // E2E_WEB_ORIGIN, default the CI host
let OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-reception-staff-results");
const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : fallback; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const VIEWPORTS = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
const PERSONA = "registrar", STORES = process.env.E2E_STORES_PERSONA || "storekeeper";
const STORES_APPROVER = process.env.E2E_STORES_APPROVER_PERSONA || "storessupervisor";
const settingsKit = require("./helpers/reception-settings.cjs");
const fx = require("./helpers/reception-staff-fixtures.cjs");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const DENIED = "dietitian";
const uniq = Date.now().toString(36);

function sql(db, query) {
  // Evidence reads (and the stock issue fixture fallback) through the stack's own postgres container as admin; the app uses restricted roles.
  return e2eEnv.sql(db, query); // E2E_PG_EXEC: CI compose postgres by default, "demo" for the Patroni leader
}
const CLIN = "clinical_synthetic_test", OPS = "operations_synthetic_test", PRIV = "privacy_synthetic_test";
const count = (db, q) => Number(sql(db, q) || "0");
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/'/g, "''").replace(/"/g, '\\"');

// Visible words (ReceptionPages.tsx P.en / P.fr). Only words the steps match on are pinned; everything else is reached by data-* selectors.
const T = {
  en: { newMessage: "New message", send: "Send", sent: "Sent", read: "Read", unread: "Unread", reply: "Reply", haveRead: "I have read it",
    toRead: "To read", open: "Open", msgSent: "Saved", incSent: "Saved", noteWritten: "Note", privacy: "Privacy" },
  fr: { newMessage: "Nouveau message", send: "Envoyer", sent: "Envoyé", read: "Lu", unread: "Non lu", reply: "Répondre", haveRead: "Je l’ai lu",
    toRead: "À lire", open: "Ouvrir", msgSent: "Enregistré", incSent: "Enregistré", noteWritten: "Note", privacy: "confidentialité" },
};

const { Blocked, NotVerified } = drawnNav;
let report = () => {};
const record = (lang, screen, id, status, detail) => report(screen, lang, id, status, detail);
async function step(page, lang, screen, id, fn) {
  try { await fn(); record(lang, screen, id, "PASS", ""); }
  catch (e) {
    const status = e instanceof Blocked ? "BLOCKED" : e instanceof NotVerified ? "NOT_VERIFIED" : "BROKEN";
    record(lang, screen, id, status, String(e.message).slice(0, 300));
  }
  await page.screenshot({ path: path.join(OUT, screenEvidenceName(`${lang}-${screen}-${id}.png`).replace(/[^A-Za-z0-9._-]/g, "_")), fullPage: true }).catch(() => {});
}
// A selector the drawn page should have; absent means the gap is reported, not hidden.
async function need(locator, what, timeout = 10000) {
  try { await locator.first().waitFor({ state: "visible", timeout }); return locator.first(); }
  catch { throw new NotVerified(`missing selector: ${what}`); }
}
// The data-* hook named in the selector-gap list when the page has it; otherwise the current fallback (role, text, icon or position).
const hook = (scope, sel, fallback) => scope.locator(sel).or(fallback);
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };
const isPost = (r, re) => r.request().method() === "POST" && re.test(new URL(r.url()).pathname);

async function signIn(page, persona) {
  // Persona button, or login_hint when compose.staff-signin.yaml sends /authorize to the staff ID form (screen lock needs that overlay).
  await personaSignIn(page, WEB, persona, Blocked);
}
async function setLang(page, lang) {
  await setShellLanguage(page, lang);
  await waitUntil(page, l => document.querySelector("main")?.lang === l, lang, 10000);
}
async function openDesk(page, lang, desk, extra = "") {
  await page.goto(`${WEB}/workforce?desk=${desk}${extra}`, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await page.locator("main h1:visible, main h2:visible").first().waitFor({ timeout: 15000 });
}
// One BFF call from the signed-in page with the session CSRF header and an Idempotency-Key, as the desk's own client sends.
async function bff(page, method, url, body, key) {
  return page.evaluate(async ([m, u, b, k]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=").slice(1).join("=");
    const headers = { accept: "application/json", "x-synq-ops-csrf": csrf };
    if (b !== null) headers["Content-Type"] = "application/json";
    if (k) headers["Idempotency-Key"] = k;
    const r = await fetch(u, { method: m, cache: "no-store", headers, body: b === null ? undefined : JSON.stringify(b) });
    let json = null; try { json = await r.json(); } catch { json = null; }
    return { status: r.status, json };
  }, [method, url, body ?? null, key || null]);
}
const uuid = () => require("node:crypto").randomUUID();
async function noOverflow(page) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (o > 1) throw new Error(`horizontal overflow ${o}px`);
}

/* ---------------- Messages ---------------- */
async function messages(page, lang, s) {
  const t = T[lang];
  await openDesk(page, lang, "messages");
  await (await need(hook(page, "[data-reception-message-new]", page.getByRole("button", { name: t.newMessage })), "[data-reception-message-new]")).click();
  const form = await need(page.locator("[data-reception-form], form, [role=group]").filter({ has: page.locator("[data-reception-send-message]") }), "message compose form");
  const to = hook(form, "[data-reception-message-to]", form.locator("select, input[list], input[type=search]")).first();
  if (!(await to.count())) throw new NotVerified("missing selector: recipient field in compose");
  if ((await to.evaluate(e => e.tagName)) === "SELECT") {
    const v = await to.evaluate(e => [...e.options].map(o => o.value).find(x => x)); if (!v) {
      const dir = await page.evaluate(() => fetch("/api/hr/proxy/staff-directory", { credentials: "same-origin" }).then(r => r.status + " " + (r.ok ? "items" : "refused")).catch(() => "unreachable"));
      throw new Blocked(`no recipient offered: the staff directory read answered ${dir} (an empty list means no staff row carries a user account in the synthetic HR seed)`);
    }
    await to.selectOption(v);
  } else await to.fill("SYNTHETIC");
  s.subject = `SYNTHETIC-E2E msg ${lang} ${s.vp} ${uniq}`;
  const texts = form.locator("input[type=text], input:not([type])");
  await texts.last().fill(s.subject).catch(() => {});
  await form.locator("textarea").first().fill("SYNTHETIC-E2E message body for the reception staff journey.");
  const resp = awaitResponse(page, r => isPost(r, /connectors\/M37\/compose$/));
  await form.locator("[data-reception-send-message]").click();
  const r = await resp; if (![200, 201, 202].includes(r?.status())) throw new Error(`compose ${r?.status()}`);
  await page.getByText(t.msgSent).first().waitFor({ timeout: 10000 });
  // Sent chip: lists own sent rows only, each marked Sent.
  const chip = await need(hook(page, '[data-reception-chip="sent"]', page.getByRole("button", { name: t.sent, exact: true }).or(page.getByRole("radio", { name: t.sent }))), '[data-reception-chip="sent"]');
  await chip.click();
  await page.getByText(s.subject).first().waitFor({ timeout: 15000 }).catch(() => { throw new Error("own sent message not under the Sent chip"); });
  const sent = await page.evaluate(() => fetch("/api/operations/proxy/connectors/M37/sent?limit=25", { cache: "no-store" }).then(r => r.json()).catch(() => null));
  const items = Array.isArray(sent) ? sent : sent?.items || [];
  if (items.some(m => m.sender_ref && s.me && m.sender_ref !== s.me)) throw new Error("Sent lists a message this user did not send");
  // Reload persistence.
  await page.reload({ waitUntil: "domcontentloaded" });
  await chip.click().catch(() => {});
  await page.getByText(s.subject).first().waitFor({ timeout: 15000 });
}
async function messagesInboxRead(page, lang) {
  const t = T[lang];
  await openDesk(page, lang, "messages");
  const chip = hook(page, '[data-reception-chip="unread"]', page.getByRole("button", { name: t.unread, exact: true }).or(page.getByRole("radio", { name: t.unread })));
  if (await chip.count()) await chip.first().click();
  const row = page.locator("table.list-rows tbody tr").filter({ hasText: t.unread });
  if (!(await row.count())) throw new NotVerified("no unread inbox message for this persona (seed a message to registrar to prove open marks read)");
  const before = await page.locator("table.list-rows tbody tr").filter({ hasText: t.unread }).count();
  await row.first().getByRole("button", { name: t.open }).click();
  await page.waitForTimeout(1500);
  const reply = page.getByRole("button", { name: t.reply }).first();
  if (await reply.isEnabled().catch(() => false)) {
    await reply.click();
    await need(page.locator("[data-reception-send-message]"), "reply compose send");
    await page.locator("textarea").last().fill("SYNTHETIC-E2E reply.");
    const resp = awaitResponse(page, r => isPost(r, /connectors\/M37\/compose$/));
    await page.locator("[data-reception-send-message]").last().click();
    const r = await resp; if (![200, 201, 202].includes(r?.status())) throw new Error(`reply ${r?.status()}`);
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  const after = await page.locator("table.list-rows tbody tr").filter({ hasText: t.unread }).count();
  if (after >= before) throw new Error(`opening did not mark read (unread ${before} -> ${after})`);
}

/* ---------------- My workday ---------------- */
async function workday(page, lang) {
  await openDesk(page, lang, "workday");
  const resp = await page.evaluate(() => fetch("/api/hr/proxy/me/workday?date=" + new Date().toISOString().slice(0, 10), { cache: "no-store" }).then(r => r.status));
  if (resp >= 500) throw new Error(`workday read ${resp}`);
  await need(page.locator("main [data-reception-card], main table.list-rows, main h2"), "workday card");
  // The day plan (m01.reception.dayPlan): Mark done is kept for this person and this hospital day, once.
  const url = "/api/registry/proxy/reception-day-plan", plan = await bff(page, "GET", url);
  if (plan.status !== 200) throw new Error(`day plan ${plan.status}`);
  const next = plan.json.steps.find(x => !x.doneAt);
  if (next) {
    const button = await need(page.locator(`[data-reception-mark-done="${next.time}"]`), `[data-reception-mark-done="${next.time}"]`);
    const w = awaitResponse(page, x => isPost(x, /reception-day-plan$/)); await button.click();
    const x = await w; if (x?.status() !== 200) throw new Error(`mark done ${x?.status()}`);
    await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
    await need(page.locator("main table.list-rows"), "day plan list");
    if (await page.locator(`[data-reception-mark-done="${next.time}"]`).count()) throw new Error("the step is still to do after a reload");
    const again = uuid(), r = await bff(page, "POST", url, { commandId: again, stepTime: next.time }, again);
    if (r.status !== 200 || r.json?.replay !== true) throw new Error(`a second Mark done must be a replay: ${r.status} ${JSON.stringify(r.json)}`);
  }
  if (await page.locator("[data-reception-gate-scan]").count()) throw new Error("the gate scan shows although m01.reception.workdayGateScan is OFF by default");
  await noOverflow(page);
}

/* ---------------- Tasks ---------------- */
async function tasks(page, lang, s) {
  await openDesk(page, lang, "tasks");
  const add = await need(hook(page, "[data-reception-task-add]", page.locator("main button[aria-expanded]")), "[data-reception-task-add]");
  await add.click();
  const submit = await need(page.locator("[data-reception-add-task-submit]"), "add task submit [data-reception-add-task-submit]");
  const form = page.locator("[data-reception-form]").filter({ has: submit }).first();
  const scope = (await form.count()) ? form : page.locator("main");
  // The list of kinds is read after the form opens: until then it is a disabled select, and it becomes a sentence when the hospital has none.
  await scope.locator("[data-reception-task-kind][disabled]").waitFor({ state: "detached", timeout: 15000 });
  for (const sel of await scope.locator("select").all()) {
    const v = await sel.evaluate(e => [...e.options].map(o => o.value).find(x => x)); if (v) await sel.selectOption(v);
  }
  s.task = `SYNTHETIC-E2E task ${lang} ${s.vp} ${uniq}`;
  const txt = hook(scope, "[data-reception-task-what]", scope.locator("textarea, input[type=text], input:not([type])"));
  if (await txt.count()) await txt.first().fill(s.task);
  if (!(await scope.locator("[data-reception-task-kind]").count())) {
    const why = await scope.locator("[role=status]").allInnerTexts().catch(() => []);
    throw new Blocked(`no active task kind (nursing task policy) offered to reception: ${why.join(" | ").slice(0, 160) || "none"}`);
  }
  const before = count(CLIN, "SELECT count(*) FROM nursing_task_events WHERE event_type='CREATED'");
  const resp = awaitResponse(page, r => isPost(r, /\/tasks$|\/wards\/[^/]+\/tasks$/));
  await submit.click();
  const r = await resp;
  if (r && r.status() === 403) throw new Blocked("ward task refused for reception by the nursing policy (setting)");
  if (![200, 201].includes(r?.status())) throw new Error(`add task ${r?.status()}`);
  const after = count(CLIN, "SELECT count(*) FROM nursing_task_events WHERE event_type='CREATED'");
  if (after !== before + 1) throw new Error(`nursing_task_events CREATED ${before} -> ${after}`);
  // Retry of the same intent (replayed request with the same Idempotency-Key) makes no duplicate.
  const req = r.request(); const key = req.headers()["idempotency-key"];
  if (key) {
    await bff(page, "POST", new URL(req.url()).pathname, JSON.parse(req.postData() || "{}"), key);
    const again = count(CLIN, "SELECT count(*) FROM nursing_task_events WHERE event_type='CREATED'");
    if (again !== after) throw new Error(`retry made a duplicate task event (${after} -> ${again})`);
  }
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  // Doing / Done / Reopen with reason.
  for (const cmd of ["accept", "perform"]) {
    const b = page.locator(`[data-reception-task-cmd="${cmd}"]`).first();
    if (await b.count()) { const w = awaitResponse(page, x => isPost(x, /\/tasks\/[^/]+\/[a-z-]+$/)); await b.click(); const x = await w; if (x && x.status() >= 400) throw new Error(`task ${cmd} ${x.status()}`); }
  }
  const cmds = await page.locator("[data-reception-task-cmd]").evaluateAll(es => es.map(e => e.getAttribute("data-reception-task-cmd")));
  const reopen = page.locator("[data-reception-task-reopen]").first();
  if (!(await reopen.count())) throw new NotVerified(`missing selector: [data-reception-task-reopen] (commands seen: ${cmds.join(",") || "none"})`);
  await reopen.click();
  const why = page.locator("main input[type=text], main textarea").last();
  await why.fill("SYNTHETIC-E2E reopen reason");
  const w = awaitResponse(page, x => isPost(x, /\/tasks\/[^/]+\/reopen$/));
  await page.locator('[data-reception-task-cmd="reopen"]').first().click();
  const x = await w; if (![200, 201].includes(x?.status())) throw new Error(`reopen ${x?.status()}`);
  const events = sql(CLIN, "SELECT string_agg(DISTINCT event_type, ',') FROM nursing_task_events WHERE occurred_at > now() - interval '10 minutes'");
  if (!/PERFORMED|VERIFIED/.test(events)) throw new Error(`no Done event recorded (recent: ${events})`);
}
async function consentFollowups(page, lang) {
  await openDesk(page, lang, "tasks", "&view=consents");
  await need(page.locator('[data-reception-card="consent-followups"], [data-reception-list="consent-followups"]'), "consent-followups card");
  const close = page.locator("[data-reception-close-followup]");
  if (!(await close.count())) throw new NotVerified("no open consent follow-up (register a patient with consent 'Not possible now' to prove close)");
  const before = count(PRIV, "SELECT count(*) FROM medicuria_privacy.consent_followups WHERE status='OPEN'");
  const row = page.locator("table.list-rows tbody tr").filter({ has: close }).first();
  const f = hook(row, "[data-reception-followup-reason]", row.locator("input, select, textarea")).first();
  await f.evaluate(e => e.tagName).then(async tag => {
    if (tag === "SELECT") { const v = await f.evaluate(e => [...e.options].map(o => o.value).find(x => x)); await f.selectOption(v); }
    else await f.fill("SYNTHETIC-E2E consent collected on paper");
  });
  const w = awaitResponse(page, x => isPost(x, /consent-followups\/[^/]+\/close$/));
  await row.locator("[data-reception-close-followup]").click();
  const x = await w; if (![200, 201].includes(x?.status())) throw new Error(`close follow-up ${x?.status()}`);
  const after = count(PRIV, "SELECT count(*) FROM medicuria_privacy.consent_followups WHERE status='OPEN'");
  if (after !== before - 1) throw new Error(`open follow-ups ${before} -> ${after}`);
}

/* ---------------- Handover ---------------- */
async function handover(page, lang, s) {
  const t = T[lang];
  await openDesk(page, lang, "handover");
  await (await need(page.locator("[data-reception-handover-add]"), "[data-reception-handover-add]")).click();
  s.note = `SYNTHETIC-E2E handover ${lang} ${s.vp} ${uniq}`;
  await page.locator("main textarea").first().fill(s.note);
  const before = count(CLIN, "SELECT count(*) FROM nursing_handover_notes");
  const w = awaitResponse(page, x => isPost(x, /handover-notes$/));
  await page.locator("[data-reception-handover-save]").click();
  const x = await w; if (![200, 201].includes(x?.status())) throw new Error(`handover note ${x?.status()}`);
  const after = count(CLIN, "SELECT count(*) FROM nursing_handover_notes");
  if (after !== before + 1) throw new Error(`nursing_handover_notes ${before} -> ${after}`);
  const req = x.request(), body = JSON.parse(req.postData() || "{}");
  await bff(page, "POST", new URL(req.url()).pathname, body, req.headers()["idempotency-key"]);
  if (count(CLIN, "SELECT count(*) FROM nursing_handover_notes") !== after) throw new Error("retry of the same note made a duplicate");
  const lr = page.waitForResponse(r => r.request().method() === "GET" && /handover-notes\?/.test(r.url()), { timeout: 20000 }).catch(() => null);
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  const listed = await lr;
  if (listed && listed.status() === 403) throw new Blocked("note saved, but GET handover-notes refuses the registrar (403): clinical-core NursingHandoverJdbc.listNotes needs nursing_handover_note:read, the registrar holds the role-scoped nursing_handover_note:reception:read");
  await page.getByText(s.note).first().waitFor({ timeout: 15000 });
  // Acknowledge an open note written by someone else ("I have read it").
  const ack = page.getByRole("button", { name: t.haveRead });
  if (!(await ack.count())) throw new NotVerified("no note 'To read' for reception (a nurse persona must write one to RECEPTION to prove acknowledge)");
  const w2 = awaitResponse(page, y => isPost(y, /handover-notes\/[^/]+\/acknowledge$/));
  await ack.first().click();
  const y = await w2; if (![200, 201].includes(y?.status())) throw new Error(`acknowledge ${y?.status()}`);
  if (!count(CLIN, "SELECT count(*) FROM nursing_handover_notes WHERE status='ACKNOWLEDGED' AND acknowledged_at > now() - interval '5 minutes'")) throw new Error("no ACKNOWLEDGED row");
}
async function printPreview(page, lang, desk, label) {
  await openDesk(page, lang, desk);
  const before = count(OPS, "SELECT count(*) FROM medicuria_operations.m31_print_releases");
  const btn = await need(hook(page, "[data-reception-print]", page.locator("main [data-reception-sheet], main button").filter({ has: page.locator("svg.lucide-printer") })), `${label} [data-reception-print]`);
  // The print button waits for its list; a list that cannot be read keeps it disabled (never a print of an empty sheet).
  await waitUntil(page, b => !b.disabled, await btn.first().elementHandle(), 15000).catch(() => {});
  if (await btn.first().isDisabled()) {
    const why = await page.locator("main [role=alert], main [role=status]").allInnerTexts().catch(() => []);
    throw new Blocked(`${label} print disabled: its list was not read (${why.join(" | ").slice(0, 160) || "no message"})`);
  }
  await btn.click();
  const dlg = await need(hook(page, "[data-print-preview]", page.locator("[role=dialog]")), `${label} [data-print-preview]`);
  const pr = hook(dlg, "[data-print-run]", dlg.locator("button").filter({ has: page.locator("svg.lucide-printer") }));
  if (!(await pr.count())) throw new NotVerified(`missing selector: print button inside ${label} preview`);
  await page.evaluate(() => { window.print = () => {}; });
  await pr.first().click();
  await page.waitForTimeout(2000);
  const after = count(OPS, "SELECT count(*) FROM medicuria_operations.m31_print_releases");
  if (after <= before) throw new Error(`${label}: no document_print_events row (${before} -> ${after})`);
}

/* ---------------- Incidents ---------------- */
async function incidents(page, lang, s) {
  await openDesk(page, lang, "incidents");
  const open = await need(hook(page, "[data-reception-incident-add]", page.locator("main button[aria-expanded]")), "[data-reception-incident-add]");
  await open.click();
  const send = await need(page.locator("[data-reception-incident-send]"), "[data-reception-incident-send]");
  const kindSel = () => hook(page, "[data-reception-incident-kind]", page.locator("main select")).first();
  const kind = kindSel();
  const kinds = await kind.evaluate(e => [...e.options].map(o => o.value).filter(Boolean));
  if (!kinds.length) throw new NotVerified("incident kind list empty");
  const seen = [];
  for (const [i, k] of kinds.entries()) {
    if (i > 0) await open.click().catch(() => {});
    await kindSel().selectOption(k);
    const sev = (await page.locator("[data-reception-incident-severity]").count()) ? page.locator("[data-reception-incident-severity]").first() : page.locator("main select").nth(1);
    await sev.selectOption(await sev.evaluate(e => [...e.options].map(o => o.value).find(x => x)));
    await page.locator("main textarea").first().fill(`SYNTHETIC-E2E incident ${k} ${lang} ${s.vp} ${uniq}`);
    const w = awaitResponse(page, x => isPost(x, /\/api\/incidents\/proxy/));
    await page.locator("[data-reception-incident-send]").click();
    const x = await w; if (![200, 201, 202].includes(x?.status())) throw new Error(`incident ${k}: ${x?.status()}`);
    seen.push(k);
  }
  const cats = sql(CLIN, `SELECT string_agg(DISTINCT category, ',') FROM incident_reports WHERE description LIKE 'SYNTHETIC-E2E incident %${uniq}'`).split(",");
  if (!cats.includes("PRIVACY_BREACH")) throw new Error(`Privacy breach did not store PRIVACY_BREACH (stored: ${cats.join(",")}; offered: ${seen.join(",")})`);
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  await (await need(page.locator("[data-reception-incident-open]"), "[data-reception-incident-open]")).click();
  await need(hook(page, "[data-reception-incident-panel]", page.locator("main [data-reception-card], main [role=region], main aside")), "[data-reception-incident-panel]");
}

/* ---------------- Team & roster ---------------- */
async function team(page, lang) {
  await openDesk(page, lang, "team");
  const date = await need(hook(page, "[data-reception-team-date]", page.locator('main input[type="date"]')), "[data-reception-team-date]");
  // The day after the one on the page: around midnight the hospital and this machine are not on the same day.
  const tomorrow = new Date(Date.parse(await date.inputValue()) + 86400e3).toISOString().slice(0, 10);
  const w = page.waitForResponse(r => r.url().includes("/api/hr/proxy/rosters/shifts?date=" + tomorrow), { timeout: 15000 }).catch(() => null);
  await date.fill(tomorrow);
  const r = await w; if (!r) throw new Error("changing the date did not reload the shifts");
  if (r.status() >= 500) throw new Error(`shifts ${r.status()}`);
  if (r.status() === 403) throw new Blocked("GET /api/hr/proxy/rosters/shifts refused (403): the registrar needs staff:self_profile (own department) or m24:roster_read on the HR audience");
  if (r.status() >= 400) throw new Error(`shifts ${r.status()}`);
  await need(page.locator("main table.list-rows, main [data-list='team'], main [data-reception-list='team']").first(), "team list", 15000);
  const vacant = await page.locator('[data-reception-card="team-vacant"]').count();
  record(lang, "reception-team", "vacant-card-present", vacant ? "PASS" : "NOT_VERIFIED", vacant ? "" : "no vacant shift on the chosen day in synthetic roster");
}

/* ---------------- Reports, Help ---------------- */
async function reports(page, lang) {
  await openDesk(page, lang, "reports");
  const cards = hook(page, "[data-reception-report-link]", page.locator("main a[href*='desk=reports'], main a[href*='report=']"));
  const n = await cards.count();
  if (!n) throw new NotVerified("missing selector: report links on the Reports page");
  const hrefs = await cards.evaluateAll(as => as.map(a => a.getAttribute("href")));
  for (const h of hrefs) {
    await page.goto(WEB + h, { waitUntil: "domcontentloaded" });
    await page.locator("main h1:visible, main h2:visible").first().waitFor({ timeout: 15000 });
    // The figures arrive after the first paint: wait for a number, then judge.
    await waitUntil(page, () => [...document.querySelectorAll("main b")].some(b => /\d/.test(b.textContent || "")), null, 20000).catch(() => {});
    const dash = await page.locator("main b").evaluateAll(bs => bs.filter(b => b.textContent.trim() === "—").length);
    const nums = await page.locator("main b").evaluateAll(bs => bs.filter(b => /\d/.test(b.textContent)).length);
    if (!nums && dash) throw new Error(`report ${h} shows only "—"`);
  }
}
async function help(page, lang) {
  await openDesk(page, lang, "help");
  await need(page.locator("main h1:visible, main h2:visible"), "help heading");
  await noOverflow(page);
}

/* ---------------- Stock requests ---------------- */
const STOCK = "/api/operations/proxy/M22/stores";
// The shared department page (/workforce/stock-requests): the menu opens it, and the old address (?desk=stock) redirects to it.
async function openStock(page, lang) {
  await page.goto(`${WEB}/workforce/stock-requests`, { waitUntil: "domcontentloaded" });
  await setLang(page, lang);
  await page.locator("main h1:visible, main h2:visible").first().waitFor({ timeout: 15000 });
}
async function openStockRequest(page, lang, no) {
  await openStock(page, lang);
  await (await need(page.locator("table.list-rows tbody tr").filter({ hasText: no }).locator("[data-stock-open]"), `[data-stock-open] of ${no}`, 15000)).click();
  await page.waitForURL(u => u.pathname.endsWith("/stock-requests/" + no), { timeout: 15000 });
}
async function stock(page, lang, s) {
  await openStock(page, lang);
  await (await need(page.locator("[data-stock-new]"), "[data-stock-new]")).click();
  await page.waitForURL(u => u.pathname.endsWith("/stock-requests/new"), { timeout: 15000 });
  await need(page.locator("[data-stock-reason]"), "[data-stock-reason]", 15000);
  const unit = page.locator("[data-stock-unit]"); // asked only when this person requests for several units
  if (await unit.count()) await unit.selectOption(await unit.evaluate(e => [...e.options].map(o => o.value).find(x => x)));
  await (await need(page.locator("[data-stock-item]"), "[data-stock-item] (an item of the stores catalogue)", 15000)).click();
  await (await need(page.locator("[data-stock-qty]"), "[data-stock-qty]")).fill("4");
  await page.locator("[data-stock-reason]").fill("SYNTHETIC-E2E reception stock request");
  const w = awaitResponse(page, r => r.request().method() === "POST" && /M22\/stores\/requests(\/[^/]+\/draft)?$/.test(new URL(r.url()).pathname));
  await (await need(page.locator("[data-stock-draft]"), "[data-stock-draft]")).click();
  const r = await w; if (![200, 201].includes(r?.status())) throw new Error(`save draft ${r?.status()}`);
  const j = await r.json().catch(() => ({})); s.req = j.requestNo || j.request?.requestNo;
  if (!s.req) throw new Error("draft answer has no requestNo");
  const n0 = count(OPS, `SELECT count(*) FROM medicuria_operations.stock_requests WHERE request_no='${esc(s.req)}'`);
  if (n0 !== 1) throw new Error(`stock_requests rows for ${s.req}: ${n0}`);
  // Save draft opens the request on its own address; the reload reads it back from the server.
  await page.waitForURL(u => u.pathname.endsWith("/stock-requests/" + s.req), { timeout: 15000 });
  await page.reload({ waitUntil: "domcontentloaded" }); await setLang(page, lang);
  await page.getByText(s.req).first().waitFor({ timeout: 15000 });
  await openStockRequest(page, lang, s.req);
  await (await need(page.locator("[data-stock-edit]"), "[data-stock-edit]")).click();
  await page.waitForURL(u => u.pathname.endsWith("/edit"), { timeout: 15000 });
  await (await need(page.locator("[data-stock-qty]"), "[data-stock-qty]", 15000)).fill("5");
  const w2 = awaitResponse(page, x => isPost(x, /\/submit$|\/requests$/));
  await page.locator("[data-stock-submit]").click();
  const x = await w2; if (![200, 201].includes(x?.status())) throw new Error(`submit ${x?.status()}`);
  const st = sql(OPS, `SELECT status FROM medicuria_operations.stock_requests WHERE request_no='${esc(s.req)}'`);
  if (/DRAFT/.test(st)) throw new Error(`still DRAFT after submit`);
}
async function stockIssueAndReceive(browser, page, lang, s) {
  if (!s.req) throw new NotVerified("no submitted request from the previous step");
  // Office side through its own API (StockRequestApi.java:103-126, StockRequestService.java:323-328): approve needs m22:approve
  // (storessupervisor), pick needs m22:reserve and issue m22:issue (storekeeper). Each step re-reads the request for its version.
  const office = async (persona, fn) => { const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); const sp = await ctx.newPage();
    try { await signIn(sp, persona); return await fn(sp); } finally { await ctx.close(); } };
  const detail = async sp => { const d = await bff(sp, "GET", `${STOCK}/requests/${s.req}`); if (d.status !== 200) throw new Blocked(`stores read ${d.status}`); return d.json; };
  const must = (op, r) => { if (![200, 201].includes(r.status)) throw new Blocked(`stores ${op} ${r.status} ${JSON.stringify(r.json).slice(0, 120)}`); };
  await office(STORES_APPROVER, async sp => {
    const d = await detail(sp);
    const body = { lines: (d.lines || []).map(l => ({ lineNo: l.lineNo, approvedQuantity: l.quantityRequested, note: null })), note: "SYNTHETIC-E2E approve", expectedVersion: d.version, commandId: uuid() };
    must("approve", await bff(sp, "POST", `${STOCK}/requests/${s.req}/approve`, body, body.commandId));
  });
  await office(STORES, async sp => {
    let d = await detail(sp);
    const sug = await bff(sp, "GET", `${STOCK}/requests/${s.req}/pick-suggestion`);
    const picks = (Array.isArray(sug.json) ? sug.json : []).map(p => ({ lineNo: p.lineNo, lot: p.lot, bin: p.bin, quantity: p.quantity }));
    if (!picks.length) throw new Blocked(`no stock to pick for ${s.req} (pick-suggestion ${sug.status})`);
    const pick = { picks, expectedVersion: d.version, commandId: uuid() };
    must("pick", await bff(sp, "POST", `${STOCK}/requests/${s.req}/pick`, pick, pick.commandId));
    d = await detail(sp);
    const issue = { carriedBy: "SYNTHETIC porter", expectedVersion: d.version, commandId: uuid() };
    must("issue", await bff(sp, "POST", `${STOCK}/requests/${s.req}/issue`, issue, issue.commandId));
  });
  await openStockRequest(page, lang, s.req);
  await (await need(page.locator("[data-stock-receipt-open]"), "[data-stock-receipt-open]", 15000)).click();
  await (await need(page.locator("[data-stock-receive-qty]"), "[data-stock-receive-qty]")).fill("3");
  await page.locator("[data-stock-receive-note]").fill("SYNTHETIC-E2E short delivery: 2 missing");
  const w = awaitResponse(page, x => isPost(x, /\/receipt$/));
  await (await need(page.locator("[data-stock-receive]"), "[data-stock-receive]")).click();
  const x = await w; if (![200, 201].includes(x?.status())) throw new Error(`receipt ${x?.status()}`);
  const ev = count(OPS, `SELECT count(*) FROM medicuria_operations.stock_request_events e JOIN medicuria_operations.stock_requests r USING (request_id) WHERE r.request_no='${esc(s.req)}' AND e.action='RECEIVED'`);
  if (ev !== 1) throw new Error(`receipt events ${ev}`);
  const req = x.request();
  await bff(page, "POST", new URL(req.url()).pathname, JSON.parse(req.postData() || "{}"), req.headers()["idempotency-key"]);
  if (count(OPS, `SELECT count(*) FROM medicuria_operations.stock_request_events e JOIN medicuria_operations.stock_requests r USING (request_id) WHERE r.request_no='${esc(s.req)}' AND e.action='RECEIVED'`) !== 1) throw new Error("retried receipt duplicated");
}
// Nobody confirms receipt of a stock issue they issued themselves (AGENTS.md section 5).
async function stockSelfReceiptRefused(browser) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); const sp = await ctx.newPage();
  try {
    await signIn(sp, STORES);
    const mine = await bff(sp, "GET", `${STOCK}/requests?scope=queue&status=ISSUED&limit=5`);
    const issued = (Array.isArray(mine.json) ? mine.json : mine.json?.items || []).find(i => i.status === "ISSUED" && !i.receivedBy);
    if (!issued) throw new NotVerified("no ISSUED request in the stores queue waiting for receipt");
    const k = uuid(); const r = await bff(sp, "POST", `${STOCK}/requests/${issued.requestNo}/receipt`, { lines: [], shortReason: null, expectedVersion: issued.version, commandId: k }, k);
    if (![403, 409, 422].includes(r.status)) throw new Error(`issuer confirming own issue got ${r.status}`);
  } finally { await ctx.close(); }
}
async function stockEarlier(page, lang) {
  await openStock(page, lang);
  const earlier = page.locator("[data-stock-earlier]");
  await earlier.first().waitFor({ timeout: 10000 }).catch(() => {}); // read after the page's own list
  if (!(await earlier.count())) throw new NotVerified("earlier requests section not shown (no older M22/items records in synthetic data)");
}
// Hospital settings: every reception decision is a setting, so both values are proven (tests/helpers/reception-settings.cjs changes it as
// the administrator persona and puts it back in finally, even when the check fails).
const settingsArgs = changes => ({ browser: null, signIn, changes, Blocked });
async function asRegistrar(browser, fn) {
  const rc = await browser.newContext({ ignoreHTTPSErrors: true }); const rp = await rc.newPage();
  try { await signIn(rp, PERSONA); return await fn(rp); } finally { await rc.close(); }
}
async function withSetting(browser, changes, fn) {
  const h = await settingsKit.withReceptionSettings({ ...settingsArgs(changes), browser });
  try { return await fn(); } finally { const w = await h.restore(); if (w) console.log(w); }
}
// m01.reception.stockRequestsScreen: STOCK_REQUESTS shows the menu item (role-nav.json "Stock requests", href /workforce/stock-requests) and
// lets the old address (?desk=stock) open that page; HIDDEN hides the item and the old address says it is switched off.
async function stockScreenSetting(browser, lang, value) {
  await withSetting(browser, { stockRequestsScreen: value }, () => asRegistrar(browser, async rp => {
    await openDesk(rp, lang, "workday");
    await rp.waitForTimeout(1500); // the shell reads the setting after the first paint
    const nav = await rp.locator('nav a[href*="stock-requests"]').count();
    await openDesk(rp, lang, "stock");
    // The page waits for the reception settings ([data-stock-off="loading"]) before it offers or hides anything.
    await rp.locator('[data-stock-off="hidden"], [data-stock-off="denied"], [data-stock-new], [data-stock-draft]').first().waitFor({ timeout: 15000 }).catch(() => {});
    if (value !== "HIDDEN" && await rp.locator('[data-stock-off="denied"]').count()) throw new Blocked("this registrar session may not open the stock request page (M22-S03 not available): setting ON cannot show it");
    const page = await rp.locator("[data-stock-new], [data-stock-draft], [data-stock-submit]").count();
    if (value === "HIDDEN") {
      if (nav) throw new Error("menu still lists Stock requests with stockRequestsScreen=HIDDEN");
      if (page) throw new Error("stock request page still offered with stockRequestsScreen=HIDDEN");
      // The shared page itself, by its own address (list and new request): the switched-off words, no request action (ReceptionStockGate).
      for (const path of ["/workforce/stock-requests", "/workforce/stock-requests/new"]) {
        await rp.goto(new URL(path, rp.url()).href, { waitUntil: "domcontentloaded" });
        await rp.locator('[data-stock-gate="reception"] [data-stock-off="hidden"]').waitFor({ timeout: 15000 });
        if (await rp.locator("[data-stock-new], [data-stock-draft], [data-stock-submit]").count()) throw new Error(path + " still offers stock requests with stockRequestsScreen=HIDDEN");
      }
    } else {
      if (!nav) throw new Error("menu does not list Stock requests with stockRequestsScreen=STOCK_REQUESTS");
      if (!page) throw new Error("stock request page not offered with stockRequestsScreen=STOCK_REQUESTS");
    }
  }));
}
// m01.reception.frenchWording, French only: CORRECTED shows the severity "Élevée" (ReceptionPages.tsx P.fr sevHigh), DRAWING the drawing's
// "Élevé" (reception-kit.tsx DRAWING_FRENCH).
async function frenchWordingSetting(browser, value) {
  const want = value === "DRAWING" ? "Élevé" : "Élevée";
  await withSetting(browser, { frenchWording: value }, () => asRegistrar(browser, async rp => {
    await openDesk(rp, "fr", "incidents");
    const open = await need(hook(rp, "[data-reception-incident-add]", rp.locator("main button[aria-expanded]")), "[data-reception-incident-add]");
    await open.click();
    const sev = (await rp.locator("[data-reception-incident-severity]").count()) ? rp.locator("[data-reception-incident-severity]").first() : rp.locator("main select").nth(1);
    // The page draws its own French first and lays the hospital's wording over it once the setting is read.
    const read = () => sev.evaluate(e => [...e.options].map(o => o.textContent.trim()));
    let labels = await read();
    for (let i = 0; i < 40 && !labels.includes(want); i++) { await rp.waitForTimeout(250); labels = await read(); }
    if (!labels.includes(want)) throw new Error(`frenchWording=${value}: severity options are ${labels.join(" | ")}, expected "${want}"`);
  }));
}
// m10.taskReopen.allowedBy: DISABLED refuses Reopen with words (reopen_disabled -> 403); the default lets the task author reopen.
async function taskReopenSetting(browser, lang, allowedBy) {
  const h = await settingsKit.withTaskReopen({ browser, signIn, allowedBy, Blocked });
  try {
    await asRegistrar(browser, async rp => {
      const s = { vp: "reopen-" + allowedBy.toLowerCase() };
      // tasks() makes a task, takes it to Done and reopens it; with DISABLED the reopen must be refused, with words on the page.
      try { await tasks(rp, lang, s); }
      catch (e) {
        if (allowedBy !== "DISABLED") throw e;
        if (!/reopen 403/.test(e.message)) throw e;
        const words = (await rp.locator("main [role=alert], main .cx-error, main [data-reception-error]").allInnerTexts()).join(" ").trim();
        if (!words) throw new Error("Reopen refused (403) but the page shows no words");
        return;
      }
      if (allowedBy === "DISABLED") throw new Error("Reopen was accepted with m10.taskReopen.allowedBy=DISABLED");
    });
  } finally { const w = await h.restore(); if (w) console.log(w); }
}

/* ---------------- Shell: lock, language, profile ---------------- */
async function lockScreen(page, lang) {
  await openDesk(page, lang, "workday");
  const lock = page.locator("[data-shell-lock], [data-shell-lock-menu]");
  if (!(await lock.first().isVisible().catch(() => false))) await shellControls.openPhoneMenu(page).catch(() => {});
  await (await need(lock, "[data-shell-lock]")).click();
  await need(page.locator("[data-screen-locked]"), "[data-screen-locked]");
  // The lock is a modal dialog in the browser's top layer (ScreenLock.tsx): the page stays underneath with the unfinished work, but the lock must be
  // modal (everything below it inert, for keyboard and screen reader too), opaque, over the whole window, and the thing found at every point of it.
  const open = await page.evaluate(() => {
    const lock = document.querySelector("dialog[data-screen-lock]");
    if (!lock || !lock.matches(":modal")) return "the lock is not a modal dialog";
    const r = lock.getBoundingClientRect(), w = innerWidth, h = innerHeight;
    if (r.left > 0 || r.top > 0 || r.right < document.documentElement.clientWidth || r.bottom < h) return `the lock covers ${Math.round(r.width)}x${Math.round(r.height)} of ${w}x${h}`;
    const solid = el => { const c = getComputedStyle(el), m = /^rgba?\(([^)]+)\)$/.exec(c.backgroundColor), a = m ? m[1].split(/[ ,/]+/)[3] : "0"; return c.opacity === "1" && (a === undefined || a === "1"); };
    if (![lock, ...lock.querySelectorAll("#gate")].some(solid)) return "the page shows through the lock";
    for (let x = 0; x < 12; x++) for (let y = 0; y < 12; y++) {
      const at = document.elementFromPoint((x + .5) * r.width / 12, (y + .5) * h / 12);
      if (!at || !lock.contains(at)) return "the page is reachable beside the lock";
    }
    return "";
  });
  if (open) throw new Error("patient data visible behind the lock: " + open);
}
async function langSwitch(page) {
  await openDesk(page, "en", "messages");
  await shellControls.setShellLang(page, "fr");
  await waitUntil(page, () => document.querySelector("main")?.lang === "fr", null, 10000);
  await page.getByText("Nouveau message").first().waitFor({ timeout: 10000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitUntil(page, () => document.querySelector("main")?.lang === "fr", null, 10000);
  await shellControls.setShellLang(page, "en");
}
async function profile(page, lang) {
  await openDesk(page, lang, "workday");
  const menu = await shellControls.openProfile(page);
  // The profile menu only lists "My profile" (AppShell.tsx: Link /workforce/my-profile); the profile itself is that page.
  const link = menu.locator('a[href="/workforce/my-profile"]').first();
  if (!(await link.count())) throw new Error("the profile menu offers no My profile link");
  await Promise.all([page.waitForURL(u => u.pathname === "/workforce/my-profile", { timeout: 20000 }), link.click()]);
  await need(hook(page, "[data-shell-profile-view]", page.locator("[role=dialog], main h1, main h2").filter({ hasText: /profil|profile/i })), "[data-shell-profile-view]");
}

/* ---------------- Refusals ---------------- */
async function wrongRole(browser, lang) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await ctx.newPage();
  try {
    await signIn(p, DENIED);
    for (const desk of ["messages", "tasks", "handover", "incidents", "team", "reports", "stock"]) {
      await p.goto(`${WEB}/workforce?desk=${desk}`, { waitUntil: "domcontentloaded" });
      await setLang(p, lang).catch(() => {});
      if (await p.locator("[data-reception-handover-add], [data-reception-incident-send], [data-stock-draft], [data-reception-add-task-submit]").count())
        throw new Error(`${DENIED} sees reception actions on desk=${desk}`);
    }
    const h = await bff(p, "POST", "/api/nursing/proxy/handover-notes", { commandId: uuid(), toRole: "RECEPTION", body: "SYNTHETIC-E2E refused" }, uuid());
    if (h.status < 400) throw new Error(`${DENIED} wrote a reception handover note (${h.status})`);
    const st = await bff(p, "POST", `${STOCK}/requests`, { commandId: uuid(), unit: "RECEPTION", lines: [] }, uuid());
    if (st.status < 400) throw new Error(`${DENIED} created a reception stock request (${st.status})`);
  } finally { await ctx.close(); }
}

/* ---------------- Preconditions: the test makes its own synthetic data so no step is NOT_VERIFIED for lack of it ---------------- */
const NURSE = process.env.E2E_NURSE_PERSONA || "nurseplanner", COMPOSER = process.env.E2E_COMPOSER_PERSONA || "notificationcomposer", HR = process.env.E2E_HR_PERSONA || "hrofficer";
async function asPersona(browser, persona, fn) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await ctx.newPage();
  try { await signIn(p, persona); return await fn(p); } finally { await ctx.close(); }
}
// The signed-in user's account reference, as the message form addresses it (ReceptionPages.tsx:1038 recipientRef "staff:"+userRef from
// useStaffDirectory, lib/hr/staff-directory.ts -> GET /api/hr/proxy/staff-directory {items:[{id,userRef,displayName}]}). The verified
// session (/api/operations/auth/verified-session -> {userId,scope,expiresAt}) is tried first; it needs m38:sync_read, which registrar may lack.
async function myStaffId(page) {
  const v = await bff(page, "GET", "/api/operations/auth/verified-session");
  if (v.status === 200 && v.json?.userId) return String(v.json.userId);
  const d = await bff(page, "GET", "/api/hr/proxy/staff-directory");
  const hit = (d.json?.items || []).find(e => e.userRef && /registration clerk/i.test(e.displayName || ""));
  return hit ? String(hit.userRef) : null;
}
async function preconditions(browser) {
  fx.guardOrigin(WEB); // never on app.medicuria.com / live
  const out = {};
  const note = (k, v) => { out[k] = v; console.log(`precondition ${k}: ${v}`); };
  let me = null;
  try { me = await asPersona(browser, PERSONA, async p => {
    const id = await myStaffId(p);
    // Consent follow-up: registrar opens one as reception does after "Not possible now" (POST consent-followups) for a new synthetic patient.
    const cmd = uuid();
    const reg = await bff(p, "POST", "/api/registry/proxy/register", { commandId: cmd, legalName: `SYNTHETIC-E2E consent later ${uniq}`, dateOfBirth: "1985-02-02",
      estimatedAgeYears: null, birthInformation: "KNOWN", language: "fr", administrativeSex: "male", duplicateReviewCleared: true, identityDocumentType: "NONE" }, cmd);
    if (reg.status !== 201) note("consent-followup", `BLOCKED register ${reg.status}`);
    else {
      const f = await bff(p, "POST", "/api/privacy/proxy/consent-followups", { subjectRef: reg.json.patientId, reason: "PATIENT_UNABLE", source: "RECEPTION" }, uuid());
      note("consent-followup", [200, 201].includes(f.status) ? "created" : `BLOCKED ${f.status}`);
      // The follow-up row records its writer: the registrar's own account id, read back when the session does not name it.
      if (!id && [200, 201].includes(f.status)) return sql(PRIV, `SELECT created_by FROM medicuria_privacy.consent_followups WHERE subject_ref='${esc(reg.json.patientId)}' LIMIT 1`) || null;
    }
    return id;
  }); } catch (e) { note("registrar-fixtures", `BLOCKED ${e.message}`); }
  // Earlier stock request on the old M22/items record (the call the page used before the stores request service). Creating an M22 item
  // needs m22:create, a stock-office permission reception does not hold (it raises requests with m22:request on the stores request
  // service), so the stock office persona writes the earlier record; the Reception page only reads it (ReceptionStock.tsx OLD).
  // OperationsApi.java:20 NewItem(recordType, fields, commandId); M22 STOCK_REQUEST fields per ModuleCatalog.java:62 (status starts STOCK_REQUESTED).
  try { await asPersona(browser, STORES, async p => {
    const ok = fx.stableUuid("earlier-stock-request", uniq.slice(0, 5));
    const old = await bff(p, "POST", "/api/operations/proxy/M22/items", { recordType: "STOCK_REQUEST", commandId: ok,
      fields: { title: `SYNTHETIC-E2E earlier stock request ${uniq}`, sku: "SYN-GLOVES", quantity: 2, unit: "box", stockClass: "GENERAL_SUPPLIES", medication: false, description: "SYNTHETIC-E2E reception" } }, ok);
    note("earlier-stock-request", [200, 201].includes(old.status) ? "created" : `BLOCKED M22/items ${old.status} ${JSON.stringify(old.json).slice(0, 120)}`);
  }); } catch (e) { note("earlier-stock-request", `BLOCKED ${e.message}`); }
  // (c) Unread messages to registrar: count what the registrar already has unread, the composer (m37:create) sends only the rest.
  try {
    const have = await asPersona(browser, PERSONA, p => fx.countUnreadSynthetic({ page: p, bff }));
    const want = LANGS.length * Object.keys(VIEWPORTS).length;
    if (have.status !== 200) note("inbox-message", `BLOCKED GET /api/operations/proxy/connectors/M37/inbox ${have.status}`);
    else if (!me) note("inbox-message", "BLOCKED registrar account id not readable");
    else if (have.unread >= want) note("inbox-message", `exists (${have.unread} unread)`);
    else await asPersona(browser, COMPOSER, async p => {
      const sent = await fx.sendUnreadMessages({ page: p, bff, me, need: want - have.unread, total: have.total });
      sent.forEach((v, i) => note("inbox-message-" + i, v));
    });
  } catch (e) { note("inbox-message", `BLOCKED ${e.message}`); }
  // (b) A stock catalogue entry Reception may request (M22 STOCK_ITEM, non-medication), written by the stock office persona.
  try { await asPersona(browser, STORES, async p => { const r = await fx.ensureReceptionStockItem({ page: p, bff }); note("stock-catalogue-item", r.status); }); }
  catch (e) { note("stock-catalogue-item", `BLOCKED ${e.message}`); }
  // Handover notes to RECEPTION from a nurse with nursing_handover:submit (nurseplanner, secrets.sh:547).
  try { await asPersona(browser, NURSE, async p => {
    // A handover note to RECEPTION from the nurse, one per run of each language and size, so "I have read it" has a row.
    for (let i = 0; i < 4; i++) {
      const k = uuid();
      const r = await bff(p, "POST", "/api/nursing/proxy/handover-notes", { commandId: k, toRole: "RECEPTION", body: `SYNTHETIC-E2E note to reception ${i} ${uniq}` }, k);
      note("handover-to-reception-" + i, [200, 201].includes(r.status) ? "written" : `BLOCKED ${r.status}`);
    }
  }); } catch (e) { note("nurse-fixtures", `BLOCKED ${e.message}`); }
  // (d) registrar's HR staff record linked to its account, then (a) a DRAFT roster of its department for the test week, then a vacant
  // shift tomorrow on it (hr Api.java:157 POST /rosters/{id}/shifts, ShiftRequest staffId null = a vacancy, TimeService.java:270-280).
  try { await asPersona(browser, HR, async p => {
    const staff = await fx.ensureRegistrarStaffRecord({ page: p, bff, me });
    note("registrar-staff-record", staff.status);
    note("registrar-staff-active", await fx.activateRegistrarStaffRecord({ as: (persona, fn) => asPersona(browser, persona, fn), bff, staffNumber: staff.staffNumber }));
    const ros = await fx.ensureReceptionRoster({ page: p, bff, departmentId: staff.departmentId });
    note("reception-draft-roster", ros.status);
    if (!ros.roster) { note("vacant-shift", `BLOCKED no DRAFT roster (${ros.status})`); return; }
    const tomorrow = new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
    const { templateId, status: tplStatus } = await fx.ensureShiftTemplate({ page: p, bff });
    if (!templateId) { note("vacant-shift", tplStatus); return; }
    const detail = await bff(p, "GET", `/api/hr/proxy/rosters/${ros.roster.id}`);
    const shifts = detail.json?.shifts || [];
    if (shifts.some(x => !(x.staffId ?? x.staff_id) && String(x.date ?? x.startsAt ?? x.starts_at ?? "").startsWith(tomorrow))) { note("vacant-shift", "exists"); return; }
    const k = fx.stableUuid("vacant-shift", ros.roster.id, tomorrow);
    const r = await bff(p, "POST", `/api/hr/proxy/rosters/${ros.roster.id}/shifts`, { templateId, staffId: null, date: tomorrow, overtime: false }, k);
    note("vacant-shift", [200, 201].includes(r.status) ? "created" : `BLOCKED POST /api/hr/proxy/rosters/{id}/shifts ${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  }); } catch (e) { note("hr-fixtures", `BLOCKED ${e.message}`); }
  return out;
}

async function journey(browser, page, lang, vp) {
  const screen = `reception-staff-${vp}`;
  const s = { vp };
  try { await signIn(page, PERSONA); }
  catch (e) { record(lang, screen, "setup", e instanceof Blocked ? "BLOCKED" : "BROKEN", String(e.message).slice(0, 300)); return; }
  await step(page, lang, screen, "messages-compose-sent-chip", () => messages(page, lang, s));
  await step(page, lang, screen, "messages-open-marks-read-reply", () => messagesInboxRead(page, lang));
  await step(page, lang, screen, "workday", () => workday(page, lang));
  await step(page, lang, screen, "tasks-add-doing-done-reopen", () => tasks(page, lang, s));
  await step(page, lang, screen, "tasks-consents-close-followup", () => withSetting(browser, { consentRemindersOnTasks: "SHOWN" }, () => consentFollowups(page, lang)));
  await step(page, lang, screen, "handover-note-acknowledge", () => handover(page, lang, s));
  await step(page, lang, screen, "handover-print-preview", () => printPreview(page, lang, "handover", "handover"));
  await step(page, lang, screen, "incidents-each-kind-privacy", () => incidents(page, lang, s));
  await step(page, lang, screen, "team-roster-date", () => withSetting(browser, { teamView: "EXTENDED" }, () => team(page, lang)));
  await step(page, lang, screen, "reports-load", () => reports(page, lang));
  await step(page, lang, screen, "reports-print-daily", () => printPreview(page, lang, "reports", "daily report"));
  await step(page, lang, screen, "help", () => help(page, lang));
  await step(page, lang, screen, "stock-draft-edit-submit", () => stock(page, lang, s));
  await step(page, lang, screen, "stock-issue-short-receipt", () => stockIssueAndReceive(browser, page, lang, s));
  await step(page, lang, screen, "stock-earlier-requests", () => stockEarlier(page, lang));
  await step(page, lang, screen, "profile", () => profile(page, lang));
  await step(page, lang, screen, "no-horizontal-overflow", () => openDesk(page, lang, "messages").then(() => noOverflow(page)));
  await step(page, lang, screen, "lock-screen", () => lockScreen(page, lang));
}

drawnNav.run({
  module: "RECEPTION-STAFF", out: "e2e-reception-staff-results", failOnBlocked: false,
  api: "/api/operations/proxy/connectors/M37/inbox?limit=1", deniedPersona: DENIED,
  roles: [{ role: "R08", persona: PERSONA, items: [], screens: false }],
  async extra({ browser, record: rec, OUT: out }) {
    report = rec; OUT = out;
    const pre = await preconditions(browser);
    for (const [k, v] of Object.entries(pre)) rec("reception-staff-preconditions", "en", k, String(v).startsWith("BLOCKED") ? "BLOCKED" : "PASS", String(v));
    for (const lang of LANGS) {
      for (const [vp, viewport] of Object.entries(VIEWPORTS)) {
        const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA", viewport });
        const page = await ctx.newPage();
        page.on("pageerror", e => console.log(`[${lang} ${vp}] pageerror: ${String(e).slice(0, 200)}`));
        await journey(browser, page, lang, vp);
        await ctx.close();
      }
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: VIEWPORTS.desktop });
      const page = await ctx.newPage();
      await step(page, lang, "reception-staff-shared", "wrong-role-refused", () => wrongRole(browser, lang));
      await step(page, lang, "reception-staff-shared", "stock-self-receipt-refused", () => stockSelfReceiptRefused(browser));
      for (const v of ["HIDDEN", "STOCK_REQUESTS"]) await step(page, lang, "reception-staff-shared", "setting-stock-screen-" + v.toLowerCase(), () => stockScreenSetting(browser, lang, v));
      if (lang === "fr") for (const v of ["DRAWING", "CORRECTED"]) await step(page, lang, "reception-staff-shared", "setting-french-wording-" + v.toLowerCase(), () => frenchWordingSetting(browser, v));
      for (const v of ["DISABLED", "OUTCOME_AUTHOR_OR_SUPERVISOR"]) await step(page, lang, "reception-staff-shared", "setting-task-reopen-" + v.toLowerCase(), () => taskReopenSetting(browser, lang, v));
      if (lang === "en") { await signIn(page, PERSONA).catch(() => {}); await step(page, lang, "reception-staff-shared", "en-fr-switch-persists", () => langSwitch(page)); }
      await ctx.close();
    }
  },
}).catch(e => { console.error(e); process.exit(2); });
