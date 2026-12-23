#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. Signs in as each job of the hospital, opens every page of that job's own sidebar at 1440 wide and the first three at 390, keeps a
// full-page picture of each (<job>-<page>.png, <job>-<page>-390.png) and writes what a person would see wrong: content on the border of its card, something
// wider than the page, a heading or button without the icon its neighbours have, internal numbers in the text or the address, raw status codes
// (LIKE_THIS), sentences about an error or something not connected, reads that failed.
// FOUND is reported and does not fail the run. FAILED does: a sign-in that did not work, a page that crashed, shows an error page or stays empty.
// Group 4 also photographs triage and vital signs beside the approved drawing (docs/drawings/3-nurse.html), for comparison by eye.
// Layout evidence only. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, E2E_OUT, PICTURE_GROUP (1 to 4; empty = all)
"use strict";
const path = require("node:path"), { pathToFileURL } = require("node:url");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const { arrivePatient } = require("./helpers/arrive-patient.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { WEB_ORIGIN: WEB } = require("./helpers/e2e-env.cjs");
const { TEST_SYSTEM_ONLY, launch, listen, settle, reasons, report } = require("./helpers/page-evidence.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const OUT = process.env.E2E_OUT || path.resolve(__dirname, "..", "e2e-every-dashboard-results");
class Blocked extends Error {}
// The screen lock settings answer 503 on the test system only (see TEST_SYSTEM_ONLY); no other failed read is left out.
const hear = page => listen(page, { ignore: [TEST_SYSTEM_ONLY] });
const { results, note, count, write } = report(OUT, ["PASS", "FOUND", "FAILED"]);
const WIDE = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };

// Job -> account. Four groups of about 76 pages, so that four machines finish at about the same time. Two notes: emergency has no job account of its own
// (its drawing belongs to the triage nurse's role), and "administrator" is the hospital administrator's own account (hospitalreviewer): the bare role
// "orgeditor" behind it has no line in the identity database, so it was refused on every page about accounts, as nobody in the hospital is.
const GROUPS = {
  1: { it: "jobitadministrator", doctor: "jobdoctor", reception: "jobreceptionist" },
  2: { stock: "jobstorekeeper", payroll: "jobpayrollofficer", "ward-nurse": "jobnurse", insurance: "jobinsuranceofficer" },
  3: { administrator: "hospitalreviewer", director: "jobhospitaldirector", laboratory: "joblaboratoryscientist", imaging: "jobradiographer", theatre: "jobtheatrenurse" },
  4: { hr: "jobhrofficer", pharmacy: "jobpharmacist", maternity: "midwife", "blood-bank": "jobbloodbankscientist", records: "jobmedicalrecordsofficer", cashier: "jobcashier", "triage-nurse": "jobtriagenurse", emergency: "triagenurse" }
};
const ONLY = process.env.PICTURE_GROUP || "";
if (ONLY && !GROUPS[ONLY]) { console.error("PICTURE_GROUP must be 1, 2, 3 or 4"); process.exit(1); }
const JUDGED = { root: "#app-content", neighbours: true };
const CODE = /\b[A-Z]{2,}[A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;
const ERROR_PAGE = /This page could not be shown|Page not found|Something went wrong|Application error|Internal Server Error/i;
const short = e => String(e.message || e).split("\n")[0].slice(0, 200);
const slug = x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "page";

/** Takes the picture of the open page and judges it. status: the answer of the server for the page itself. */
async function judge(page, s, name, status = 200) {
  await settle(s, 8000);
  await page.screenshot({ path: path.join(OUT, name + ".png"), fullPage: true });
  const { why, text } = await reasons(page, s, JUDGED);
  const codes = [...new Set(text.match(CODE) || [])];
  if (codes.length) why.push("raw code: " + codes.slice(0, 6).join(", "));
  const heading = (await page.locator("#app-content h1").allInnerTexts().catch(() => [])).join(" ");
  // An error page takes the place of the whole page; an error sentence inside a working page is FOUND.
  const broken = status >= 400 ? `the page answered ${status}` : text.trim().length < 15 ? "the page stays empty" : ERROR_PAGE.test(heading) || (text.length < 400 && ERROR_PAGE.test(text)) ? "an error page is shown" : "";
  if (broken) note(name, "FAILED", [broken, ...why].join("; "));
  else note(name, why.length ? "FOUND" : "PASS", why.join("; "));
}
async function open(page, s, address, name) {
  s.failed.length = 0;
  try {
    const answer = await page.goto(address, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.locator("#app-content").waitFor({ timeout: 20000 });
    await judge(page, s, name, answer ? answer.status() : 200);
  } catch (e) { await page.screenshot({ path: path.join(OUT, name + ".png") }).catch(() => {}); note(name, "FAILED", short(e)); }
}
/** A page of its own for one account. */
async function signedIn(browser, persona) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA", viewport: WIDE });
  const page = await ctx.newPage(), s = hear(page);
  try { await personaSignIn(page, WEB, persona, Blocked); await setShellLanguage(page, "en"); } catch (e) { await ctx.close(); throw e; }
  return { ctx, page, s };
}
/** The pages of the sidebar in its own order: each address once, named by its words. */
async function sidebar(page) {
  const links = page.locator("#app-sidebar nav a[href]");
  await links.first().waitFor({ state: "attached", timeout: 30000 });
  const all = await links.evaluateAll(list => list.map(a => ({ address: a.href.split("#")[0], words: (a.querySelector("span")?.textContent || a.textContent || a.getAttribute("aria-label") || "").trim() })));
  const pages = [], names = new Set();
  for (const { address, words } of all) {
    if (!address.startsWith(WEB + "/workforce") || pages.some(p => p.address === address)) continue;
    let name = slug(words);
    for (let i = 2; names.has(name); i++) name = slug(words) + "-" + i;
    names.add(name); pages.push({ address, name });
  }
  return pages;
}
async function job(browser, name, persona) {
  let on;
  try {
    on = await signedIn(browser, persona);
    const pages = await sidebar(on.page);
    if (!pages.length) throw new Error("the sidebar has no page");
    console.log(`${name}: ${pages.length} pages`);
    // A crashed tab cannot be used again; the next page gets a new one in the same session.
    const view = async (p, size, end) => {
      if (on.crashed) { on.page = await on.ctx.newPage(); on.s = hear(on.page); on.crashed = false; }
      on.page.once("crash", () => { on.crashed = true; });
      await on.page.setViewportSize(size);
      await open(on.page, on.s, p.address, `${name}-${p.name}${end}`);
    };
    for (const p of pages) await view(p, WIDE, "");
    for (const p of pages.slice(0, 3)) await view(p, PHONE, "-390");
  } catch (e) { note(name, "FAILED", short(e)); }
  finally { await on?.ctx.close().catch(() => {}); }
}

/** Triage and vital signs as they are, beside the drawing. An invented patient waits, so that the triage card can be opened. */
async function besideTheDrawing(browser) {
  const compare = "compare-3-nurse-";
  try {
    const nurse = await signedIn(browser, "wardnurse"), reception = await signedIn(browser, "registrar"), { page, s } = nurse;
    await arrivePatient(page, reception.page, { given: "Compara", born: "1979-05-14", sex: "female" });
    await reception.ctx.close();
    for (const [end, size] of [["", WIDE], ["-390", PHONE]]) {
      await page.setViewportSize(size);
      await open(page, s, WEB + "/workforce/triage/triage-queue", compare + "platform-triage-list" + end);
      try {
        await page.locator("[data-nurse-triage-list] tr[data-case-id]").filter({ hasText: "Compara" }).locator("[data-nurse-triage-start]").first().click({ timeout: 20000 });
        await page.locator('[data-nurse-triage="form"]').waitFor({ timeout: 20000 });
        await judge(page, s, compare + "platform-triage-card" + end);
      } catch (e) { note(compare + "platform-triage-card" + end, "FAILED", short(e)); }
      await open(page, s, WEB + "/workforce/nurse?view=vitals", compare + "platform-vital-signs" + end);
    }
    await nurse.ctx.close();
  } catch (e) { note(compare + "platform", "FAILED", short(e)); }
  // The drawing is one file with invented people of its own.
  const ctx = await browser.newContext({ locale: "en-CA", viewport: WIDE }), page = await ctx.newPage();
  try {
    for (const [end, size] of [["", WIDE], ["-390", PHONE]]) {
      await page.setViewportSize(size);
      await page.goto(pathToFileURL(path.resolve(__dirname, "../docs/drawings/3-nurse.html")).href, { waitUntil: "load" });
      for (const [sheet, list, card] of [["Patient queue", "triage-list", "triage-card"], ["Vital signs", "vital-signs", "vital-signs-card"]]) {
        await page.evaluate(p => window.go(p), sheet);
        await page.screenshot({ path: path.join(OUT, `${compare}drawing-${list}${end}.png`), fullPage: true });
        await page.locator("#app .page").getByRole("button", { name: sheet === "Vital signs" ? "Record" : "Triage", exact: true }).first().click({ timeout: 10000 });
        await page.screenshot({ path: path.join(OUT, `${compare}drawing-${card}${end}.png`), fullPage: true });
      }
    }
    note(compare + "drawing", "PASS", "pictures of the drawing for comparison by eye");
  } catch (e) { note(compare + "drawing", "FOUND", "the drawing could not be photographed: " + short(e)); }
  await ctx.close();
}

(async () => {
  const browser = await launch(chromium);
  for (const [group, jobs] of Object.entries(GROUPS)) {
    if (ONLY && ONLY !== group) continue;
    // The report is written after every job: a run that is stopped keeps what it found.
    for (const [name, persona] of Object.entries(jobs)) { await job(browser, name, persona); write(); }
    if (group === "4") { await besideTheDrawing(browser); write(); }
  }
  console.log("\n" + write());
  await browser.close();
  process.exit(count("FAILED") || !results.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
