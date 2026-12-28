#!/usr/bin/env node
// SYNTHETIC-DATA ONLY. The address bar never shows the internal number of a record (apps/web/lib/patient-context/plain-address.ts), and the page still
// shows the RIGHT record. Proved on the triage card, a staff file and an invoice, with two people each: open from the list, refresh, Back and Forward,
// two tabs, lock and unlock, a full old link, a plain address without its record, and the print. Every step reads the name on the screen again: the name
// of the other person where this one belongs is WRONG RECORD, the failure this test exists for.
// Exits 1 unless every step is PASS. NOT PROVEN is no pass. No clinical, security, legal or production acceptance is implied.
// Env: PLAYWRIGHT_CORE_PATH, CHROME_PATH, MEDICURIA_SYNTHETIC_WEB_PORT, MEDICURIA_SYNTHETIC_OIDC_PORT, DEMO_WEB_ORIGIN, E2E_OUT
"use strict";
const path = require("node:path"), { execFileSync } = require("node:child_process"), { randomUUID, randomInt } = require("node:crypto");
const { personaSignIn } = require("./helpers/persona-sign-in.cjs");
const { signInWithOwnPin } = require("./helpers/staff-own-pin.cjs");
const { arrivePatient } = require("./helpers/arrive-patient.cjs");
const { setShellLanguage } = require("./helpers/shell-lang.cjs");
const { WEB_ORIGIN: WEB } = require("./helpers/e2e-env.cjs");
const { LONG, pause, launch, listen, settle, report } = require("./helpers/page-evidence.cjs");
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const OUT = process.env.E2E_OUT || path.resolve(__dirname, "..", "e2e-plain-addresses-results");
class Blocked extends Error {}
class WrongRecord extends Error {}
const { results, note, count, write } = report(OUT, ["PASS", "NOT PROVEN", "WRONG RECORD", "FAILED"]);
const must = (ok, why) => { if (!ok) throw new Error(why); };
const plain = x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const letters = () => Array.from({ length: 5 }, () => "abcdefghijklmnopqrstuvwxyz"[randomInt(26)]).join("");

/** Listeners of each open page, so that every step can wait until its reads are done. */
const heard = new WeakMap();
function hear(page) { heard.set(page, listen(page)); return page; }
const calm = page => settle(heard.get(page), 8000);
const goTo = async (page, address) => {
  const go = () => page.goto(WEB + address, { waitUntil: "domcontentloaded" });
  // The machine changed its network while the page was asked for: that says nothing about the page. Once, and for this error only.
  // Chrome still shows its own error page after the failure, and that would break off a second request sent at once: wait until it stands.
  await go().catch(async e => {
    if (!/net::ERR_NETWORK_CHANGED/.test(String(e.message))) throw e;
    await page.waitForURL(u => u.protocol === "chrome-error:", { waitUntil: "load", timeout: 5000 }).catch(() => {});
    return go();
  });
  await calm(page);
};

/**
 * The three kinds of record. record: the part of the screen that belongs to the open record alone (never the list, where both names stand).
 * row: the line of the list. press: what a person presses to open it. link: the full address as it was written before 23 December.
 */
