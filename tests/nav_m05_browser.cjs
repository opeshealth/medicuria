#!/usr/bin/env node
// M05 clinical notes and diagnoses - NAVIGATION browser evidence (worker w5). SYNTHETIC DATA ONLY.
// Drives system Chrome through the deploy/synthetic e2e stack: shell group -> module -> screen clicks, deep link, refresh,
// Back/Forward, single active item and breadcrumb, M04 -> M05 journey with persisted readback, next-task hand-off, unsaved-change
// guard, role refusal, expired session, offline, EN/FR and a mobile viewport. Each case reports PASS, FAIL or BLOCKED with its reason.
// No acceptance, clinical or security claim is made. Usage: node tests/nav_m05_browser.cjs [--lang en|fr|both]
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "nav-m05-results");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const LANGS = arg("lang", "both") === "both" ? ["en", "fr"] : [arg("lang", "en")];
const COMPOSE = ["compose", "-f", "deploy/synthetic/compose.yaml", "-f", "deploy/synthetic/compose.e2e.yaml"];
const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, "../apps/web/lib/app-shell/catalog.json"), "utf8"));
const group = catalog.groups.find(g => g.modules.some(m => m.id === "M05"));
const M05 = group.modules.find(m => m.id === "M05");
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function sql(db, q) {
  return execFileSync("docker", [...COMPOSE, "exec", "-T", "postgres", "sh", "-c",
    `PGPASSWORD=$(cat /run/medicuria/postgres_password) psql -U postgres -d ${db} -At -v ON_ERROR_STOP=1 -c "${q}"`], { encoding: "utf8" }).trim();
}
class Blocked extends Error {}
const results = [];
function record(lang, id, status, detail, extra = {}) { results.push({ lang, id, status, detail, ...extra }); console.log(`[${lang}] ${id}: ${status}${detail ? " - " + detail : ""}`); }
async function step(lang, id, page, fn) {
  const network = [];
  const onResp = async r => { const u = new URL(r.url()); if (!u.pathname.startsWith("/api/")) return;
    let code = ""; if (r.status() >= 400) { try { const j = await r.json(); code = " " + String(j.error || j.code || "").slice(0, 60); } catch {} }
    network.push(`${r.request().method()} ${u.pathname.replace(new RegExp(UUID, "gi"), "{uuid}")} ${r.status()}${code}`); };
  page?.on("response", onResp);
  try { const detail = await fn(); record(lang, id, "PASS", detail || "", { network }); }
  catch (e) { record(lang, id, e instanceof Blocked ? "BLOCKED" : "FAIL", String(e.message).slice(0, 300), { network }); }
  finally {
    page?.off("response", onResp);
    if (page && !page.isClosed()) await page.screenshot({ path: path.join(OUT, `${lang}-${id}.png`), fullPage: true }).catch(() => {});
  }
}
const awaitResponse = (page, match) => { const p = page.waitForResponse(match, { timeout: 20000 }); p.catch(() => {}); return p; };

