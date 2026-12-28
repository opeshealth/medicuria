"use strict";
// SYNTHETIC-DATA ONLY. The record journey of one operations module (M21, M22, M23) on the workbench its catalogue screens still open
// (apps/web/components/OperationsWorkbench.tsx): create a record on the screen, read it back from the service, reload, open it from the
// list, close it and stand on the same screen. Used as `extra` by the navigation runners over tests/helpers/drawn-module-nav.cjs.
// Nothing is bypassed: a refusal by the service is BLOCKED or BROKEN, never PASS. Only synthetic titles and statuses are logged.
const shellControls = require("./shell-controls.cjs");

/**
 * cfg: { module, persona, create: {screenId: recordType}, prepare?: {recordType: async panel => {}},
 *   after?: {screenId: async tools => {}} (runs with the created record open), blocked: {screenId: why no journey can run} }
 */
function recordJourneys(cfg) {
  return async ({ browser, check, Blocked, NotVerified, WEB, signIn }) => {
    const items = `/api/operations/proxy/${cfg.module}/items`;
    const catalog = require("../../apps/web/lib/app-shell/catalog.json");
    const screens = catalog.groups.flatMap(g => g.modules).find(m => m.id === cfg.module).screens;
    async function readBack(page) {
      const r = await page.evaluate(async u => { const x = await fetch(u, { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" }); return { status: x.status, body: x.ok ? await x.json() : null }; }, items + "?limit=50");
      if (r.status !== 200) throw new Error(`readback GET answered ${r.status}`);
      return Array.isArray(r.body) ? r.body : r.body.items || [];
    }
    async function openScreen(page, screen) {
      const route = screen.route.split("#")[0];
      await page.goto(WEB + route, { waitUntil: "domcontentloaded" });
      const bench = page.locator(`section[data-module-id="${cfg.module}"][data-screen-id="${screen.id}"]`);
      await bench.waitFor({ timeout: 20000 }).catch(() => { throw new Error(`the workbench of ${screen.id} is not on the page (${new URL(page.url()).pathname})`); });
      await bench.locator("h1#workbench-heading").waitFor({ timeout: 10000 });
      return bench;
    }
    async function openRecord(page, title) {
      const row = page.locator("section[aria-label] button[aria-pressed]", { hasText: title }).first();
      await row.waitFor({ timeout: 20000 }).catch(() => { throw new Error("the saved record is not in the list after a reload"); });
      await row.click();
      const heading = page.locator("dialog[open] #record-detail-heading");
      await heading.waitFor({ state: "attached", timeout: 15000 });
      if (((await heading.textContent()) || "").trim() !== title) throw new Error("the opened detail is not the chosen record");
    }
    async function closeRecord(page, screen) {
      await page.locator("dialog[open]").getByRole("button", { name: /^(Close detail|Fermer le détail)$/ }).first().click();
      await page.locator("#record-detail-heading").waitFor({ state: "detached", timeout: 10000 });
      if (new URL(page.url()).pathname !== screen.route.split("#")[0]) throw new Error("closing the record left the screen");
    }
    const shared = {};
    for (const lang of ["en", "fr"]) for (const screen of screens) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang === "fr" ? "fr-FR" : "en-CA" });
      const page = await ctx.newPage();
      await check(screen.id, lang, "worklist>record>save>return", async () => {
        await signIn(page, cfg.persona);
        await shellControls.setShellLang(page, lang);
        await openScreen(page, screen);
        const tools = { page, screen, lang, shared, openRecord, closeRecord, readBack, Blocked, NotVerified };
        const type = cfg.create[screen.id];
        if (!type) {
          if (cfg.alone?.[screen.id]) await cfg.alone[screen.id](tools);
          throw new Blocked(cfg.blocked[screen.id]);
        }
        const title = `SYNTHETIC-DEMO nav ${screen.id} ${lang} ${Date.now()}`;
        const panel = page.locator('section[aria-labelledby="create-record-heading"]');
        // The create form opens in front, from the "Create a record" button of the page head.
        const openCreate = page.locator("[data-open-create]");
        await openCreate.waitFor({ timeout: 20000 }).catch(() => { throw new Error("the create form is not offered on this screen"); });
        await openCreate.click();
        await panel.waitFor({ timeout: 20000 }).catch(() => { throw new Error("the create form did not open from the page head"); });
        await panel.locator("select").first().selectOption(type);
        await panel.locator('input[name="title"]').fill(title);
        if (cfg.prepare?.[type]) await cfg.prepare[type](panel);
        const answer = page.waitForResponse(r => new URL(r.url()).pathname === items && r.request().method() === "POST", { timeout: 20000 });
        answer.catch(() => {});
        await panel.locator('button[type="submit"]').click();
        const res = await answer;
        if (res.status() === 403) throw new Blocked(`the service refused the create (403) to ${cfg.persona}`);
        if (res.status() >= 300) throw new Error(`create POST answered ${res.status()}`);
        const created = await res.json();
        const row = (await readBack(page)).find(r => r.id === created.id);
        if (!row || row.fields.title !== title || row.recordType !== type) throw new Error("the record was not read back with its title and type");
        await openScreen(page, screen);
        await openRecord(page, title);
        if (cfg.after?.[screen.id]) await cfg.after[screen.id]({ ...tools, created: row, title });
        await closeRecord(page, screen);
      });
      await ctx.close();
    }
  };
}
module.exports = { recordJourneys };
