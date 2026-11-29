import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.OPERATIONS_REPO_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = process.env.OPERATIONS_SOURCE || path.join(root, "apps/web/components/OperationsWorkbench.tsx");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const temporary = await mkdtemp(path.join(tmpdir(), "synqoria-record-write-fixture-"));
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CELL = "33333333-3333-4333-8333-333333333333";
const FACILITY = "44444444-4444-4444-8444-444444444444";
const ACTOR = "55555555-5555-4555-8555-555555555555";
const CREATED = "66666666-6666-4666-8666-666666666666";
const clone = value => JSON.parse(JSON.stringify(value));
const deferred = () => {
  let resolve;
  return { promise: new Promise(done => { resolve = done; }), resolve: () => resolve() };
};
let browser;
let state;
let groups = 0;
const errors = [];

function resetStore() {
  state = {
    items: [A, B].map((id, index) => ({
      id, cell: CELL, facility: FACILITY, module: "M22", recordType: "STOCK_ITEM",
      status: "QUARANTINED", version: 51, createdBy: A, lastActor: ACTOR,
      fields: { title: index ? "SYNTHETIC B" : "SYNTHETIC A", sku: index ? "SKU_B" : "SKU_A", stockClass: "GENERAL_SUPPLIES", unit: "UNIT" }
    })),
    balances: new Map([[A, [{ lot: "LOT", bin: "BIN", onHand: 10, reserved: 0, available: 10, version: 41 }]], [B, []]]),
    commands: new Map(), posts: [], commits: 0, createCommits: 0,
    mode: "ok", failCatalog: 0, hold: null
  };
}
function receiptMutation(kind, receipt, request) {
  switch (state.mode) {
    case "missing": return {};
    case "wrong-id": return { ...receipt, id: B };
    case "wrong-scope": return { ...receipt, facility: CELL };
    case "wrong-version": return { ...receipt, version: receipt.version + 1 };
    case "wrong-fields": return { ...receipt, fields: { ...receipt.fields, sku: "NOT_SUBMITTED" } };
    case "wrong-lot": return { ...receipt, lot: "OTHER_LOT" };
    case "invalid-available": return { ...receipt, available: receipt.onHand + 1 };
    case "wrong-balance-version": return { ...receipt, version: request.expectedVersion + 1 };
    default: return receipt;
  }
}
async function answer(route, status, body) {
  await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}