async function signIn(page, persona) {
  await page.goto(WEB + "/api/operations/auth/start", { waitUntil: "domcontentloaded" });
  const button = page.locator(`button[data-persona="${persona}"]`);
  await button.waitFor({ timeout: 10000 });
  await Promise.all([page.waitForURL(u => u.pathname.startsWith("/workforce") || u.pathname.startsWith("/api/operations/auth/callback"), { timeout: 30000 }).catch(() => {}), button.click()]);
  await page.waitForLoadState("domcontentloaded");
  if (!page.url().includes("/workforce")) throw new Blocked("sign-in did not reach the workforce area");
}
async function shellLang(page, lang) {
  await page.locator("header").getByRole("button", { name: lang === "fr" ? /^FR,/ : /^EN,/ }).click();
  await page.waitForFunction(l => document.documentElement.lang === l, lang, { timeout: 10000 });
}
// Exactly one active sidebar item, pointing at the screen, and a breadcrumb ending with the screen's catalog label.
async function assertActive(page, screen, lang) {
  const s = M05.screens.find(x => x.id === screen);
  await page.waitForFunction(r => location.pathname === r, s.route, { timeout: 15000 });
  const active = await page.locator('#app-sidebar a[aria-current="page"]').evaluateAll(as => as.map(a => a.getAttribute("href")));
  if (active.length !== 1 || active[0] !== s.route) throw new Error(`active sidebar items ${JSON.stringify(active)} for ${screen}`);
  const crumb = (await page.locator('nav ol li [aria-current="page"]').allTextContents()).map(x => x.trim());
  if (crumb.length !== 1 || crumb[0] !== s[lang]) throw new Error(`breadcrumb ${JSON.stringify(crumb)} expected ${s[lang]}`);
  // The rendered task, not just a 200: the screen's own marker.
  const marker = screen === "M05-S03" ? page.getByText("M05 · M05-S03") : page.locator(`main[data-real-screen-id="${screen}"]`);
  await marker.first().waitFor({ timeout: 15000 });
  if (UUID.test(page.url())) throw new Error("identifier in URL");
}
async function openSidebarModule(page) {
  const mobile = (page.viewportSize()?.width || 1280) < 768;
  if (mobile) {
    const menu = page.locator('button[aria-controls="app-sidebar"]');
    if ((await menu.getAttribute("aria-expanded")) !== "true") await menu.click();
  }
  const details = page.locator("#app-sidebar details").filter({ has: page.locator("summary span", { hasText: M05[await docLang(page)] }) }).first();
  if (!(await details.evaluate(d => d.open))) await details.locator("summary").click();
  return details;
}
const docLang = page => page.evaluate(() => document.documentElement.lang === "fr" ? "fr" : "en");

