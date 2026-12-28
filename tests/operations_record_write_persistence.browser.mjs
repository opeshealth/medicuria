/**
 * Creating and changing records in the operations workbench, in a real browser with invented answers: a lost answer, a slow command or a
 * new session never loses a draft or changes the wrong record.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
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
const temporary = await mkdtemp(path.join(tmpdir(), "medicuria-record-write-fixture-"));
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
    balances: new Map([[A, [{ lot: "LOT", bin: "BIN", onHand: 10, reserved: 0, held: 0, available: 10, version: 41 }]], [B, []]]),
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
  // Who is signed in now. Every new sign-in of this script is another person, unless a step says that the same one came back.
  if (url.pathname === "/api/operations/auth/screen-lock") return answer(route, 200, { state: "active", person: state.signedIn ?? "SYNTHETIC-STAFF-B" });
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
    if (relative === "M22/items") return answer(route, 200, state.hideA?state.items.filter(item=>item.id!==A):state.items);
    if (relative === "M29/items") return answer(route, 200, []);
    const id = relative.split("/")[2];
    const item = state.items.find(value => value.id === id);
    if (relative.endsWith("/details")) return answer(route, 200, { module: "M22", itemId: id, aggregateVersion: item?.version, rows: [] });
    if (relative.endsWith("/balances")) return answer(route, 200, state.balances.get(id) || []);
    if (/^M22\/items\/[^/]+$/.test(relative)) {
      if(state.itemHold){const gate=state.itemHold;gate.started.resolve();await gate.release.promise;}
      if(state.mode==="read-denied"||state.mode==="read-notfound")return answer(route,state.mode==="read-notfound"?404:403,{error:"capability_denied"});
      if(state.mode==="read-unauthorized")return answer(route,401,{error:"session_expired"});
      if(state.mode==="read-wrong-facility")return answer(route,200,{...item,facility:CELL});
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
        balance = { lot: body.lot, bin: body.bin, onHand: 0, reserved: 0, held: 0, available: 0, version: 1 };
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
  await writeFile(navigation, 'exports.usePathname=()=>window.location.pathname;exports.useSearchParams=()=>new URLSearchParams(window.location.search);exports.useParams=()=>({});const router={refresh(){},push(){},replace(){},prefetch(){}};exports.useRouter=()=>router;');
  const entry = path.join(temporary, "entry.tsx");
  // As in the shell, the screen knows who it was opened for: after a new sign-in it asks the server whether that is still the same person.
  await writeFile(entry, `import React,{useState} from "react";import {createRoot} from "react-dom/client";import {OperationsWorkbench} from ${JSON.stringify(component)};import {CurrentStaff} from ${JSON.stringify(path.join(root,"apps/web/components/app-shell/CurrentStaff.tsx"))};import catalog from ${JSON.stringify(path.join(root,"apps/web/lib/operations-screen-catalog.json"))};function Fixture(){const [epoch,setEpoch]=useState(0),[id,setId]=useState("M22-S02");window.resetFixture=()=>{setId("M22-S02");setEpoch(value=>value+1);};window.scope=id=>setId(id);const module=id.slice(0,3),screen=catalog.modules.find(value=>value.id===module).screens.find(value=>value.id===id);return <CurrentStaff.Provider value="SYNTHETIC-STAFF-A"><OperationsWorkbench key={epoch} moduleId={module} screenId={id} name={screen.name} nameFr={screen.nameFr} action={screen.primaryAction} inputGroups={screen.dataInputGroups}/></CurrentStaff.Provider>;}createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);`);
  await new Promise((resolve, reject) => webpack({
    mode: "development", entry, output: { path: temporary, filename: "bundle.js" },plugins:[new webpack.optimize.LimitChunkCountPlugin({maxChunks:1})],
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
    await route.fulfill({ contentType: "text/html", body: '<!doctype html><html><meta charset="utf-8"><div class="shell" style="display:block"><div id="root" class="content"></div></div></html>' });
  });
  await page.goto("https://record-write.fixture/");
  const globalStyles=await readFile(path.join(root,"apps/web/app/globals.css"),"utf8");
  const operationsStyles=await readFile(path.join(root,"apps/web/app/workforce/operations/operations.module.css"),"utf8");
  const shellStyles=(await readFile(path.join(root,"apps/web/components/app-shell/app-shell.module.css"),"utf8")).split("\n").filter(line=>line.startsWith(".shell :where")||line.startsWith(".shell .content :where")).join("\n");
  await page.addStyleTag({content:globalStyles+"\n"+operationsStyles+"\n"+shellStyles});
  await page.addScriptTag({ path: path.join(temporary, "bundle.js") });
  const record = title => page.locator(".opsRecords button").filter({ hasText: title }).first();
  // An open record stands in its own window in front of the list and the create form, so a person closes it first. The guards of what lies behind
  // it are still checked: with a window open the press goes straight to the control.
  const press = async control => {
    if (!await page.locator("dialog[open]").count() && await control.isVisible()) return control.click();
    for (let i = 0; i < 100 && await control.isDisabled(); i++) await page.waitForTimeout(20);
    await control.dispatchEvent("click");
  };
  // What lies behind an open window cannot take the keyboard, so there the value is set as the browser would report it.
  const write = async (control, value) => {
    if (!await page.locator("dialog[open]").count() && await control.isVisible()) return control.fill(value);
    await control.evaluate((node, text) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value").set.call(node, text);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    }, value);
  };
  // The create form stands in a window that the "Create a record" button of the page head opens. While that window is closed its fields are
  // not shown: the helpers above then set and press them directly, which checks the same guards.
  const choose = async (control, option) => {
    if (await control.isVisible()) return control.selectOption(option);
    await control.evaluate((node, wanted) => {node.selectedIndex = typeof wanted === "string" ? [...node.options].findIndex(o => o.value === wanted) : wanted.index;node.dispatchEvent(new Event("change", { bubbles: true }));}, option);
  };
  const createSubmit = () => page.locator('section[aria-labelledby="create-record-heading"] form button[type="submit"]');
  const createRetry = () => page.locator("[data-create-retry]");
  // The create form exists only while its window is open; what was typed in it stays with the page when the window closes. With a record open
  // in front a person closes the record first: here the button of the page head is pressed directly, so the guards between the two forms are
  // still checked. The create window is closed again before the test works in the record behind it.
  const createShown = () => page.locator("#create-record-heading").count();
  const openCreate = async () => {
    if (await createShown()) return;
    const head = page.locator("[data-open-create]");
    await head.waitFor({ state: "attached" });
    for (let i = 0; i < 250 && await head.isDisabled(); i++) await page.waitForTimeout(20);
    if (await page.locator("dialog[open]").count()) await head.dispatchEvent("click"); else await head.click();
    await page.locator("dialog[open] #create-M22-title").waitFor();
  };
  const closeCreate = async () => {
    if (!await createShown()) return;
    await page.locator("dialog[open]").filter({ has: page.locator("#create-record-heading") }).getByRole("button", { name: /^(?:Close|Fermer)$/ }).click();
    await page.waitForFunction(() => !document.querySelector("#create-record-heading"));
  };
  const draftCreate = async title => { await openCreate(); await page.locator("#create-M22-title").fill(title); };
  // A confirmed create closes its window and empties the form: the window is opened again to read the empty title, then closed.
  const createCleared = async () => {
    await page.waitForFunction(() => !document.querySelector("#create-record-heading"));
    await openCreate(); assert.equal(await page.locator("#create-M22-title").inputValue(), ""); await closeCreate();
  };
  // The page of a person whose sign-in was replaced: no record, no create form and no button that opens one.
  const forgotten = () => page.waitForFunction(() => !document.querySelector("#record-detail-heading") && !document.querySelector("#create-M22-title") && !document.querySelector("[data-open-create]"));
  // The application asks in its own dialog, never in a dialog of the browser.
  const answer = leave => page.getByRole("button", { name: leave ? /^(?:Discard and continue|Abandonner et continuer)$/ : /^(?:Keep editing|Continuer la saisie)$/ }).click();
  const notice = () => page.locator('[data-module-id] > p[role="alert"]').innerText();
  const positive = async () => /Transactional state updated|État transactionnel mis à jour|Stock movement recorded atomically|Mouvement de stock enregistré de façon atomique/.test(await notice());
  // The answer to a question is taken up a moment later, so the record is waited for; it must be this one.
  const showsRecord = title => page.waitForFunction(name => document.querySelector("#record-detail-heading")?.textContent === name, title);
  async function setup(language = process.env.OPERATIONS_RECOVERY_LANGUAGE || "en") {
    resetStore();
    // The new page replaces the old one a moment later: a press before that would open a record of the page that is going away.
    await page.evaluate(() => {document.getElementById("navigation-probe")?.remove();document.querySelector("[data-module-id]")?.setAttribute("data-before-reset","");window.resetFixture();});
    await page.waitForFunction(() => !document.querySelector("[data-before-reset]"));
    await record("SYNTHETIC A").waitFor();
    await press(page.locator('.ops-lang button[lang="' + language + '"]'));
    await press(record("SYNTHETIC A"));
    await page.locator("#change-M22-sku").waitFor();
  }
  async function uncertain() {
    await page.waitForFunction(() => {
      const node = document.querySelector('[data-module-id] > p[role="alert"]');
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
  const release = language => page.getByRole("button", { name: language === "fr" ? "Libérer" : "Release", exact: true }).first();
  async function recoveryCases(language,expectFixed){
    const retryLabel=language==="fr"?"Réessayer la requête soumise":"Retry submitted request";
    const closeLabel=language==="fr"?"Fermer le détail":"Close detail";
    const refreshLabel=language==="fr"?"Actualiser":"Refresh";
    const createLabel=language==="fr"?"Créer l'enregistrement":"Create record";
    const reviewLabel=language==="fr"?/^Vérifier la demande 1$/:/^Review request 1$/;
    const observations=[];
    let panelMetrics=null;
    for(const kind of ["transition","stock"]){
      for(const path of ["stay","switch","close"]){
        await setup(language);let section;
        if(kind==="transition")await page.locator("#change-M22-sku").fill("RECOVERY_A");
        else section=await stockFields();
        state.mode="lost";
        if(kind==="transition")await release(language).click();else await section.locator('button[type="submit"]').click();
        await uncertain();const original=clone(state.posts[0]);state.mode="ok";
        if(path!=="stay"){
          if(path==="switch")await press(record("SYNTHETIC B"));else await page.getByRole("button",{name:closeLabel,exact:true}).click();
          await answer(true);
          await press(page.getByRole("button",{name:refreshLabel,exact:true}).first());
          await press(record("SYNTHETIC A"));
        }
        const retry=page.getByRole("button",{name:retryLabel,exact:true});const visible=await retry.count()>0;
        if(visible){await retry.click();await page.waitForFunction(()=>/Transactional|transactionnel|recorded atomically|enregistré de façon atomique/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent||""));}
        observations.push({language,kind,path,originalVersion:51,committedVersion:state.items[0].version,retryVisible:visible,postedCommands:state.posts.length,sameCommand:state.posts.length===2?state.posts[1].body.commandId===original.body.commandId:null,commits:state.commits});
      }
    }
    await setup(language);state.mode="lost";await release(language).click();await uncertain();
    const beforeHeading=await page.locator("#record-detail-heading").innerText();
    await draftCreate("SEPARATE_CREATE");await choose(page.locator("#create-M22-stockClass"),"GENERAL_SUPPLIES");
    state.mode="ok";await press(createSubmit());
    await createCleared();
    const emptyFieldCreate={beforeHeading,afterHeading:await page.locator("#record-detail-heading").innerText(),retryVisible:await page.getByRole("button",{name:retryLabel,exact:true}).count()>0,createCommits:state.createCommits};
    if(expectFixed){
      assert.equal(observations.length,6);
      assert.ok(observations.every(row=>row.retryVisible&&row.sameCommand&&row.commits===1));
      assert.equal(emptyFieldCreate.afterHeading,"SYNTHETIC A");assert.equal(emptyFieldCreate.retryVisible,true);
      for(const mode of ["read-denied","read-unauthorized","read-wrong-facility"]){
        await setup(language);state.mode="lost";await release(language).click();await uncertain();
        await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
        state.hideA=true;state.mode="ok";
        await press(page.getByRole("button",{name:refreshLabel,exact:true}).first());
        state.mode=mode;
        await press(page.getByRole("button",{name:reviewLabel}));
        await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]'));
        assert.equal(state.posts.length,1);assert.equal(await page.locator("#record-detail-heading").count(),0);
        // An ended sign-in keeps the unconfirmed request for the same person; another person who signs in here never sees it.
        if(mode==="read-unauthorized"){
          assert.equal(await page.getByRole("button",{name:reviewLabel}).count(),1);
          await page.evaluate(language=>{document.cookie="__Host-synq_ops_csrf=synthetic-other-"+language+";Secure;Path=/";window.dispatchEvent(new Event("focus"));},language);
          await page.waitForFunction(()=>!document.querySelector("#create-M22-title")&&!document.querySelector("[data-open-create]"));
          assert.equal(await page.getByRole("button",{name:reviewLabel}).count(),0);assert.equal(state.posts.length,1);
        }
      }
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      const original=clone(state.posts[0]);await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      state.hideA=true;state.mode="ok";
      await press(page.getByRole("button",{name:refreshLabel,exact:true}).first());
      await press(page.getByRole("button",{name:reviewLabel}));
      await page.locator("#record-detail-heading").waitFor();
      await page.locator(".opsStock form").dispatchEvent("submit");assert.equal(state.posts.length,1);
      await page.getByRole("button",{name:retryLabel,exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.match(/Transactional|transactionnel/));
      assert.deepEqual(state.posts[1],original);assert.equal(state.commits,1);

      // Distinct numbered reviews reveal only live authorized titles; neither directly resubmits.
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      await press(record("SYNTHETIC B"));await answer(true);
      state.mode="lost";await release(language).click();await uncertain();
      await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      const secondReview=language==="fr"?"Vérifier la demande 2":"Review request 2";
      state.mode="ok";await press(page.getByRole("button",{name:secondReview,exact:true}));
      await page.waitForFunction(()=>document.querySelector("#record-detail-heading")?.textContent==="SYNTHETIC B");
      assert.equal(state.posts.length,2);
      await page.getByRole("button",{name:retryLabel,exact:true}).click();
      await page.waitForFunction(()=>/Transactional|transactionnel/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent||""));
      await press(page.getByRole("button",{name:reviewLabel}));
      await page.waitForFunction(()=>document.querySelector("#record-detail-heading")?.textContent==="SYNTHETIC A");
      await page.getByRole("button",{name:retryLabel,exact:true}).click();
      await page.waitForFunction(()=>/Transactional|transactionnel/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent||""));
      assert.equal(state.posts.length,4);assert.equal(state.commits,2);

      // Cancelling review of A preserves the unrelated unsent B draft exactly.
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      await press(record("SYNTHETIC B"));await answer(true);
      await page.locator("#change-M22-sku").fill("UNRELATED_B_DRAFT");
      await press(page.getByRole("button",{name:reviewLabel}));await answer(false);
      await showsRecord("SYNTHETIC B");
      assert.equal(await page.locator("#change-M22-sku").inputValue(),"UNRELATED_B_DRAFT");assert.equal(state.posts.length,1);

      // Measure the conditional authenticated recovery state itself, in both languages at320px.
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      await page.setViewportSize({width:320,height:900});
      const panel=page.getByRole("region",{name:language==="fr"?"Demandes en attente de confirmation":"Unconfirmed requests",exact:true});
      const button=panel.getByRole("button",{name:reviewLabel});
      panelMetrics=await panel.evaluate(panel=>{
        const button=panel.querySelector("button"),rect=button.getBoundingClientRect();
        return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,font:getComputedStyle(button).fontSize,height:rect.height,buttonWidth:rect.width,heading:getComputedStyle(panel.querySelector("h2")).fontSize};
      });
      assert.equal(panelMetrics.width,320);assert.equal(panelMetrics.overflow,false);
      assert.equal(panelMetrics.font,"16px");assert.equal(panelMetrics.heading,"20px");assert.ok(panelMetrics.height>=44&&panelMetrics.buttonWidth>=44);
      await button.focus();await page.keyboard.press("Tab");await page.keyboard.press("Shift+Tab");
      assert.equal(await button.evaluate(button=>document.activeElement===button),true);
      await button.press("Enter");
      await page.waitForFunction(()=>document.activeElement?.id==="record-detail-heading");
      assert.equal(await page.locator("#record-detail-heading").innerText(),"SYNTHETIC A");assert.equal(state.posts.length,1);
      await page.setViewportSize({width:1280,height:900});

      // A late old-session denial cannot clear a newly authorized B draft after module re-entry.
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      const lateGate={started:deferred(),release:deferred()};state.itemHold=lateGate;state.mode="read-denied";
      await press(page.getByRole("button",{name:reviewLabel}));await lateGate.started.promise;
      await page.evaluate(language=>{document.cookie="__Host-synq_ops_csrf=synthetic-late-denial-"+language+";Secure;Path=/";window.dispatchEvent(new Event("focus"));window.scope("M29-S02");},language);
      await page.locator('[data-module-id="M29"]').waitFor();await page.evaluate(()=>window.resetFixture());
      await press(record("SYNTHETIC B"));await page.locator("#change-M22-sku").fill("NEW_SESSION_B_ONLY");
      const lateResponse=page.waitForResponse(response=>response.status()===403&&/M22\/items\/[^/]+$/.test(new URL(response.url()).pathname));
      lateGate.release.resolve();await lateResponse;
      await showsRecord("SYNTHETIC B");
      assert.equal(await page.locator("#change-M22-sku").inputValue(),"NEW_SESSION_B_ONLY");assert.equal(state.posts.length,1);

      // A refused A review preserves the independently selected B draft and removes cached A.
      for(const refusal of ["read-denied","read-notfound"]){
        await setup(language);state.mode="lost";await release(language).click();await uncertain();
        await press(record("SYNTHETIC B"));await answer(true);
        await page.locator("#change-M22-sku").fill("B_MUST_SURVIVE_REFUSAL");state.mode=refusal;
        await press(page.getByRole("button",{name:reviewLabel}));await answer(true);
        await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]'));
        await showsRecord("SYNTHETIC B");
        assert.equal(await page.locator("#change-M22-sku").inputValue(),"B_MUST_SURVIVE_REFUSAL");
        assert.equal(await record("SYNTHETIC A").count(),0);assert.equal(state.posts.length,1);
      }

      // A superseded original stock replay remains an explicit refusal, never a confirmed movement.
      await setup(language);const oldStock=await stockFields();state.mode="lost";
      await oldStock.locator('button[type="submit"]').click();await uncertain();const oldCommand=clone(state.posts[0]);
      await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      state.items[0].version++;state.mode="ok";
      await press(page.getByRole("button",{name:reviewLabel}));await page.locator("#record-detail-heading").waitFor();
      await page.getByRole("button",{name:retryLabel,exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.match(/already handled and the record has changed since|déjà été traitée et le dossier a changé depuis/));
      assert.deepEqual(state.posts[1],oldCommand);assert.equal(await positive(),false);assert.equal(state.commits,1);

      // A session change while the review read is held cannot reveal a cached title or send a POST.
      await setup(language);state.mode="lost";await release(language).click();await uncertain();
      await page.getByRole("button",{name:closeLabel,exact:true}).click();await answer(true);
      state.mode="ok";const reviewGate={started:deferred(),release:deferred()};state.itemHold=reviewGate;
      await press(page.getByRole("button",{name:reviewLabel}));await reviewGate.started.promise;
      await page.evaluate(language=>{document.cookie="__Host-synq_ops_csrf=synthetic-review-"+language+";Secure;Path=/";window.dispatchEvent(new Event("focus"));},language);
      const reviewResponse=page.waitForResponse(response=>/M22\/items\/[^/]+$/.test(new URL(response.url()).pathname));
      reviewGate.release.resolve();await reviewResponse;
      await page.waitForFunction(()=>!document.querySelector("#record-detail-heading"));
      assert.equal(state.posts.length,1);await page.getByRole("button",{name:reviewLabel}).waitFor({state:"detached",timeout:5000});
    }
    return {recovery:observations,emptyFieldCreate,panelMetrics,additionalAuthorizationCases:expectFixed?12:0,fixturesOnly:true,liveHospitalIntegration:false};

  }
  if(process.env.OPERATIONS_RECOVERY_BASELINE==="1"){
    console.log(JSON.stringify(await recoveryCases(process.env.OPERATIONS_RECOVERY_LANGUAGE||"en",process.env.OPERATIONS_RECOVERY_EXPECT_FIXED==="1")));
  }else if (process.env.OPERATIONS_BASELINE === "1") {
    await setup();
    await page.locator("#change-M22-sku").fill("PATCH");
    state.mode = "wrong-id";
    await release("en").click();
    await page.getByText("Release recorded. Transactional state updated.", { exact: true }).waitFor();
    assert.equal(await positive(), true);
    await showsRecord("SYNTHETIC B");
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
      await page.waitForFunction(() => document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("transactionnel") || document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("Transactional"));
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
      await page.waitForFunction(() => /could not be reloaded|pu être rechargée/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
      assert.equal(state.commits, 1);
      assert.equal(await page.locator("#change-M22-sku").count(), 0);
      groups++;

      await setup(language);
      await page.locator("#change-M22-sku").fill("KEEP_A");
      await press(record("SYNTHETIC B"));await answer(false);
      assert.equal(await page.locator("#record-detail-heading").innerText(), "SYNTHETIC A");
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "KEEP_A");
      await press(record("SYNTHETIC B"));await answer(true);
      await showsRecord("SYNTHETIC B");
      assert.equal(await page.locator("#change-M22-sku").inputValue(), "");
      groups++;

      await setup(language);
      await page.locator("#change-M22-sku").fill("OLD_REVISION");
      state.items[0].version++;
      await press(page.getByRole("button", { name: language === "fr" ? "Actualiser" : "Refresh", exact: true }).first());
      await page.waitForFunction(() => /original revision|version d’origine/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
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
      await page.waitForFunction(() => /recorded atomically|enregistré de façon atomique/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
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
      await page.waitForFunction(() => /could not be reloaded|pu être rechargée/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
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
        await page.waitForFunction(() => /Transactional|transactionnel|recorded atomically|enregistré de façon atomique/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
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
      await page.waitForFunction(()=>/Transactional|transactionnel/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent||""));
      assert.deepEqual(state.posts[2],uncertainCommand);assert.equal(state.commits,1);groups++;

      // A no-field transition still keeps its uncertain original revision retryable through Refresh.
      await setup(language);
      state.mode = "lost";
      await release(language).click();
      await uncertain();
      const noFieldCommand = clone(state.posts[0]);
      state.mode = "ok";
      await press(page.getByRole("button", { name: language === "fr" ? "Actualiser" : "Refresh", exact: true }).first());
      await page.waitForFunction(() => /original revision|version d’origine/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
      await page.getByRole("button", { name: language === "fr" ? "Réessayer la requête soumise" : "Retry submitted request", exact: true }).click();
      await page.waitForFunction(() => /Transactional|transactionnel/.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent || ""));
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
      await page.waitForFunction(() => document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.match(/already handled and the record has changed since|déjà été traitée et le dossier a changé depuis/));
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
    await page.waitForFunction(() => document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("Transactional"));
    assert.equal(state.commits, 1);
    groups++;

    await setup();
    await page.locator("#change-M22-sku").fill("A_ONLY");
    state.hold = { started: deferred(), release: deferred() };
    await release("en").click();
    await state.hold.started.promise;
    await page.evaluate(() => window.scope("M29-S02"));
    await page.locator('[data-module-id="M29"]').waitFor();
    state.hold.release.resolve();
    await page.waitForFunction(() => !document.querySelector('[data-module-id] button').disabled);
    assert.equal(await page.locator("#record-detail-heading").count(), 0);
    assert.equal(await page.locator('[data-module-id] > p[role="alert"]').count(), 0);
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
    await page.waitForFunction(() => document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("recorded atomically"));
    assert.equal(state.commits, 1);
    groups++;

    // The separately hardened create recovery continues to use its own immutable command.
    await setup();
    await draftCreate("SYNTHETIC CREATE");
    await choose(page.locator("#create-M22-stockClass"),"GENERAL_SUPPLIES");
    state.mode = "lost";
    await press(createSubmit());
    await createRetry().waitFor({ state: "attached" });
    const createdCommand = clone(state.posts[0]);
    state.mode = "ok";
    await press(createRetry());
    await createCleared();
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
    await press(page.locator("#navigation-probe"));
    assert.equal(await page.evaluate(()=>window.allowedNavigation),1);groups++;
    await page.locator("#change-M22-sku").fill("KEEP_THIS_DRAFT");
    await press(page.locator("#navigation-probe"));await answer(false);
    assert.equal(await page.evaluate(()=>window.allowedNavigation),1);
    assert.equal(await page.locator("#change-M22-sku").inputValue(),"KEEP_THIS_DRAFT");groups++;
    await press(page.locator("#navigation-probe"));await answer(true);
    assert.equal(await page.evaluate(()=>window.allowedNavigation),2);groups++;
    state.hold={started:deferred(),release:deferred()};
    await release("en").click();await state.hold.started.promise;
    await press(page.locator("#navigation-probe"));
    assert.equal(await page.evaluate(()=>window.allowedNavigation),2);groups++;
    state.hold.release.resolve();
    await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("Transactional"));

    // A session continuity change clears old private drafts and uncertain command handles.
    await setup();
    await page.locator("#change-M22-sku").fill("OLD_SESSION_ONLY");state.mode="lost";
    await release("en").click();await uncertain();
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-new-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    await page.waitForFunction(()=>!document.querySelector("#record-detail-heading"));
    assert.equal(await page.getByRole("button",{name:"Retry submitted request",exact:true}).count(),0);
    assert.equal(await page.locator("input[value=OLD_SESSION_ONLY]").count(),0);groups++;

    // The same person who signs in again finds what was typed, and the uncertain command goes out once more as it was.
    await setup();state.signedIn="SYNTHETIC-STAFF-A";
    await page.locator("#change-M22-sku").fill("SAME_PERSON_DRAFT");state.mode="lost";
    await release("en").click();await uncertain();const begun=clone(state.posts[0]);state.mode="ok";
    const asked=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/operations/auth/screen-lock");
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-same-person;Secure;Path=/";window.dispatchEvent(new Event("focus"));});await asked;
    assert.equal(await page.locator("#change-M22-sku").inputValue(),"SAME_PERSON_DRAFT");assert.equal(state.posts.length,1);
    await page.waitForFunction(()=>!/sign in again/i.test(document.querySelector('[data-module-id] > p[role="alert"]')?.textContent||""));
    await page.getByRole("button",{name:"Retry submitted request",exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("Transactional"));
    assert.deepEqual(state.posts[1],begun);assert.equal(state.commits,1);groups++;

    // A changed session nonce blocks create before POST even without focus/visibility events.
    await setup();
    await draftCreate("OLD_ACTOR_CREATE");
    await choose(page.locator("#create-M22-stockClass"),"GENERAL_SUPPLIES");
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-third-session;Secure;Path=/";});
    await press(createSubmit());
    await page.waitForFunction(()=>!document.querySelector("#create-M22-title")&&!document.querySelector("[data-open-create]"));
    assert.equal(state.posts.length,0);groups++;

    // The same record identifier in another facility must not render an old archived draft.
    await setup();
    await page.locator("#change-M22-sku").fill("ORIGINAL_FACILITY_ONLY");
    const archiveStock=await stockFields();await archiveStock.locator('button[type="submit"]').click();
    await page.locator("details[data-unsent-revision]").waitFor();
    state.items[0].facility=CELL;
    await press(page.getByRole("button",{name:"Refresh",exact:true}).first());
    await page.waitForFunction(()=>!document.querySelector("details[data-unsent-revision]"));
    assert.equal(await page.getByText("ORIGINAL_FACILITY_ONLY",{exact:true}).count(),0);groups++;

    // An old-session create acknowledgment cannot repopulate after focus already reset the boundary.
    await setup();
    await draftCreate("OLD_SESSION_HELD_CREATE");
    await choose(page.locator("#create-M22-stockClass"),"GENERAL_SUPPLIES");
    const heldCreate={started:deferred(),release:deferred()};state.hold=heldCreate;
    await press(createSubmit());await heldCreate.started.promise;
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-held-create-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    const oldCreateResponse=page.waitForResponse(response=>response.request().method()==="POST"&&response.url().endsWith("/M22/items"));
    heldCreate.release.resolve();await oldCreateResponse;
    await forgotten();
    assert.equal(await record("OLD_SESSION_HELD_CREATE").count(),0);groups++;

    // A sign-in that ended while saving or reading again.
    for(const scenario of ["create-401","create-refresh-401","transition-refresh-401","stock-refresh-401"]){
      await setup();
      if(scenario.startsWith("create")){
        await draftCreate("SESSION_PRIVATE");
        await choose(page.locator("#create-M22-stockClass"),"GENERAL_SUPPLIES");
        state.mode=scenario==="create-401"?"unauthorized":"refresh-unauthorized";
        await press(createSubmit());
      }else if(scenario.startsWith("transition")){
        await page.locator("#change-M22-sku").fill("SESSION_PRIVATE");state.mode="refresh-unauthorized";await release("en").click();
      }else{
        const section=await stockFields();state.mode="refresh-unauthorized";await section.locator('button[type="submit"]').click();
      }
      // The sign-in has ended: the page stays as it is, with what was typed, for the same person to go on with...
      // A refused create keeps its window open and says so there; every other message stands at the top of the page.
      await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"],section[aria-labelledby="create-record-heading"] > p[role="alert"]')?.textContent.trim());
      assert.equal(await page.locator("[data-open-create]").count(),1);
      if(scenario==="create-401"){assert.equal(await page.locator("dialog[open] #create-M22-title").count(),1);assert.equal(await page.locator("#create-M22-title").inputValue(),"SESSION_PRIVATE");}
      const sent=state.posts.length;state.mode="ok";
      // ...and nothing of it is left for anybody else who signs in here.
      await page.evaluate(name=>{document.cookie="__Host-synq_ops_csrf=synthetic-next-"+name+";Secure;Path=/";window.dispatchEvent(new Event("focus"));},scenario);
      await forgotten();
      assert.equal(await page.getByText("SESSION_PRIVATE").count(),0);assert.equal(state.posts.length,sent);
      assert.equal(await page.getByRole("button",{name:"Retry submitted request",exact:true}).count(),0);groups++;
    }

    // A pre-command list read cannot overwrite the acknowledged revision's refreshed list.
    await setup();
    const staleRead={started:deferred(),release:deferred()};state.readHold=staleRead;
    await press(page.getByRole("button",{name:"Refresh",exact:true}).first());
    await staleRead.started.promise;state.readHold=null;
    await page.locator("#change-M22-sku").fill("NEW_REVISION");
    await release("en").click();
    await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("Transactional"));
    const oldResponse=page.waitForResponse(response=>response.url().endsWith("/catalog")&&response.status()===200);
    staleRead.release.resolve();await oldResponse;
    const nextMovement=await stockFields();await nextMovement.locator('button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('[data-module-id] > p[role="alert"]')?.textContent.includes("recorded atomically"));
    assert.equal(state.commits,2);groups++;

    // A delayed initial response cannot repopulate a scrubbed old-session list.
    resetStore();state.readHold={started:deferred(),release:deferred()};
    await page.evaluate(()=>window.resetFixture());await state.readHold.started.promise;
    await page.evaluate(()=>{document.cookie="__Host-synq_ops_csrf=synthetic-fourth-session;Secure;Path=/";window.dispatchEvent(new Event("focus"));});
    const delayedResponse=page.waitForResponse(response=>response.url().endsWith("/catalog")&&response.status()===200);
    state.readHold.release.resolve();await delayedResponse;
    await page.waitForFunction(()=>/Verified staff sign-in required/.test(document.querySelector("[data-module-id]")?.textContent||"")&&!document.querySelector(".opsRecords"));
    assert.equal(await record("SYNTHETIC A").count(),0);groups++;

    const retainedRecovery=[];
    for(const language of ["en","fr"])retainedRecovery.push(await recoveryCases(language,true));
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ assertionGroups: groups, retainedRecovery, actualReactStrictMode: true, contract: "versioned Item transition versus identifier-free StockBalanceView", ledgerAndAggregateVersionsCompared: false, liveHospitalIntegration: false, fixturesOnly: true }));
  }
} finally {
  state?.hold?.release.resolve();
  await browser?.close();
  if (!temporary.startsWith(path.join(tmpdir(), "medicuria-record-write-fixture-"))) throw Error("Unsafe cleanup");
  await rm(temporary, { recursive: true, force: true });
}