async function api(route) {
  const request = route.request();
  const url = new URL(request.url());
  const relative = url.pathname.replace("/api/operations/proxy/", "");
  if (request.method() === "GET") {
    if (relative === "catalog") {
      if(state.readHold){const gate=state.readHold;gate.started.resolve();await gate.release.promise;}
      if(state.failAuth){state.failAuth=false;return answer(route,401,{error:"session_expired"});}
      if (state.failCatalog > 0) {
        state.failCatalog--;
        return answer(route, 503, { error: "synthetic_refresh_unavailable" });
      }
      return answer(route, 200, [
        { id: "M22", steps: [{ from: "QUARANTINED", action: "RELEASE", to: "AVAILABLE", permission: "m22:release", makerChecker: true, evidence: "stock_qc" }] },
        { id: "M29", steps: [] }
      ]);
    }
    if (relative === "M22/items") return answer(route, 200, state.items);
    if (relative === "M29/items") return answer(route, 200, []);
    const id = relative.split("/")[2];
    const item = state.items.find(value => value.id === id);
    if (relative.endsWith("/details")) return answer(route, 200, { module: "M22", itemId: id, aggregateVersion: item?.version, rows: [] });
    if (relative.endsWith("/balances")) return answer(route, 200, state.balances.get(id) || []);
    if (/^M22\/items\/[^/]+$/.test(relative)) {
      if (state.mode === "readback-wrong-id") return answer(route, 200, { ...item, id: B });
      if (state.mode === "readback-outage") return answer(route, 503, { error: "synthetic_readback_unavailable" });
      return answer(route, 200, item);
    }
    return answer(route, 403, { error: "synthetic_auxiliary_not_authorized" });
  }
  assert.equal(request.method(), "POST");
  const body = request.postDataJSON();
  state.posts.push({ path: relative, body: clone(body) });
  const gate = state.hold;
  if (gate) {
    gate.started.resolve();
    await gate.release.promise;
  }
  if (state.mode === "unauthorized") return answer(route,401,{error:"session_expired"});
  if (state.mode === "denied") return answer(route, 403, { error: "capability_denied" });
  const id = relative === "M22/items" ? CREATED : relative.split("/")[2];
  const kind = relative === "M22/items" ? "create" : relative.endsWith("/transitions") ? "transition" : "stock";
  const fingerprint = JSON.stringify({ path: relative, body: { ...body, commandId: undefined } });
  const prior = state.commands.get(body.commandId);
  let item = state.items.find(value => value.id === id);
  let receipt;
  if (prior) {
    if (prior.fingerprint !== fingerprint) return answer(route, 409, { error: "idempotency_collision" });
    const expected = kind === "create" ? 1 : body.expectedVersion + 1;
    if (item.version !== expected) return answer(route, 409, { error: "idempotency_result_superseded" });
    receipt = kind === "stock" ? state.balances.get(id).find(value => value.lot === body.lot && value.bin === body.bin) : item;
  } else if (kind === "create") {
    item = { ...clone(state.items[0]), id, version: 1, status: "QUARANTINED", recordType: body.recordType, fields: body.fields };
    state.items.push(item);
    state.createCommits++;
    receipt = item;
    state.commands.set(body.commandId, { fingerprint });
  } else {
    if (kind === "transition" && item.status !== "QUARANTINED") return answer(route, 403, { error: "transition_denied" });
    if (item.version !== body.expectedVersion) return answer(route, 409, { error: "stale_version" });
    if (kind === "transition") {
      item.status = "AVAILABLE";
      item.fields = { ...item.fields, ...body.fields };
      receipt = item;
    } else {
      assert.equal(body.movement, "RECEIVE");
      const rows = state.balances.get(id);
      let balance = rows.find(value => value.lot === body.lot && value.bin === body.bin);
      if (!balance) {
        balance = { lot: body.lot, bin: body.bin, onHand: 0, reserved: 0, available: 0, version: 1 };
        rows.push(balance);
      }
      balance.onHand += body.quantity;
      balance.available = balance.onHand - balance.reserved;
      balance.version++;
      receipt = balance;
    }
    item.version++;
    item.lastActor = ACTOR;
    state.commits++;
    state.commands.set(body.commandId, { fingerprint });
  }
  if (state.mode === "lost") return route.abort("failed");
  if (state.mode === "refresh-outage") state.failCatalog = 1;
  if (state.mode === "refresh-unauthorized") state.failAuth = true;
  await answer(route, 200, receiptMutation(kind, clone(receipt), body));
}