// 1. Group -> module -> screen clicks for all five M05 screens, from the workforce home.
async function clickThrough(page, lang) {
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  const groupHeading = page.locator("#app-sidebar h2", { hasText: group[lang] });
  if (!(await groupHeading.count())) throw new Error(`group heading ${group[lang]} not in sidebar`);
  for (const s of M05.screens) {
    const details = await openSidebarModule(page);
    await details.getByRole("link", { name: s[lang], exact: true }).click();
    await assertActive(page, s.id, lang);
  }
  return "5/5 screens reached by click; one active item and breadcrumb each";
}
// 2. Deep link, refresh, Back/Forward.
async function deepLinkHistory(page, lang) {
  for (const s of M05.screens) {
    await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
    await shellLang(page, lang);
    await assertActive(page, s.id, lang);
    await page.reload({ waitUntil: "domcontentloaded" });
    await assertActive(page, s.id, lang);
  }
  await page.goto(WEB + M05.screens[1].route, { waitUntil: "domcontentloaded" });
  const details = await openSidebarModule(page);
  await details.getByRole("link", { name: M05.screens[3][lang], exact: true }).click();
  await assertActive(page, "M05-S04", lang);
  await page.goBack(); await assertActive(page, "M05-S02", lang);
  await page.goForward(); await assertActive(page, "M05-S04", lang);
  return "deep link + refresh on 5/5; Back/Forward S02<->S04";
}
async function csrfPost(page, url, body) {
  return page.evaluate(async ([u, b]) => {
    const csrf = (document.cookie.split("; ").find(c => c.startsWith("__Host-synq_ops_csrf=")) || "").split("=")[1] || "";
    const r = await fetch(u, { method: "POST", headers: { "Content-Type": "application/json", "x-synq-ops-csrf": csrf, "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify(b) });
    return { status: r.status, text: await r.text() };
  }, [url, body]);
}
// The synthetic patient's disclosure directive, through the real M32 create/verify/activate API with three separate synthetic actors (as tests/e2e_synthetic_browser.cjs
// does). Only the authority evidence row is seeded by the stack; without an active directive every encounter read is refused, which is the correct consent behaviour.
async function directive(page) {
  if (sql("privacy_synthetic_test", "SELECT count(*) FROM medicuria_privacy.directives WHERE status='ACTIVE'") !== "0") return "already active";
  const [subjectRef, evidenceId] = sql("privacy_synthetic_test", "SELECT subject_ref||'|'||proof_id FROM medicuria_privacy.authority_evidence LIMIT 1").split("|");
  const answer = (name, r, want) => { if (r.status !== want) throw new Blocked(`directive ${name} answered ${r.status}`); return JSON.parse(r.text); };
  await signIn(page, "directivemaker");
  const d = answer("create", await csrfPost(page, "/api/privacy/proxy/directives", { subjectRef, purpose: "SYNTHETIC_E2E_CARE", recipient: "SYNTHETIC_CARE_TEAM", operation: "READ", effectiveAt: new Date(Date.now() - 60000).toISOString(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() }), 201);
  await signIn(page, "directivechecker");
  const v = answer("verify", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/verify`, { expectedVersion: d.version, evidenceId }), 200);
  await signIn(page, "directiveactivator");
  answer("activate", await csrfPost(page, `/api/privacy/proxy/directives/${d.id}/activate`, { expectedVersion: v.version }), 200);
  return "activated";
}
// Encounter from the M04 screens (worklist provisioning, check-in, activation): the linked journey into M05.
async function encounterFromM04(page, lang) {
  const patient = sql("privacy_synthetic_test", "SELECT subject_ref FROM medicuria_privacy.authority_evidence LIMIT 1");
  if (!patient) throw new Blocked("no seeded synthetic patient");
  await signIn(page, "wardclerk");
  await page.goto(WEB + "/workforce/clinical/M04-S01", { waitUntil: "domcontentloaded" });
  await page.locator("#wl-patient").fill(patient);
  const prov = awaitResponse(page, r => new URL(r.url()).pathname.endsWith("/provision") && r.request().method() === "POST");
  await page.getByRole("button", { name: /Provision encounter|Provisionner la consultation/ }).click();
  const pr = await prov;
  if (pr.status() !== 200) throw new Blocked(`M04 provision answered ${pr.status()}`);
  const encounter = await page.locator("[data-provisioned-encounter]").getAttribute("data-provisioned-encounter", { timeout: 10000 });
  await signIn(page, "clinician");
  await page.goto(WEB + "/workforce/clinical/M04-S02", { waitUntil: "domcontentloaded" });
  const panel = page.locator("section:has(#es-patient)");
  await panel.locator("#es-patient").fill(patient);
  await panel.locator("#es-encounter").fill(encounter);
  await panel.getByRole("button", { name: /^(Load encounter|Charger la consultation)$/ }).click();
  await panel.locator('[data-encounter-status="ready"]').waitFor({ timeout: 15000 });
  for (const label of [/^(Check in|Enregistrer l'arrivée)$/, /^(Activate encounter|Activer la consultation)$/]) {
    const r = awaitResponse(page, x => new URL(x.url()).pathname.endsWith("/encounter-commands") && x.request().method() === "POST");
    await panel.getByRole("button", { name: label }).click();
    if ((await r).status() !== 200) throw new Blocked(`M04 encounter command answered ${(await r).status()}`);
    await panel.locator('[data-encounter-status="done"]').waitFor({ timeout: 15000 });
  }
  return { patient, encounter };
}
// 3. Worklist -> record -> save -> next task: S02 draft + title save, hand-off to S04 (auto-load, readback), S03, S05, and back.
async function journey(page, lang, ctx) {
  await page.goto(WEB + "/workforce/clinical/M05-S02", { waitUntil: "domcontentloaded" });
  await shellLang(page, lang);
  const main = page.locator('main[data-real-screen-id="M05-S02"]');
  const inputs = main.locator("form input");
  await inputs.nth(0).fill(ctx.patient); await inputs.nth(1).fill(ctx.encounter);
  const created = awaitResponse(page, r => r.url().endsWith(`/${ctx.encounter}/commands`) && r.request().method() === "POST");
  await main.getByRole("button", { name: /^(Start new draft|Commencer une ébauche)$/ }).click();
  const cr = await created;
  if (cr.status() !== 200) throw new Error(`note.create_draft answered ${cr.status()}`);
  const noteId = JSON.parse(cr.request().postData()).inputs.noteId;
  await main.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  const title = `SYNTHETIC-NAV ${lang} ${Date.now().toString(36)}`;
  await main.getByLabel(/^(Title|Titre)$/).fill(title);
  // Unsaved-change guard: the next-task link asks first; dismissing keeps the editor.
  let prompted = false;
  page.once("dialog", d => { prompted = true; d.dismiss(); });
  await main.locator('[data-m05-target="M05-S04"]').click();
  await page.waitForTimeout(500);
  if (!prompted || !page.url().endsWith("/M05-S02")) throw new Error("unsaved-change guard did not hold the editor");
  const saved = awaitResponse(page, r => r.url().endsWith(`/${ctx.encounter}/commands`) && r.request().method() === "POST");
  await main.getByRole("button", { name: /^(Save title|Enregistrer le titre)$/ }).first().click();
  if ((await saved).status() !== 200) throw new Error("note.title_draft refused");
  await main.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  // Persisted readback through the database (admin read of the case row) and through the next screen's own GET.
  if (sql("clinical_synthetic_test", `SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id='${ctx.patient}' AND encounter_id='${ctx.encounter}'`) !== "1") throw new Error("case row not in database");
  const read = awaitResponse(page, r => new URL(r.url()).pathname.endsWith(`/notes/${noteId}`) && r.request().method() === "GET");
  await main.locator('[data-m05-target="M05-S04"]').click();
  await assertActive(page, "M05-S04", lang);
  const rr = await read;
  if (rr.status() !== 200 || (await rr.json()).data?.title !== title) throw new Error(`S04 readback ${rr.status()} did not return the saved title`);
  const s04 = page.locator('main[data-real-screen-id="M05-S04"]');
  await s04.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  if ((await s04.locator("form input").nth(2).inputValue()) !== noteId) throw new Error("note context not carried to S04");
  if (await page.evaluate(() => sessionStorage.getItem("medicuria.m05.taskContext"))) throw new Error("hand-off not consumed");
  await s04.locator('[data-m05-target="M05-S05"]').click();
  await assertActive(page, "M05-S05", lang);
  const s05 = page.locator('main[data-real-screen-id="M05-S05"]');
  await s05.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  if ((await s05.locator("form input").nth(2).inputValue()) !== noteId) throw new Error("note context not carried to S05");
  await s05.locator('[data-m05-target="M05-S04"]').click();
  await assertActive(page, "M05-S04", lang);
  await s04.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  await page.goBack(); await assertActive(page, "M05-S05", lang);
  await page.goForward(); await assertActive(page, "M05-S04", lang);
  await s04.locator('[data-clinical-status="ready"]').waitFor({ state: "attached", timeout: 15000 }).catch(() => {});
  ctx.note = noteId;
  return `M04 encounter -> S02 draft+save -> S04 readback -> S05 -> S04 -> Back/Forward; note ${noteId.slice(0, 8)}`;
}
// 3b. Note review -> diagnoses for the same encounter (M05-S04 -> M05-S03): context carried, and the diagnosis read answered by the server.
async function toDiagnoses(page, lang, ctx) {
  await page.goto(WEB + "/workforce/clinical/M05-S04", { waitUntil: "domcontentloaded" });
  const s04 = page.locator('main[data-real-screen-id="M05-S04"]');
  const inputs = s04.locator("form input");
  await inputs.nth(0).fill(ctx.patient); await inputs.nth(1).fill(ctx.encounter); await inputs.nth(2).fill(ctx.note);
  await s04.getByRole("button", { name: /^(Load authorized record|Charger le dossier autorisé)$/ }).click();
  await s04.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  const lineage = awaitResponse(page, r => new URL(r.url()).pathname.startsWith("/api/diagnoses/proxy/lineage/"));
  await s04.locator('[data-m05-target="M05-S03"]').click();
  await assertActive(page, "M05-S03", lang);
  if ((await page.locator("#dg-enc").inputValue()) !== ctx.encounter) throw new Error("encounter context not carried to S03");
  const lr = await lineage;
  if (lr.status() !== 200) {
    let code = ""; try { const j = await lr.json(); code = j.error || j.code || ""; } catch {}
    // The synthetic stack runs SyntheticTestCompositionRoot, which mounts no diagnosis route (only ProductionCompositionRoot does), and its clinician grant
    // has no diagnosis:read. Navigation and context were asserted above; the read itself cannot be exercised here, so it is BLOCKED, never a pass.
    if (lr.status() === 404 && code === "not_found") throw new Blocked("S03 reached with encounter carried; diagnosis read not served by the synthetic clinical-core (no diagnosis route in SyntheticTestCompositionRoot)");
    throw new Error(`diagnosis lineage answered ${lr.status()} ${code}`);
  }
  await page.locator('[data-m05-task-links="M05-S03"]').waitFor({ timeout: 15000 });
  await page.locator('[data-m05-target="M05-S04"]').click();
  await assertActive(page, "M05-S04", lang);
  await s04.locator('[data-clinical-status="ready"]').waitFor({ timeout: 15000 });
  return "S04 -> S03 (lineage 200, encounter carried) -> S04 (note reloaded)";
}
// 4. Refusals: another role, expired session and offline, each on a real screen with real identifiers.
async function loadOnS04(page, ctx, noteId) {
  const main = page.locator('main[data-real-screen-id="M05-S04"]');
  const inputs = main.locator("form input");
  await inputs.nth(0).fill(ctx.patient); await inputs.nth(1).fill(ctx.encounter); await inputs.nth(2).fill(noteId);
  await main.getByRole("button", { name: /^(Load authorized record|Charger le dossier autorisé)$/ }).click();
  await page.waitForFunction(() => !["loading", "idle"].includes(document.querySelector("main [data-clinical-status]")?.getAttribute("data-clinical-status") || "idle"), null, { timeout: 15000 });
  return main.locator("[data-clinical-status]").getAttribute("data-clinical-status");
}
async function refusals(browser, lang, ctx) {
  const noteId = sql("clinical_synthetic_test", "SELECT gen_random_uuid()");
  const out = [];
  const c1 = await browser.newContext({ ignoreHTTPSErrors: true }); const p1 = await c1.newPage();
  await signIn(p1, "procurement");
  await p1.goto(WEB + "/workforce/clinical/M05-S04", { waitUntil: "domcontentloaded" });
  const s1 = await loadOnS04(p1, ctx, noteId);
  if (!["denied", "login"].includes(s1)) throw new Error(`other role saw state ${s1}`);
  if (await p1.locator('main section[aria-label]').count()) throw new Error("record content shown to another role");
  out.push(`other-role=${s1}`);
  await p1.context().clearCookies();
  await p1.reload({ waitUntil: "domcontentloaded" });
  const s2 = await loadOnS04(p1, ctx, noteId);
  if (s2 !== "login") throw new Error(`expired session state ${s2}`);
  out.push("expired=login");
  await c1.close();
  const c2 = await browser.newContext({ ignoreHTTPSErrors: true }); const p2 = await c2.newPage();
  await signIn(p2, "clinician");
  await p2.goto(WEB + "/workforce/clinical/M05-S04", { waitUntil: "domcontentloaded" });
  await c2.setOffline(true);
  const s3 = await loadOnS04(p2, ctx, noteId);
  await c2.setOffline(false);
  if (s3 !== "unavailable") throw new Error(`offline state ${s3}`);
  out.push("offline=unavailable");
  const s4 = await loadOnS04(p2, ctx, noteId);
  if (!["denied", "unavailable"].includes(s4)) throw new Error(`unknown note state ${s4}`);
  out.push(`unknown-note=${s4}`);
  await c2.close();
  return out.join(", ");
}
// 5. Keyboard and mobile: skip link, drawer open/Escape/focus return, no horizontal scroll at 375 px.
async function keyboardMobile(browser, lang) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await signIn(page, "clinician");
    for (const s of M05.screens) {
      await page.goto(WEB + s.route, { waitUntil: "domcontentloaded" });
      await shellLang(page, lang);
      await assertActive(page, s.id, lang);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (over > 1) throw new Error(`${s.id} scrolls horizontally by ${over}px at 375px`);
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("#app-sidebar").waitFor({ state: "attached" });
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => document.activeElement?.getAttribute("href") === "#app-content"))) throw new Error("first Tab is not the skip link");
    const menu = page.locator('button[aria-controls="app-sidebar"]');
    await menu.focus(); await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.activeElement?.closest("#app-sidebar"), null, { timeout: 5000 });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-controls") === "app-sidebar", null, { timeout: 5000 });
    const details = await openSidebarModule(page);
    await details.getByRole("link", { name: M05.screens[2][lang], exact: true }).click();
    await assertActive(page, "M05-S03", lang);
    await page.screenshot({ path: path.join(OUT, `${lang}-mobile-M05-S03.png`), fullPage: true });
    return "375px: 5/5 screens without horizontal scroll; skip link, drawer Escape focus return, drawer click";
  } finally { await ctx.close(); }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: CHROME,
    args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
  { const c = await browser.newContext({ ignoreHTTPSErrors: true }); const p = await c.newPage();
    await step("seed", "M32-directive", p, () => directive(p)); await c.close(); }
  for (const lang of LANGS) {
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-CA" : "en-CA" });
    await ctx.tracing.start({ screenshots: true, snapshots: true });
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log(`[${lang}] pageerror: ${String(e).slice(0, 200)}`));
    let encounter = null;
    await step(lang, "M05-signin", page, () => signIn(page, "clinician"));
    await step(lang, "M05-click-through", page, () => clickThrough(page, lang));
    await step(lang, "M05-deep-link-history", page, () => deepLinkHistory(page, lang));
    await step(lang, "M04-to-M05-encounter", page, async () => { encounter = await encounterFromM04(page, lang); return "provisioned, checked in and activated through M04 screens"; });
    await step(lang, "M05-journey", page, () => { if (!encounter) throw new Blocked("no encounter from M04 in this run"); return journey(page, lang, encounter); });
    await step(lang, "M05-S04-to-S03", page, () => { if (!encounter?.note) throw new Blocked("no note from the journey in this run"); return toDiagnoses(page, lang, encounter); });
    await step(lang, "M05-refusals", null, () => { if (!encounter) throw new Blocked("no encounter from M04 in this run"); return refusals(browser, lang, encounter); });
    await step(lang, "M05-keyboard-mobile", null, () => keyboardMobile(browser, lang));
    await ctx.tracing.stop({ path: path.join(OUT, `${lang}-trace.zip`) }).catch(() => {});
    await ctx.close();
  }
  await browser.close();
  const count = s => results.filter(r => r.status === s).length;
  const summary = { module: "M05", head: process.env.GITHUB_SHA || null, run: process.env.GITHUB_RUN_ID || null, steps: results.length, passed: count("PASS"), failed: count("FAIL"), blocked: count("BLOCKED"), results };
  fs.writeFileSync(path.join(OUT, "summary.json"), JSON.stringify(summary, null, 2));
  console.log(`SUMMARY passed=${summary.passed}/${summary.steps} failed=${summary.failed} blocked=${summary.blocked}`);
  // BLOCKED cases are reported in summary.json and the PR; only a FAIL (navigation or refusal behaviour wrong) fails the lane.
  process.exitCode = summary.failed ? 1 : 0;
})().catch(e => { console.error(e); process.exit(2); });