const KINDS = {
  triage: { who: "wardnurse", list: "/workforce/triage/triage-queue", record: '[data-nurse-triage="form"] [data-nurse-triage-banner]', listed: "[data-nurse-triage-list]",
    link: id => "/workforce/triage/triage-queue?case=" + id,
    async press(page, r) {
      await page.locator("[data-nurse-triage-list] tr[data-case-id]").filter({ hasText: r.name }).locator("[data-nurse-triage-start]").click({ timeout: 30000 });
      // The case is made when the card is opened for the first time.
      const form = page.locator('[data-nurse-triage="form"]');
      await form.waitFor({ timeout: 30000 });
      if (!r.id) r.id = await form.getAttribute("data-case-id");
    },
    // The card has no print button: the open page itself is printed, so the page is read the way the printer gets it.
    async printed(page) {
      await page.emulateMedia({ media: "print" });
      try { await page.pdf({ path: path.join(OUT, "triage-print.pdf"), format: "A4" }).catch(() => {}); return await page.locator("#app-content").innerText(); }
      finally { await page.emulateMedia({ media: null }); }
    } },
  staff: { who: "hrofficer", list: "/workforce/hr/staff", record: ".who360", listed: ".cx-list table", link: id => "/workforce/hr/staff/" + id,
    press: (page, r) => page.locator(`.cx-list a[href="/workforce/hr/staff/${r.id}"]`).first().click({ timeout: 30000 }),
    async printed(page) {
      await page.getByRole("button", { name: "Staff card", exact: true }).first().click();
      // The paper is laid out inside the frame of the one print preview.
      const paper = page.frameLocator("[data-print-preview] iframe").locator(".mp-root");
      await paper.locator(".mp-page").first().waitFor({ timeout: 15000 });
      return paper.innerText();
    } },
  invoice: { who: "billing", list: "/workforce/billing/invoice-review-and-issue", record: '[data-record-kind="invoice"]', listed: ".cx-list", link: id => "/workforce/billing/invoices/" + id,
    async choose(page, r) {
      await page.getByLabel("Search this list").first().fill(r.name);
      // By its number: the same person can have a second bill, still a draft, which cannot be printed.
      await page.locator(`.cx-list tbody tr[data-row="${r.id}"]`).filter({ hasText: r.name }).click({ timeout: 30000 });
      const panel = page.locator("aside.cx-panel");
      await panel.filter({ hasText: r.name }).waitFor({ timeout: 20000 });
      return panel;
    },
    async press(page, r) { await (await this.choose(page, r)).getByRole("link", { name: "Open record" }).click({ timeout: 15000 }); },
    // The invoice is printed from its line in the list; the paper is the stored copy inside the preview.
    async printed(page, r) {
      await goTo(page, this.list);
      await (await this.choose(page, r)).getByRole("button", { name: "Print invoice" }).click();
      const paper = page.frameLocator("[data-print-preview] iframe").locator("body");
      await paper.waitFor({ timeout: 30000 });
      for (let i = 0; i < 50 && !(await paper.innerText()).trim(); i++) await pause(200);
      return paper.innerText();
    } }
};

