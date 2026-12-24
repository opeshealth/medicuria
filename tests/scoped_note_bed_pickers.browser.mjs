/**
 * Choosing a note or a bed, in a real browser with invented answers: only those of the chosen patient or ward, and never a bed that is
 * not free.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp, readFile, writeFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = process.env.PICKER_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const temporary = await mkdtemp(path.join(tmpdir(), "medicuria-scoped-note-bed-"));
const ids = {
  a: "11111111-1111-4111-8111-111111111111", b: "22222222-2222-4222-8222-222222222222",
  ea: "33333333-3333-4333-8333-333333333333", eb: "44444444-4444-4444-8444-444444444444",
  bedA: "55555555-5555-4555-8555-555555555555", bedB: "66666666-6666-4666-8666-666666666666",
  noteA: "77777777-7777-4777-8777-777777777777", noteB: "88888888-8888-4888-8888-888888888888"
};
let browser, mode = "normal", gate = null, assertionGroups = 0;
const errors = [];
const deferred = () => {
  let resolve;
  return {promise: new Promise(done => { resolve = done; }), resolve: () => resolve()};
};

try {
  const react = path.dirname(require.resolve("react/package.json", {paths: [path.join(root, "apps/web")]}));
  const reactDom = path.dirname(require.resolve("react-dom/package.json", {paths: [path.join(root, "apps/web")]}));
  const source = process.env.PICKER_SOURCE || path.join(root, "apps/web/components/shared-pickers/pickers.tsx");
  const component = path.join(temporary, "pickers.tsx");
  await writeFile(component, (await readFile(source, "utf8")).replace(/from "(\.\.?\/[^"]+)"/g, (_, file) => "from " + JSON.stringify(path.resolve(root, "apps/web/components/shared-pickers", file))));
  const loader = path.join(temporary, "loader.cjs");
  const css = path.join(temporary, "css.cjs");
  await writeFile(css, 'module.exports=()=>"export default new Proxy({},{get:(_,key)=>String(key)});";');
  await writeFile(loader, `const ts=require(${JSON.stringify(require.resolve("typescript"))});module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;};`);
  const entry = path.join(temporary, "entry.tsx");
  await writeFile(entry, `
    import React, {useState, useLayoutEffect} from "react";
    import {createRoot} from "react-dom/client";
    import {flushSync} from "react-dom";
    import {BedPicker, NotePicker} from ${JSON.stringify(component)};
    const ids = ${JSON.stringify(ids)};
    function Fixture() {
      const [state, setState] = useState({scope:"a", visible:true, lang:"en", direct:true});
      window.selectScope = (scope, direct=false) => flushSync(() => setState(s => ({...s, scope, direct})));
      window.showPickers = visible => flushSync(() => setState(s => ({...s, visible})));
      window.setLanguage = lang => flushSync(() => setState(s => ({...s, lang})));
      useLayoutEffect(() => { window.committedText = document.getElementById("root").textContent; }, [state]);
      if (!state.visible) return null;
      const a = state.scope === "a", empty = state.scope === "";
      return <>
        <BedPicker id="bed" ward={empty?"":a?ids.a:ids.b} value={state.direct?(a?ids.bedA:ids.bedB):""} onChange={() => {}} lang={state.lang}/>
        <NotePicker id="note" patient={empty?"":a?ids.a:ids.b} encounter={empty?"":a?ids.ea:ids.eb} value={state.direct?(a?ids.noteA:ids.noteB):""} onChange={() => {}} lang={state.lang}/>
      </>;
    }
    createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>);
  `);
  await new Promise((resolve, reject) => webpack({
    mode: "development", entry, output: {path: temporary, filename: "bundle.js"},
    module: {rules: [{test: /\.tsx?$/, use: loader}, {test: /\.css$/, use: css}]},
    resolve: {extensions: [".tsx", ".ts", ".mjs", ".js"], modules: [path.join(root, "node_modules"), "node_modules"], alias: {react, "react-dom": reactDom}},
    devtool: false, performance: {hints: false}
  }, (error, stats) => error || stats.hasErrors() ? reject(error || Error(stats.toString({all: false, errors: true}))) : resolve()));

  browser = await chromium.launch({headless: true, executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe"});
  const page = await browser.newPage();
  page.on("pageerror", error => errors.push(error.name));
  // Expose deterministic completion markers for the controlled synthetic reads.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.finishedReads = 0;
    window.fetch = async (...args) => {
      try {
        const response = await original(...args);
        await response.clone().text();
        return response;
      } finally { window.finishedReads++; }
    };
  });
  await page.route("https://scoped-pickers.fixture/**", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === "/") {
      await route.fulfill({contentType: "text/html", body: '<!doctype html><html><meta charset="utf-8"><div id="root"></div></html>'});
      return;
    }
    assert.equal(request.method(), "GET", "the fixture must never send a clinical command");
    const bed = url.pathname.includes("/board/"), a = url.pathname.includes(ids.a);
    const held = gate;
    if (held && held.scope === (a ? "a" : "b")) {
      held.started.add(bed ? "bed" : "note");
      if (held.started.size === 2) held.bothStarted.resolve();
      await held.release.promise;
    }
    const responseMode = held?.mode || mode;
    if (responseMode === "network") { await route.abort("failed"); return; }
    if (/^status-/.test(responseMode)) {
      await route.fulfill({status: Number(responseMode.split("-")[1]), json: {error: "synthetic_refusal"}});
      return;
    }
    if (responseMode === "bad-json") { await route.fulfill({body: "{", contentType: "application/json"}); return; }
    if (responseMode === "malformed") { await route.fulfill({json: {}}); return; }
    if (bed) {
      const row = {bedId: a ? ids.bedA : ids.bedB, bed: a ? "SYNTHETIC BED ALPHA" : "SYNTHETIC BED BETA", status: "IN_SERVICE", assignmentId: null};
      if (responseMode === "out-of-service") row.status = "OUT_OF_SERVICE";
      if (responseMode === "occupied") row.assignmentId = ids.ea;
      if (responseMode === "unknown-service-state") row.status = "UNKNOWN";
      if (responseMode === "invalid-assignment") row.assignmentId = "";
      const beds = responseMode === "empty" ? [] : [row];
      await route.fulfill({json: {beds}});
    } else {
      const notes = responseMode === "empty" ? [] : [{id: a ? ids.noteA : ids.noteB, title: a ? "SYNTHETIC NOTE ALPHA" : "SYNTHETIC NOTE BETA", status: "DRAFT", confidential: false}];
      await route.fulfill({json: {patientId: responseMode === "wrong-scope" ? ids.a : a ? ids.a : ids.b, encounterId: a ? ids.ea : ids.eb, data: {notes}}});
    }
  });
  await page.goto("https://scoped-pickers.fixture/");
  await page.addScriptTag({content: await readFile(path.join(temporary, "bundle.js"), "utf8")});
  const bedOption = scope => page.locator(`#bed option[value="${scope === "a" ? ids.bedA : ids.bedB}"]`);
  const noteOption = scope => page.locator(`#note option[value="${scope === "a" ? ids.noteA : ids.noteB}"]`);
  const ready = async scope => {
    await page.getByRole("option", {name: `SYNTHETIC BED ${scope === "a" ? "ALPHA" : "BETA"}`, exact: true}).waitFor({state: "attached"});
    await page.getByRole("option", {name: `SYNTHETIC NOTE ${scope === "a" ? "ALPHA" : "BETA"} · Draft`, exact: true}).waitFor({state: "attached"});
  };
  const startGate = (scope, responseMode = "normal") => {
    gate = {scope, mode: responseMode, started: new Set(), bothStarted: deferred(), release: deferred()};
    return gate;
  };
  const settleReleased = async (hold, before) => {
    hold.release.resolve();
    await page.waitForFunction(count => window.finishedReads >= count + 2, before);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const assertNoTitles = async () => {
    assert.equal(await page.getByRole("option", {name: /SYNTHETIC (BED|NOTE)/}).count(), 0);
  };

  await ready("a");
  assert.equal(await page.locator("#bed").inputValue(), ids.bedA);
  assert.equal(await page.locator("#note").inputValue(), ids.noteA);
  assertionGroups++;

  // A new target must hide old labels in the same commit, before passive effects.
  let hold = startGate("b");
  await page.evaluate(() => window.selectScope("b", true));
  const committed = await page.evaluate(() => window.committedText);
  if (process.argv.includes("--baseline-note")) assert.ok(!committed.includes("SYNTHETIC NOTE ALPHA"), "old note title visible under new encounter at commit");
  assert.ok(!committed.includes("SYNTHETIC BED ALPHA"), "old bed visible under new ward at commit");
  assert.ok(!committed.includes("SYNTHETIC NOTE ALPHA"), "old note title visible under new encounter at commit");
  assert.equal(await page.locator("#bed").isDisabled(), true);
  assert.equal(await page.locator("#note").isDisabled(), true);
  await hold.bothStarted.promise;
  assertionGroups++;
  hold.release.resolve(); gate = null;
  await ready("b");
  assert.equal(await page.locator("#bed").inputValue(), ids.bedB);
  assert.equal(await page.locator("#note").inputValue(), ids.noteB);
  assertionGroups++;

  // A slow A result must not replace a newer completed B result.
  hold = startGate("a");
  await page.evaluate(() => window.selectScope("a"));
  await hold.bothStarted.promise;
  await page.evaluate(() => window.selectScope("b"));
  await ready("b");
  const beforeStale = await page.evaluate(() => window.finishedReads);
  await settleReleased(hold, beforeStale); gate = null;
  await ready("b");
  assert.equal(await bedOption("a").count(), 0);
  assert.equal(await noteOption("a").count(), 0);
  assertionGroups++;

  // Every refusal, failed fetch, malformed JSON and malformed body clears prior options.
  for (const failure of ["status-401", "status-403", "status-404", "status-503", "network", "bad-json", "malformed"]) {
    mode = "normal";
    await page.evaluate(() => window.selectScope("a")); await ready("a");
    mode = failure;
    await page.evaluate(() => window.selectScope("b"));
    await page.getByText("Bed list unavailable.", {exact: true}).waitFor();
    await page.getByText("Note index unavailable, or access refused.", {exact: true}).waitFor();
    await assertNoTitles();
    assert.equal(await page.locator("#bed").isDisabled(), true);
    assert.equal(await page.locator("#note").isDisabled(), true);
    assertionGroups++;
  }

  mode = "normal";
  await page.evaluate(() => window.selectScope("a")); await ready("a");
  mode = "wrong-scope";
  await page.evaluate(() => window.selectScope("b"));
  await page.getByText("Note index unavailable, or access refused.", {exact: true}).waitFor();
  assert.equal(await noteOption("b").count(), 0);
  assertionGroups++;

  mode = "normal";
  await page.evaluate(() => window.selectScope("a")); await ready("a");
  mode = "empty";
  await page.evaluate(() => window.selectScope("b"));
  await page.getByText("No free bed in this ward.", {exact: true}).waitFor();
  await page.getByText("No notes for this encounter.", {exact: true}).waitFor();
  await assertNoTitles(); assertionGroups++;

  for (const bedState of ["out-of-service", "occupied", "unknown-service-state", "invalid-assignment"]) {
    mode = "normal";
    await page.evaluate(() => window.selectScope("a")); await ready("a");
    const baselineReads = await page.evaluate(() => window.finishedReads);
    mode = bedState;
    await page.evaluate(() => window.selectScope("b"));
    await page.waitForFunction(count => window.finishedReads >= count + 2, baselineReads);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await bedOption("b").count(), 0, `${bedState} must never offer a free bed`);
    const invalid = bedState === "unknown-service-state" || bedState === "invalid-assignment";
    await page.getByText(invalid ? "Bed list unavailable." : "No free bed in this ward.", {exact: true}).waitFor();
    assert.equal(await page.locator("#bed").isDisabled(), invalid);
    assertionGroups++;
  }

  mode = "normal";
  await page.evaluate(() => window.selectScope("a")); await ready("a");
  hold = startGate("b");
  await page.evaluate(() => window.selectScope("b")); await hold.bothStarted.promise;
  await page.evaluate(() => window.showPickers(false));
  const beforeUnmount = await page.evaluate(() => window.finishedReads);
  await settleReleased(hold, beforeUnmount); gate = null;
  assert.equal(await page.locator("select").count(), 0);
  await page.evaluate(() => window.showPickers(true)); await ready("b");
  assertionGroups++;

  await page.evaluate(() => window.selectScope(""));
  await assertNoTitles();
  assert.equal(await page.locator("#bed").isDisabled(), true);
  assert.equal(await page.locator("#note").isDisabled(), true);
  await page.evaluate(() => window.setLanguage("fr"));
  await page.getByText("Choisissez d'abord un service.", {exact: true}).waitFor();
  await page.getByText("Choisissez d'abord la consultation.", {exact: true}).waitFor();
  assertionGroups++;
  assert.deepEqual(errors, []); assertionGroups++;
  console.log(JSON.stringify({assertionGroups, browser: browser.version(), reactMode: "development StrictMode", clinicalWrites: 0, liveHospitalIntegration: false}));
} finally {
  gate?.release.resolve();
  await browser?.close();
  await rm(temporary, {recursive: true, force: true});
}