try {
  const loader = path.join(temporary, "loader.cjs");
  await writeFile(loader, `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
  const css = path.join(temporary, "css.cjs");
  await writeFile(css, 'module.exports=function(){return "export default new Proxy({},{get:(_,key)=>String(key)});";};');
  const component = path.join(temporary, "OperationsWorkbench.tsx");
  const originalBase = path.join(root, "apps/web/components");
  const text = (await readFile(source, "utf8")).replace(/(from\s*["'])(\.[^"']+)(["'])/g, (_, start, relative, end) => start + path.resolve(originalBase, relative).replaceAll("\\", "/") + end);
  await writeFile(component, text);
  const link = path.join(temporary, "link.tsx");
  await writeFile(link, 'import React from "react";export default function Link({children,href,onClick,...props}){return <a {...props} href={href} onClick={event=>{onClick?.(event);event.preventDefault();}}>{children}</a>;}');
  const navigation = path.join(temporary, "navigation.cjs");
  await writeFile(navigation, 'exports.usePathname=()=>window.location.pathname;exports.useRouter=()=>({refresh(){}});');
  const entry = path.join(temporary, "entry.tsx");
  await writeFile(entry, `import React,{useState} from "react";import {createRoot} from "react-dom/client";import {OperationsWorkbench} from ${JSON.stringify(component)};import catalog from ${JSON.stringify(path.join(root,"apps/web/lib/operations-screen-catalog.json"))};function Fixture(){const [epoch,setEpoch]=useState(0),[id,setId]=useState("M22-S02");window.resetFixture=()=>{setId("M22-S02");setEpoch(value=>value+1);};window.scope=id=>setId(id);const module=id.slice(0,3),screen=catalog.modules.find(value=>value.id===module).screens.find(value=>value.id===id);return <OperationsWorkbench key={epoch} moduleId={module} screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
  await new Promise((resolve, reject) => webpack({
    mode: "development", entry, output: { path: temporary, filename: "bundle.js" },
    module: { rules: [{ test: /\.tsx?$/, use: loader }, { test: /\.css$/, use: css }] },
    resolve: {
      extensions: [".tsx", ".ts", ".mjs", ".js"], modules: [path.join(root, "node_modules")],
      alias: { "next/link$": link, [path.join(root,"apps/web/lib/ops-lang/i18n").replaceAll("\\","/")]: path.join(path.dirname(source),"../lib/ops-lang/i18n.ts"), "next/navigation$": navigation, react: path.dirname(require.resolve("react/package.json")), "react-dom": path.dirname(require.resolve("react-dom/package.json")) }
    }, devtool: false, performance: { hints: false }
  }, (error, stats) => error || stats.hasErrors() ? reject(error || Error(stats.toString({ all: false, errors: true }))) : resolve()));
  resetStore();
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", error => errors.push(error.name));
  await page.route("https://record-write.fixture/**", async route => {
    if (new URL(route.request().url()).pathname.startsWith("/api/")) return api(route);
    await route.fulfill({ contentType: "text/html", body: '<!doctype html><html><meta charset="utf-8"><div id="root"></div></html>' });
  });
  await page.goto("https://record-write.fixture/");
  await page.addScriptTag({ path: path.join(temporary, "bundle.js") });
  const record = title => page.locator(".opsRecords button").filter({ hasText: title }).first();
  const notice = () => page.locator('main > p[role="alert"]').innerText();
  const positive = async () => /Transactional state updated|État transactionnel mis à jour|Stock movement recorded atomically|Mouvement de stock enregistré de façon atomique/.test(await notice());
  async function setup(language = "en") {
    resetStore();
    await page.evaluate(() => window.resetFixture());
    await record("SYNTHETIC A").waitFor();
    await page.locator('.ops-lang button[lang="' + language + '"]').click();
    await record("SYNTHETIC A").click();
    await page.locator("#change-M22-sku").waitFor();
  }
  async function uncertain() {
    await page.waitForFunction(() => {
      const node = document.querySelector('main > p[role="alert"]');
      return node && /not confirmed|non confirmé|not completed|non aboutie/.test(node.textContent);
    });
  }
  async function stockFields() {
    const section = page.locator(".opsStock");
    const inputs = section.locator("input");
    await inputs.nth(0).fill("LOT");
    await inputs.nth(1).fill("BIN");
    await inputs.nth(2).fill("2");
    await inputs.nth(3).fill("RECEIPT");
    return section;
  }
  const release = language => page.getByRole("button", { name: language === "fr" ? "Libérer" : "RELEASE", exact: true }).first();
  if (process.env.OPERATIONS_BASELINE === "1") {
    await setup();
    await page.locator("#change-M22-sku").fill("PATCH");
    state.mode = "wrong-id";
    await release("en").click();
    await page.getByText("RELEASE recorded. Transactional state updated.", { exact: true }).waitFor();
    assert.equal(await positive(), true);
    assert.equal(await page.locator("#record-detail-heading").innerText(), "SYNTHETIC B");
    await setup();
    const stock = await stockFields();
    state.mode = "lost";
    await stock.locator('button[type="submit"]').click();
    await uncertain();
    state.mode = "ok";
    await stock.locator('button[type="submit"]').click();
    await uncertain();
    assert.notEqual(state.posts[0].body.commandId, state.posts[1].body.commandId);
    assert.equal(state.commits, 1);
    console.log(JSON.stringify({ baseline: true, wrongTargetReportedSaved: true, lostStockRetryChangedCommand: true, syntheticStockCommits: 1, duplicateStockPostingObserved: false, liveHospitalIntegration: false }));
  } else {
    for (const language of ["en", "fr"]) {
      await setup(language);
      await page.locator("#change-M22-sku").fill("PATCH");
      state.mode = "lost";
      await release(language).click();
      await uncertain();
      const original = clone(state.posts[0]);
      state.mode = "ok";
      await page.getByRole("button", { name: language === "fr" ? "Réessayer la requête soumise" : "Retry submitted request", exact: true }).click();
      await page.waitForFunction(() => document.querySelector('main > p[role="alert"]')?.textContent.includes("transactionnel") || document.querySelector('main > p[role="alert"]')?.textContent.includes("Transactional"));
      assert.deepEqual(state.posts[1], original);
      assert.equal(state.commits, 1);
      groups++;

      for (const mode of ["missing", "wrong-id", "wrong-scope", "wrong-version", "wrong-fields"]) {
        await setup(language);
        await page.locator("#change-M22-sku").fill("PATCH");
        state.mode = mode;
        await release(language).click();
        await uncertain();
        assert.equal(await positive(), false);
        assert.equal(await page.locator("#record-detail-heading").innerText(), "SYNTHETIC A");
        assert.equal(await page.locator("#change-M22-sku").inputValue(), "PATCH");
        groups++;
      }
      await setup(language);
      await page.locator("#change-M22-sku").fill("PATCH");
      state.mode = "refresh-outage";
      await release(language).click();
      await page.waitForFunction(() => /could not be reloaded|pu être rechargée/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      assert.equal(state.commits, 1);
      assert.equal(await page.locator("#change-M22-sku").count(), 0);
      groups++;

      await setup(language);
      await page.locator("#change-M22-sku").fill("KEEP_A");
      page.once("dialog", dialog => dialog.dismiss());
      await record("SYNTHETIC B").click();
      assert.equal(await page.locator("#record-detail-heading").innerText(), "SYNTHETIC A");
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "KEEP_A");
      page.once("dialog", dialog => dialog.accept());
      await record("SYNTHETIC B").click();
      assert.equal(await page.locator("#record-detail-heading").innerText(), "SYNTHETIC B");
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "");
      groups++;

      await setup(language);
      await page.locator("#change-M22-sku").fill("OLD_REVISION");
      state.items[0].version++;
      await page.getByRole("button", { name: language === "fr" ? "Actualiser" : "Refresh", exact: true }).first().click();
      await page.waitForFunction(() => /original revision|version d’origine/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      assert.equal((await notice()).startsWith(language === "fr" ? "Ce dossier a changé." : "This record changed."), true);
      await release(language).click();
      assert.equal(state.posts.length, 0);
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "OLD_REVISION");
      groups++;

      await setup(language);
      const stock = await stockFields();
      await page.locator("#change-M22-sku").fill("UNSENT_OTHER_FORM");
      state.mode = "lost";
      await stock.locator('button[type="submit"]').click();
      await uncertain();
      const movement = clone(state.posts[0]);
      state.mode = "ok";
      await page.getByRole("button", { name: language === "fr" ? "Réessayer la requête soumise" : "Retry submitted request", exact: true }).click();
      await page.waitForFunction(() => /recorded atomically|enregistré de façon atomique/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      assert.deepEqual(state.posts[1], movement);
      assert.equal(state.commits, 1);
      assert.equal(state.items[0].version, 52);
      assert.equal(state.balances.get(A)[0].version, 42);
      await page.locator('[data-unsent-revision="51"] summary').click();
      assert.equal(await page.getByText("UNSENT_OTHER_FORM", { exact: true }).count(), 1);
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "");
      groups++;

      for (const mode of ["missing", "wrong-lot", "invalid-available", "wrong-balance-version", "readback-wrong-id", "readback-outage"]) {
        await setup(language);
        const section = await stockFields();
        state.mode = mode;
        await section.locator('button[type="submit"]').click();
        await uncertain();
        assert.equal(await positive(), false);
        assert.equal(await section.locator("input").first().inputValue(), "LOT");
        groups++;
      }
      // A receipt can be acknowledged even when the later list refresh fails.
      await setup(language);
      const acknowledgedStock = await stockFields();
      state.mode = "refresh-outage";
      await acknowledgedStock.locator('button[type="submit"]').click();
      await page.waitForFunction(() => /could not be reloaded|pu être rechargée/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      assert.equal(state.commits, 1);
      assert.equal(await acknowledgedStock.locator("input").first().inputValue(), "");
      groups++;

      // A first definitive refusal retains editable draft; a new corrected submission gets a new command.
      for (const kind of ["transition", "stock"]) {
        await setup(language);
        let section;
        if (kind === "transition") await page.locator("#change-M22-sku").fill("DENIED_DRAFT");
        else section = await stockFields();
        state.mode = "denied";
        if (kind === "transition") await release(language).click();
        else await section.locator('button[type="submit"]').click();
        await uncertain();
        const originalDenied = clone(state.posts[0]);
        assert.equal(await positive(), false);
        assert.equal(kind === "transition" ? await page.locator("#change-M22-sku").inputValue() : await section.locator("input").first().inputValue(), kind === "transition" ? "DENIED_DRAFT" : "LOT");
        state.mode = "ok";
        if (kind === "transition") await release(language).click();
        else await section.locator('button[type="submit"]').click();
        await page.waitForFunction(() => /Transactional|transactionnel|recorded atomically|enregistré de façon atomique/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
        assert.notEqual(state.posts[1].body.commandId, originalDenied.body.commandId);
        assert.equal(state.commits, 1);
        groups++;
      }

      // After a lost response, a later real 403 does not resolve the earlier outcome.
      await setup(language);
      await page.locator("#change-M22-sku").fill("UNCERTAIN_THEN_DENIED");
      state.mode="lost";await release(language).click();await uncertain();
      const uncertainCommand=clone(state.posts[0]);state.mode="denied";
      await page.getByRole("button",{name:language==="fr"?"Réessayer la requête soumise":"Retry submitted request",exact:true}).click();
      await uncertain();
      assert.deepEqual(state.posts[1],uncertainCommand);
      assert.equal(await positive(),false);
      assert.equal(await page.locator("#change-M22-sku").inputValue(),"UNCERTAIN_THEN_DENIED");
      state.mode="ok";
      await page.getByRole("button",{name:language==="fr"?"Réessayer la requête soumise":"Retry submitted request",exact:true}).click();
      await page.waitForFunction(()=>/Transactional|transactionnel/.test(document.querySelector('main > p[role="alert"]')?.textContent||""));
      assert.deepEqual(state.posts[2],uncertainCommand);assert.equal(state.commits,1);groups++;

      // A no-field transition still keeps its uncertain original revision retryable through Refresh.
      await setup(language);
      state.mode = "lost";
      await release(language).click();
      await uncertain();
      const noFieldCommand = clone(state.posts[0]);
      state.mode = "ok";
      await page.getByRole("button", { name: language === "fr" ? "Actualiser" : "Refresh", exact: true }).first().click();
      await page.waitForFunction(() => /original revision|version d’origine/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      await page.getByRole("button", { name: language === "fr" ? "Réessayer la requête soumise" : "Retry submitted request", exact: true }).click();
      await page.waitForFunction(() => /Transactional|transactionnel/.test(document.querySelector('main > p[role="alert"]')?.textContent || ""));
      assert.deepEqual(state.posts[1], noFieldCommand);
      groups++;

      await setup(language);
      const superseded = await stockFields();
      state.mode = "lost";
      await superseded.locator('button[type="submit"]').click();
      await uncertain();
      const previousCommand = state.posts[0].body.commandId;
      state.items[0].version++;
      state.mode = "ok";
      await page.getByRole("button", { name: language === "fr" ? "Réessayer la requête soumise" : "Retry submitted request", exact: true }).click();
      await page.waitForFunction(() => document.querySelector('main > p[role="alert"]')?.textContent.includes("idempotency result superseded"));
      assert.equal(state.posts[1].body.commandId, previousCommand);
      assert.equal(await positive(), false);
      assert.equal(await superseded.locator("input").first().inputValue(), "LOT");
      groups++;
    }
    // A controlled held request verifies the synchronous gate, not a sleep or mock-only callback.
    await setup();
    await page.locator("#change-M22-sku").fill("ONE_COMMAND");
    state.hold = { started: deferred(), release: deferred() };
    await release("en").click();
    await state.hold.started.promise;
    await release("en").dispatchEvent("click", { button: 0 });
    assert.equal(state.posts.length, 1);
    assert.equal(await record("SYNTHETIC B").isDisabled(), true);
    state.hold.release.resolve();
    await page.waitForFunction(() => document.querySelector('main > p[role="alert"]')?.textContent.includes("Transactional"));
    assert.equal(state.commits, 1);
    groups++;

    await setup();
    await page.locator("#change-M22-sku").fill("A_ONLY");
    state.hold = { started: deferred(), release: deferred() };
    await release("en").click();
    await state.hold.started.promise;
    await page.evaluate(() => window.scope("M29-S02"));
    await page.locator('main[data-module-id="M29"]').waitFor();
    state.hold.release.resolve();
    await page.waitForFunction(() => !document.querySelector('main button').disabled);
    assert.equal(await page.locator("#record-detail-heading").count(), 0);
    assert.equal(await page.locator('main > p[role="alert"]').count(), 0);
    groups++;
    await setup();
    const heldStock = await stockFields();
    state.hold = { started: deferred(), release: deferred() };
    await heldStock.locator('button[type="submit"]').click();
    await state.hold.started.promise;
    await heldStock.locator("form").dispatchEvent("submit");
    assert.equal(state.posts.length, 1);
    assert.equal(await record("SYNTHETIC B").isDisabled(), true);
    state.hold.release.resolve();
    await page.waitForFunction(() => document.querySelector('main > p[role="alert"]')?.textContent.includes("recorded atomically"));
    assert.equal(state.commits, 1);
    groups++;

    // The separately hardened create recovery continues to use its own immutable command.
    await setup();
    await page.locator("#create-M22-title").fill("SYNTHETIC CREATE");
    await page.locator("#create-M22-stockClass").selectOption("GENERAL_SUPPLIES");
    state.mode = "lost";
    await page.getByRole("button", { name: "Create record", exact: true }).click();
    await page.getByRole("button", { name: "Retry submitted record", exact: true }).waitFor();
    const createdCommand = clone(state.posts[0]);
    state.mode = "ok";
    await page.getByRole("button", { name: "Retry submitted record", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#create-M22-title")?.value === "");
    assert.deepEqual(state.posts[1], createdCommand);
    assert.equal(state.createCommits, 1);
    groups++;

    // Existing shared navigation protection: clean, cancelled, confirmed and pending links.
    async function routeProbe(){
      await page.evaluate(()=>{
        document.getElementById("navigation-probe")?.remove();
        const anchor=document.createElement("a");anchor.id="navigation-probe";
        anchor.href="/different-workspace";anchor.textContent="Navigation probe";
        window.allowedNavigation=0;
        anchor.addEventListener("click",event=>{window.allowedNavigation++;event.preventDefault();});
        document.body.append(anchor);
      });
    }
    await setup();await routeProbe();
    await page.locator("#navigation-probe").click();
    assert.equal(await page.evaluate(()=>window.allowedNavigation),1);groups++;
    await page.locator("#change-M22-sku").fill("KEEP_THIS_DRAFT");
    page.once("dialog",dialog=>dialog.dismiss());
    await page.locator("#navigation-probe").click();
    assert.equal(await page.evaluate(()=>window.allowedNavigation),1);
    assert.equal(await page.locator("#change-M22-sku").inputValue(),"KEEP_THIS_DRAFT");groups++;
    page.once("dialog",dialog=>dialog.accept());
    await page.locator("#navigation-probe").click();
    assert.equal(await page.evaluate(()=>window.allowedNavigation),2);groups++;
    state.hold={started:deferred(),release:deferred()};
    await release("en").click();await state.hold.started.promise;
    await page.locator("#navigation-probe").click();
    assert.equal(await page.evaluate(()=>window.allowedNavigation),2);groups++;
    state.hold.release.resolve();
    await page.waitForFunction(()=>document.querySelector('main > p[role="alert"]')?.textContent.includes("Transactional"));

    // A session continuity change clears old private drafts and uncertain command handles.
    await setup();
    await page.locator("#change-M22-sku").fill("OLD_SESSION_ONLY");state.mode="lost";
    await release("en").click();await uncertain();
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-new-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    await page.waitForFunction(()=>!document.querySelector("#record-detail-heading"));
    assert.equal(await page.getByRole("button",{name:"Retry submitted request",exact:true}).count(),0);
    assert.equal(await page.locator("input[value=OLD_SESSION_ONLY]").count(),0);groups++;

    // A changed session nonce blocks create before POST even without focus/visibility events.
    await setup();
    await page.locator("#create-M22-title").fill("OLD_ACTOR_CREATE");
    await page.locator("#create-M22-stockClass").selectOption("GENERAL_SUPPLIES");
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-third-session;Secure;Path=/";});
    await page.getByRole("button",{name:"Create record",exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector("#create-M22-title"));
    assert.equal(state.posts.length,0);groups++;

    // The same record identifier in another facility must not render an old archived draft.
    await setup();
    await page.locator("#change-M22-sku").fill("ORIGINAL_FACILITY_ONLY");
    const archiveStock=await stockFields();await archiveStock.locator('button[type="submit"]').click();
    await page.locator("details[data-unsent-revision]").waitFor();
    state.items[0].facility=CELL;
    await page.getByRole("button",{name:"Refresh",exact:true}).first().click();
    await page.waitForFunction(()=>!document.querySelector("details[data-unsent-revision]"));
    assert.equal(await page.getByText("ORIGINAL_FACILITY_ONLY",{exact:true}).count(),0);groups++;

    // An old-session create acknowledgment cannot repopulate after focus already reset the boundary.
    await setup();
    await page.locator("#create-M22-title").fill("OLD_SESSION_HELD_CREATE");
    await page.locator("#create-M22-stockClass").selectOption("GENERAL_SUPPLIES");
    const heldCreate={started:deferred(),release:deferred()};state.hold=heldCreate;
    await page.getByRole("button",{name:"Create record",exact:true}).click();await heldCreate.started.promise;
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-held-create-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    const oldCreateResponse=page.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/M22/items"));
    heldCreate.release.resolve();await oldCreateResponse;
    await page.waitForFunction(()=>!document.querySelector("#record-detail-heading")&&!document.querySelector("#create-M22-title"));
    assert.equal(await record("OLD_SESSION_HELD_CREATE").count(),0);groups++;

    // Both post-ack refresh and direct create refusal must scrub private session data.
    for(const scenario of ["create-401","create-refresh-401","transition-refresh-401","stock-refresh-401"]){
      await setup();
      if(scenario.startsWith("create")){
        await page.locator("#create-M22-title").fill("SESSION_PRIVATE");
        await page.locator("#create-M22-stockClass").selectOption("GENERAL_SUPPLIES");
        state.mode=scenario==="create-401"?"unauthorized":"refresh-unauthorized";
        await page.getByRole("button",{name:"Create record",exact:true}).click();
      }else if(scenario.startsWith("transition")){
        await page.locator("#change-M22-sku").fill("SESSION_PRIVATE");state.mode="refresh-unauthorized";await release("en").click();
      }else{
        const section=await stockFields();state.mode="refresh-unauthorized";await section.locator('button[type="submit"]').click();
      }
      await page.waitForFunction(()=>!document.querySelector("#record-detail-heading")&&!document.querySelector("#create-M22-title"));
      assert.equal(await page.getByRole("button",{name:"Retry submitted request",exact:true}).count(),0);groups++;
    }

    // A pre-command list read cannot overwrite the acknowledged revision's refreshed list.
    await setup();
    const staleRead={started:deferred(),release:deferred()};state.readHold=staleRead;
    await page.getByRole("button",{name:"Refresh",exact:true}).first().click();
    await staleRead.started.promise;state.readHold=null;
    await page.locator("#change-M22-sku").fill("NEW_REVISION");
    await release("en").click();
    await page.waitForFunction(()=>document.querySelector('main > p[role="alert"]')?.textContent.includes("Transactional"));
    const oldResponse=page.waitForResponse(response=>response.url().endsWith("/catalog")&&response.status()===200);
    staleRead.release.resolve();await oldResponse;
    const nextMovement=await stockFields();await nextMovement.locator('button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('main > p[role="alert"]')?.textContent.includes("recorded atomically"));
    assert.equal(state.commits,2);groups++;

    // A delayed initial response cannot repopulate a scrubbed old-session list.
    resetStore();state.readHold={started:deferred(),release:deferred()};
    await page.evaluate(()=>window.resetFixture());await state.readHold.started.promise;
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-fourth-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    const delayedResponse=page.waitForResponse(response=>response.url().endsWith("/catalog")&&response.status()===200);
    state.readHold.release.resolve();await delayedResponse;
    await page.waitForFunction(()=>document.querySelector(".opsGate")&&!document.querySelector(".opsRecords"));
    assert.equal(await record("SYNTHETIC A").count(),0);groups++;

    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ assertionGroups: groups, actualReactStrictMode: true, contract: "versioned Item transition versus identifier-free StockBalanceView", ledgerAndAggregateVersionsCompared: false, liveHospitalIntegration: false, fixturesOnly: true }));
  }
} finally {
  state?.hold?.release.resolve();
  await browser?.close();
  if (!temporary.startsWith(path.join(tmpdir(), "synqoria-record-write-fixture-"))) throw Error("Unsafe cleanup");
  await rm(temporary, { recursive: true, force: true });
}