/** The name in a text: this person, the other one, or nobody. The other person's name always wins, also beside the right one. */
function whose(text, r, other) {
  const t = plain(text);
  if (t.includes(plain(other.name))) throw new WrongRecord(`the screen shows ${other.name} where ${r.name} belongs`);
  return t.includes(plain(r.name));
}
/** The open record is this person's: at once, and still a second later. A moment of the other person's record is caught too. */
async function shows(page, kind, r, other) {
  const at = page.locator(kind.record).first(), stop = Date.now() + 40000;
  let right = 0;
  while (Date.now() < stop) {
    const text = await at.innerText({ timeout: 500 }).catch(() => "");
    if (whose(text, r, other)) { right ||= Date.now(); if (Date.now() - right > 1500) break; } else right = 0;
    await pause(100);
  }
  must(right, `the record of ${r.name} is not on the screen (at ${new URL(page.url()).pathname})`);
  // Back shows the full address for at most a second and a half while the router reads it.
  for (let i = 0; i < 30 && LONG.test(decodeURIComponent(page.url())); i++) await pause(100);
  must(!LONG.test(decodeURIComponent(page.url())), "the address shows an internal number");
}
const openFromList = async (page, kind, r) => { await goTo(page, kind.list); await kind.press(page, r); await calm(page); };
/** Leaves for another page by the sidebar, the way a person does; the browser keeps the step. */
async function leave(page, kind) {
  const here = new URL(page.url()).pathname, links = page.locator("#app-sidebar nav a[href]");
  const to = await links.evaluateAll((all, [now, list]) => all.findIndex(a => { const p = new URL(a.href).pathname; return a.getClientRects().length && p.startsWith("/workforce") && p !== now && p !== list; }), [here, kind.list]);
  must(to >= 0, "the sidebar has no other page");
  await links.nth(to).click();
  for (let i = 0; i < 150 && new URL(page.url()).pathname === here; i++) await pause(100);
  must(new URL(page.url()).pathname !== here, "the sidebar link did not leave the record");
  await calm(page);
}
/** Back or Forward until a record stands on the screen: that record must be this person's. Steps without a record are the list and the page between. */
async function step(page, way, kind, r, other) {
  for (let i = 0; i < 5; i++) {
    await page[way]({ waitUntil: "commit", timeout: 15000 }).catch(() => null);
    await calm(page);
    for (let t = 0; t < 30; t++) {
      if (await page.locator(kind.record).first().isVisible().catch(() => false)) return shows(page, kind, r, other);
      if (t > 10 && await page.locator(kind.listed).first().isVisible().catch(() => false)) break;
      await pause(200);
    }
  }
  throw new Error(`no record came back with ${way === "goBack" ? "Back" : "Forward"}`);
}
async function lock(page) {
  // The cover goes up before the server answers. A refresh in between leaves a session the server has locked and the browser does not hold: the sign-in page.
  const [held] = await Promise.all([page.waitForResponse(r => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/auth/screen-lock") && /"lock"/.test(r.request().postData() || ""), { timeout: 20000 }),
    page.locator("[data-shell-lock]").first().click()]);
  must(held.ok(), `the server did not lock the screen: ${held.status()}`);
  await page.locator("dialog[data-screen-lock][open]").waitFor({ timeout: 20000 });
}
async function unlock(page, pin) {
  await page.locator("#screen-lock-pin").fill(pin);
  await page.locator("[data-screen-unlock]").click();
  await page.locator("dialog[data-screen-lock][open]").waitFor({ state: "detached", timeout: 30000 }).catch(() => { throw new Error("the right PIN did not open the screen"); });
  await calm(page);
}
/** Each step starts on its own: a screen left locked or signed out by the step before is opened again. */
async function startStep(page, kind, pin) {
  await page.bringToFront();
  await goTo(page, kind.list);
  if (await page.locator("dialog[data-screen-lock][open]").count()) await unlock(page, pin);
  if (new URL(page.url()).pathname === "/login") await signInWithOwnPin(page, WEB, kind.who, Blocked);
}

/** One step: its result, and a picture of the page it ended on. */
async function prove(what, page, fn) {
  try { await fn(); note(what, "PASS"); return true; }
  catch (e) { note(what, e instanceof WrongRecord ? "WRONG RECORD" : e instanceof Blocked ? "NOT PROVEN" : "FAILED", String(e.message || e).split("\n")[0].slice(0, 220)); return false; }
  finally { if (page && !page.isClosed()) await page.screenshot({ path: path.join(OUT, what.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".png") }).catch(() => {}); }
}
async function newContext(browser) { return browser.newContext({ ignoreHTTPSErrors: true, locale: "en-CA", viewport: { width: 1440, height: 900 } }); }

/** All steps of one kind of record, with two people a and b. */
async function journey(browser, name, people) {
  const kind = KINDS[name], ctx = await newContext(browser), page = hear(await ctx.newPage());
  let pin = "", ready = false;
  await prove(`${name}: sign in and find two records`, page, async () => {
    pin = await signInWithOwnPin(page, WEB, kind.who, Blocked);
    await setShellLanguage(page, "en");
    people = await people(page);
    must(people.length === 2 && plain(people[0].name) !== plain(people[1].name), "two records with different names are needed");
    ready = true;
  });
  const steps = ["open from the list, plain address", "refresh keeps the record", "Back shows the right record", "Forward shows the right record", "two tabs never mix",
    "locked, refreshed and unlocked, the same record", "a full old link opens the record", "a plain address alone opens no record", "the print is of the right record"];
  if (!ready) { for (const s of steps) note(`${name}: ${s}`, "NOT PROVEN", "no two records to open"); await ctx.close(); return people; }
  const [a, b] = people, go = (i, on, fn) => prove(`${name}: ${steps[i]}`, on, async () => { await startStep(on, kind, pin); await fn(); });
  /** A triage case gets its number only when the card is opened for the first time. */
  const known = async on => { for (const r of [a, b]) if (!r.id) await openFromList(on, kind, r); must(a.id && b.id, "the number of a record is not known"); };
  await go(0, page, async () => { for (const [r, o] of [[b, a], [a, b]]) { await openFromList(page, kind, r); await shows(page, kind, r, o); } });
  await go(1, page, async () => { await openFromList(page, kind, a); await shows(page, kind, a, b); await page.reload({ waitUntil: "domcontentloaded" }); await calm(page); await shows(page, kind, a, b); });
  // History: a, another page, then b. Back must end on a and Forward on b.
  await go(2, page, async () => {
    await openFromList(page, kind, a); await shows(page, kind, a, b);
    await leave(page, kind);
    await openFromList(page, kind, b); await shows(page, kind, b, a);
    // The first step leaves b, so that b itself is not taken for the record that came back.
    await leaveBack(page, kind);
    await step(page, "goBack", kind, a, b);
  });
  await go(3, page, async () => {
    await openFromList(page, kind, a); await shows(page, kind, a, b);
    await leave(page, kind);
    await openFromList(page, kind, b); await shows(page, kind, b, a);
    await leaveBack(page, kind); await step(page, "goBack", kind, a, b);
    await leaveBack(page, kind, "goForward"); await step(page, "goForward", kind, b, a);
  });

  const second = hear(await ctx.newPage());
  await go(4, second, async () => {
    await openFromList(page, kind, a); await openFromList(second, kind, b);
    for (const p of [page, second]) { await p.bringToFront(); await p.reload({ waitUntil: "domcontentloaded" }); await calm(p); }
    await shows(page, kind, a, b); await shows(second, kind, b, a);
    // Leaving in one tab and coming back does not touch the other.
    await leave(second, kind); await step(second, "goBack", kind, b, a); await shows(page, kind, a, b);
  });
  await go(5, page, async () => {
    if (!pin) throw new Blocked("no PIN of this account is known");
    await openFromList(second, kind, b); await shows(second, kind, b, a);
    await page.bringToFront(); await openFromList(page, kind, a); await shows(page, kind, a, b);
    await lock(page); await unlock(page, pin); await shows(page, kind, a, b);
    await lock(page);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.locator("dialog[data-screen-lock][open]").waitFor({ timeout: 20000 });
    must(!await page.locator(kind.record).count(), "the record is still in the page behind the lock after a refresh");
    await unlock(page, pin); await shows(page, kind, a, b);
    // The other tab was locked with it and must come back with its own record.
    await second.bringToFront();
    await second.locator("dialog[data-screen-lock][open]").waitFor({ state: "detached", timeout: 20000 }).catch(() => { throw new Error("the other tab stayed locked"); });
    await shows(second, kind, b, a);
  });
  await second.close();

  // The old link is written from the number itself, not taken from what the page kept.
  const third = hear(await ctx.newPage());
  await go(6, third, async () => { await known(third); for (const [r, o] of [[a, b], [b, a]]) { await goTo(third, kind.link(r.id)); await shows(third, kind, r, o); } });
  await third.close();
  let fourth = hear(await ctx.newPage());
  await go(7, fourth, async () => {
    // The address as the bar shows it, typed in another tab.
    await openFromList(fourth, kind, a); await shows(fourth, kind, a, b);
    const at = new URL(fourth.url()), bare = at.pathname + at.search;
    must(bare !== kind.list, "the record has the address of its list");
    await fourth.close(); fourth = hear(await ctx.newPage());
    await goTo(fourth, bare); await pause(1500);
    // The page may stand there and say that no record is open ([data-record-none]); a name in it, or anything else, is an opened record.
    const opened = fourth.locator(kind.record).filter({ hasText: /\S/ });
    for (const text of await opened.allInnerTexts()) { whose(text, a, b); must(!plain(text).includes(plain(a.name)), `the record of ${a.name} opened without being chosen`); }
    must(!await opened.filter({ hasNot: fourth.locator("[data-record-none]") }).count(), "a record opened without being chosen");
  });
  await fourth.close();
  await go(8, page, async () => {
    await page.bringToFront();
    for (const [r, o] of [[a, b], [b, a]]) {
      await openFromList(page, kind, r); await shows(page, kind, r, o);
      must(whose(await kind.printed(page, r), r, o), `the paper does not carry the name ${r.name}`);
    }
  });
  await ctx.close();
  return people;
}
/** One step away from the open record, until that record is gone from the screen. */
async function leaveBack(page, kind, way = "goBack") {
  await page[way]({ waitUntil: "commit", timeout: 15000 }).catch(() => null);
  await page.locator(kind.record).first().waitFor({ state: "hidden", timeout: 15000 }).catch(() => { throw new Error("one step did not leave the open record"); });
  await calm(page);
}

/** Two invented patients, sent to triage by reception. */
async function patients(browser) {
  const open = async who => { const page = await (await newContext(browser)).newPage(); await personaSignIn(page, WEB, who, Blocked); return page; };
  const nurse = await open("wardnurse"), reception = await open("registrar"), made = [];
  for (const p of [{ given: "Alima" + letters(), born: "1988-03-20", sex: "female" }, { given: "Bertin" + letters(), born: "1961-11-02", sex: "male" }]) made.push(await arrivePatient(nurse, reception, p));
  await nurse.context().close(); await reception.context().close();
  return made;
}
/** One invoice for each of the two patients, made by the stack's own script through the billing routes. */
function invoices(made) {
  const visits = made.map(p => ({ ...p, visit: p.id || randomUUID() }));
  let said;
  const env = { ...process.env, VISITS: visits.map(v => v.patientId + ":" + v.visit).join(",") };
  // The script ends with 1 when any of its set-up lines failed; what counts is whether both invoices are there.
  try { said = execFileSync(process.execPath, ["deploy/synthetic/e2e/seed-demo-registration-payments.mjs"], { cwd: path.resolve(__dirname, ".."), encoding: "utf8", env, timeout: 300000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { said = String(e.stdout || ""); }
  return visits.map(v => {
    const line = said.split("\n").find(l => l.includes("visit " + v.visit + ":")) || "", id = (line.match(/invoice ([0-9a-f-]{36})/) || [])[1];
    must(id, "no invoice was made: " + line.slice(0, 160));
    return { id, name: v.name };
  });
}
/** Two people of the staff register, as the list itself gives them. */
async function staff(page) {
  await goTo(page, KINDS.staff.list);
  const rows = page.locator('.cx-list tbody tr:has(a[href^="/workforce/hr/staff/"])');
  await rows.first().waitFor({ timeout: 30000 });
  const all = await rows.evaluateAll(list => list.map(tr => ({ id: tr.querySelector('a[href^="/workforce/hr/staff/"]').getAttribute("href").split("/").pop(), name: tr.querySelector(".cx-who .lnk,.cx-who b")?.textContent.trim() || "" })));
  const first = all.find(p => p.name), other = first && all.find(p => p.name && !plain(p.name).includes(plain(first.name)) && !plain(first.name).includes(plain(p.name)));
  return [first, other].filter(Boolean);
}

(async () => {
  const browser = await launch(chromium);
  try {
    let made = [];
    await prove("two invented patients are sent to triage", null, async () => { made = await patients(browser); });
    await journey(browser, "triage", async () => made);
    await journey(browser, "staff", staff);
    let bills = [];
    await prove("each patient has an invoice", null, async () => { must(made.length === 2, "there are no patients"); bills = invoices(made); });
    await journey(browser, "invoice", async () => bills);
  } catch (e) { note("the test itself", "FAILED", String(e).split("\n")[0].slice(0, 220)); }
  console.log("\n" + write());
  await browser.close();
  process.exit(results.length && count("PASS") === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
