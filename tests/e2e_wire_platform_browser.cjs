#!/usr/bin/env node
const { screenEvidenceName } = require("./helpers/screen-evidence-name.cjs");
// SYNTHETIC-DATA ONLY: real-browser journeys for M28, M32 and M38 against deploy/synthetic (compose.yaml + compose.e2e.yaml with MEDICURIA_E2E_BFF_BACKENDS=1).
// Each journey signs in as a persona holding only the permissions that screen needs, navigates through its workspace and task links, saves, reloads and checks the record is still shown.
// No acceptance, clinical or security claim is made. Exit code is non-zero if any journey fails.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT (13443), MEDICURIA_SYNTHETIC_OIDC_PORT (13444), E2E_OUT
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");

const WEB_PORT = process.env.MEDICURIA_SYNTHETIC_WEB_PORT || "13443";
const OIDC_PORT = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";
const WEB = `https://web-synthetic.test:${WEB_PORT}`;
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.env.E2E_OUT || path.join(process.cwd(), "e2e-wire-platform-results");
const token = crypto.randomBytes(4).toString("hex");

async function signIn(page, persona) {
  await personaSignIn(page, WEB, persona, Error);
  await page.goto(WEB + "/workforce", { waitUntil: "domcontentloaded" });
}
async function followWorkspaceLink(page, scope, route) {
  const link = scope.locator(`a[href="${route}"]`).first();
  await link.waitFor({ state: "attached", timeout: 20000 });
  const disclosure = link.locator("xpath=ancestor::details[not(@open)][1]");
  if (await disclosure.count()) await disclosure.locator(":scope > summary").click();
  await Promise.all([
    page.waitForURL(u => u.origin === WEB && u.pathname === route, { timeout: 30000 }),
    link.click(),
  ]);
}
// The drawn shell (owner 2026-12-19) no longer lists these entry screens as links inside #app-content, so the journey opens the entry screen by its
// staff URL, then follows the task link from the page or the drawn sidebar when one is shown, else opens the task URL directly. Server permissions still apply.
async function openDirect(page, route) {
  const res = await page.goto(WEB + route, { waitUntil: "domcontentloaded" });
  if (new URL(page.url()).pathname !== route) throw new Error(`opening ${route} landed on ${new URL(page.url()).pathname}`);
  if (res && res.status() >= 400) throw new Error(`opening ${route} answered ${res.status()}`);
}
async function fromWorkspace(page, entry, task) {
  await openDirect(page, entry);
  if (task === entry) return;
  const link = page.locator(`a[href="${task}"]:visible`).first();
  if (await link.count()) {
    await Promise.all([page.waitForURL(u => u.origin === WEB && u.pathname === task, { timeout: 30000 }), link.click()]);
  } else await openDirect(page, task);
}
// The administration pages keep their working forms behind "Other forms"; once opened they stay open over a reload (?forms=open).
async function openOtherForms(page) {
  await page.getByRole("button", { name: "Other forms", exact: true }).click();
  await page.locator("#older-forms").waitFor({ timeout: 20000 });
}
async function savedAfterReload(page, text) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText(text, { exact: false }).first().waitFor({ timeout: 20000 });
}

const journeys = [
 ["M28-S04 report definition", "reportdesigner", async page => {
  const key = "synthetic.report_" + token;
  await fromWorkspace(page, "/workforce/analytics/hospital-operations-dashboard", "/workforce/analytics/report-catalogue-and-execution");
  await page.locator("#gv-rk").fill(key);
  await page.locator("#gv-re").fill("Synthetic report " + token);
  await page.locator("#gv-rf").fill("Rapport synthétique " + token);
  await page.locator("#gv-rm").fill("synthetic.metric");
  await page.locator("#gv-rd").fill("31");
  await page.locator("#gv-rp").fill("m28:report_read");
  await page.getByRole("button", { name: "Propose report" }).click();
  await page.getByText("Draft recorded.").waitFor({ timeout: 20000 });
  await savedAfterReload(page, key);
 }],
 ["M32-S02 consent directive", "jobprivacyandauditofficer", async page => {
  await fromWorkspace(page, "/workforce/privacy/consent-and-privacy-overview", "/workforce/privacy/consent-directive-capture", true);
  await openOtherForms(page);
  // The form of a new directive opens in front of the list, from its button in the page head.
  await page.locator("#older-forms [data-open-create]").click();
  const picker = page.locator("#m32-directive-subject"), form = page.locator("form").filter({ has: picker });
  // The patient is chosen by name from the hospital's own list; purpose, recipient and operation are written in plain words.
  const patient = picker.locator('option:not([value=""])').first();
  await patient.waitFor({ state: "attached", timeout: 30000 });
  const subject = await patient.getAttribute("value"), evidence = "SYNTHETIC-EVIDENCE-" + token;
  await picker.selectOption(subject);
  await form.getByLabel("Purpose").fill("Care");
  await form.getByLabel("Recipient").fill("Hospital");
  await form.getByLabel("Operation").fill("Read");
  await form.getByLabel("Effective from").fill("01/01/2026 08:00");
  await form.getByLabel("Expires at").fill("01/01/2030 08:00");
  await form.getByLabel("Evidence reference").fill(evidence);
  await form.getByLabel("Interpreter reference (when used)").fill("SYNTHETIC-INTERPRETER-" + token);
  await form.getByLabel("Withdrawal information reference").fill("SYNTHETIC-WITHDRAWAL-" + token);
  const saved = page.waitForResponse(r => r.url().includes("/directives") && r.request().method() === "POST", { timeout: 20000 });
  await form.getByRole("button", { name: "Submit", exact: true }).click();
  const res = await saved;
  if (!res.ok()) throw new Error("save refused: " + res.status() + " " + await res.text());
  const id = (await res.json()).id;
  // The save triggers its own list refresh. Finish it before the new document loads.
  const drafts = page.locator("#older-forms").getByRole("row").filter({ hasText: "Draft" }).filter({ hasText: "01/01/2030" });
  await drafts.first().waitFor({ timeout: 20000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await drafts.first().waitFor({ timeout: 20000 });
  const rows = await page.evaluate(async () => {
    const response = await fetch("/api/privacy/proxy/directives?limit=50", {
      credentials: "same-origin", cache: "no-store", headers: {Accept: "application/json"}
    });
    if (!response.ok) throw new Error("Post-reload directive list returned " + response.status);
    return response.json();
  });
  const persisted = rows.find(row => row.id === id);
  if (persisted?.subject_ref !== subject || persisted.status !== "DRAFT") throw new Error("Created directive was absent or changed after reload.");
  // The list shows no internal number and puts the newest last: its details carry the reference written above.
  await drafts.last().getByRole("button").first().click();
  await page.getByText(evidence, { exact: true }).waitFor({ timeout: 20000 });
 }],
 ["M38-S01 offline contract", "contractauthor", async page => {
  const operation = "synthetic.op_" + token;
  await fromWorkspace(page, "/workforce/offline/offline-synchronization-status", "/workforce/offline/offline-synchronization-status", true);
  await openOtherForms(page);
  // The form of a new contract opens in front of the list from the button in the head of the contracts.
  await page.locator('[data-head-action="propose-contract"]').click();
  const form = page.locator("dialog[open]");
  await form.locator("#ad-op").fill(operation);
  await form.locator("#ad-rt").fill("note");
  await form.locator("#ad-dm").fill("synthetic-domain");
  await form.locator("#ad-ag").fill("60");
  await form.getByRole("button", { name: "Propose contract" }).click();
  await page.getByText("Contract draft recorded.").waitFor({ timeout: 20000 });
  // The list writes the operation in words: "synthetic.op_1a2b" reads "Synthetic op 1a2b".
  await savedAfterReload(page, "Synthetic op " + token);
 }],
];

(async () => {
 fs.mkdirSync(OUT, { recursive: true });
 const browser = await chromium.launch({ headless: true, executablePath: CHROME,
  args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC_PORT}`, "--no-sandbox"] });
 let failed = 0;
 for (const [name, persona, run] of journeys) {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA" });
  const page = await ctx.newPage();
  try { await signIn(page, persona); await run(page); console.log(`PASS ${name}`); }
  catch (e) {
   failed++; console.log(`FAIL ${name} at ${new URL(page.url()).pathname}: ${String(e.message).slice(0, 400)}`);
   await page.screenshot({ path: path.join(OUT, screenEvidenceName(name.split(" ")[0] + ".png")), fullPage: true }).catch(() => {});
  }
  await ctx.close();
 }
 await browser.close();
 process.exit(failed ? 1 : 0);
})();
