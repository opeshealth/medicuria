/**
 * Choosing a patient and visit, in a real browser with slow and failing answers: details of the previous patient never show under the new
 * one.
 * Needs Chrome and the installed web packages; it builds the page itself and contacts no service.
 */
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {mkdtemp, readFile, writeFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root = path.resolve(process.env.PICKER_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const require = createRequire(path.join(root, "package.json"));
const playwright = require(process.env.PLAYWRIGHT_CORE_PATH || "playwright-core");
const webpack = require("next/dist/compiled/webpack/webpack").webpack;
const temporary = await mkdtemp(path.join(tmpdir(), "medicuria-shared-picker-scope-"));
const reactRoot = path.dirname(require.resolve("react/package.json", {paths: [path.join(root, "apps/web")]}));
const reactDomRoot = path.dirname(require.resolve("react-dom/package.json", {paths: [path.join(root, "apps/web")]}));
const patientAlpha = "11111111-1111-4111-8111-111111111111";
const patientBeta = "22222222-2222-4222-8222-222222222222";
const encounterAlpha = "33333333-3333-4333-8333-333333333333";
const encounterBeta = "44444444-4444-4444-8444-444444444444";
const callbacks = [];
const errors = [];
const passedCases = [];
const heldRequests = new Map();
let browser;
let closing = false;
let responseMode = "normal";
let denialStatus = 403;

function deferred() {
 let resolve;
 const promise = new Promise(done => { resolve = done; });
 return {promise, resolve};
}

function holdPatientRequests(patient) {
 const gates = ["detail", "encounters"].map(kind => {
  const gate = deferred();
  heldRequests.set(`${kind}:${patient}`, gate);
  return {kind, gate};
 });
 return () => {
  for (const {kind, gate} of gates) {
   heldRequests.delete(`${kind}:${patient}`);
   gate.resolve();
  }
 };
}

try {
 const loader = path.join(temporary, "typescript-loader.cjs");
 const entry = path.join(temporary, "fixture.tsx");
 const component = path.join(temporary, "pickers.tsx");
 const observedClient = path.join(temporary, "observed-clinical-bff.ts");
 const realClient = path.join(root, "apps/web/lib/clinical-bff.ts");
 const pickerSource = process.env.PICKER_SOURCE || path.join(root, "apps/web/components/shared-pickers/pickers.tsx");
 await writeFile(component, (await readFile(pickerSource, "utf8"))
  .replace('"../../lib/clinical-bff"', JSON.stringify(observedClient)).replace(/from "(\.\.?\/[^"]+)"/g, (_, file) => "from " + JSON.stringify(path.resolve(root, "apps/web/components/shared-pickers", file))));
 // Observe the actual BFF promise without replacing its fetch, result, or error policy.
 // React.act can then drain the precise request's consumer updates, including a
 // stale/unmounted consumer that correctly produces no DOM or callback change.
 await writeFile(observedClient, `
import {bff as realBff} from ${JSON.stringify(realClient)};
export * from ${JSON.stringify(realClient)};
export function bff(...args) {
 const promise = realBff(...args);
 window.pickerRequests.push({patient: args[2].split("/").pop(), promise});
 return promise;
}
`);
 const css = path.join(temporary, "css.cjs");
 await writeFile(css, 'module.exports=()=>"export default new Proxy({},{get:(_,key)=>String(key)});";');
 await writeFile(loader, `
const ts = require(${JSON.stringify(require.resolve("typescript"))});
module.exports = function(source) {
 return ts.transpileModule(source, {
  fileName: this.resourcePath,
  compilerOptions: {
   target: ts.ScriptTarget.ES2022,
   module: ts.ModuleKind.ESNext,
   jsx: ts.JsxEmit.ReactJSX,
   esModuleInterop: true
  }
 }).outputText;
};
`);
 await writeFile(entry, `
import React, {act, useState, useCallback, useLayoutEffect} from "react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {PatientPicker, EncounterPicker} from ${JSON.stringify(component)};
window.IS_REACT_ACT_ENVIRONMENT = true;
window.pickerRequests = [];
window.callbackReports = [];
window.flushPickerRequests = async patient => {
 await act(async () => {
  const requests = window.pickerRequests.filter(request => !patient || request.patient === patient);
  await Promise.allSettled(requests.map(request => request.promise));
 });
 await Promise.all(window.callbackReports);
};
function Fixture() {
 const [selection, setSelection] = useState({
  patient: ${JSON.stringify(patientAlpha)},
  encounter: ${JSON.stringify(encounterAlpha)},
  show: true,
  language: "en"
 });
 window.choosePatient = (patient, encounter = "") => act(() => {
  flushSync(() => setSelection(value => ({...value, patient, encounter})));
 });
 window.showPickers = show => act(() => {
  flushSync(() => setSelection(value => ({...value, show})));
 });
 window.chooseLanguage = language => act(() => {
  flushSync(() => setSelection(value => ({...value, language})));
 });
 useLayoutEffect(() => {
  // Every patient of the facility is named in the list to choose from; what must never lag behind is what is said about the chosen one.
  const shown = document.getElementById("root").cloneNode(true);
  shown.querySelectorAll("#patient option").forEach(option => { if (!option.value || option.value !== selection.patient) option.remove(); });
  window.committedPickerText = shown.textContent;
 }, [selection]);
 const loaded = useCallback(rows => {
  window.callbackReports.push(window.record(rows));
 }, []);
 if (!selection.show) return null;
 return <>
  <PatientPicker id="patient" value={selection.patient}
   onChange={patient => window.choosePatient(patient)} lang={selection.language}/>
  <EncounterPicker id="encounter" patient={selection.patient} value={selection.encounter}
   onChange={encounter => setSelection(value => ({...value, encounter}))}
   onLoaded={loaded} lang={selection.language}/>
 </>;
}
act(() => createRoot(document.getElementById("root")).render(<React.StrictMode><Fixture/></React.StrictMode>));
`);
 await new Promise((resolve, reject) => webpack({
  mode: "development",
  entry,
  output: {path: temporary, filename: "bundle.js"},
  module: {rules: [{test: /\.tsx?$/, use: loader}, {test: /\.css$/, use: css}]},
  resolve: {
   extensions: [".tsx", ".ts", ".mjs", ".js"],
   modules: [path.join(root, "node_modules"), "node_modules"],
   alias: {react: reactRoot, "react-dom": reactDomRoot}
  },
  devtool: false,
  performance: {hints: false}
 }, (error, stats) => error || stats.hasErrors()
  ? reject(error || Error(stats.toString({all: false, errors: true})))
  : resolve()));

 browser = await playwright.chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: "chrome"})
 });
 const page = await browser.newPage();
 page.setDefaultTimeout(10000);
 page.on("pageerror", error => errors.push(error.name));
 await page.exposeFunction("record", rows => callbacks.push(rows));
 await page.route("https://picker.fixture/**", async route => {
  try {
   const url = new URL(route.request().url());
   if (url.pathname === "/") {
    await route.fulfill({contentType: "text/html", body: '<!doctype html><html><meta charset="utf-8"><div id="root"></div></html>'});
    return;
   }
   if (url.pathname.endsWith("/page")) {
    await route.fulfill({json: {items: [patientAlpha, patientBeta].map(patientId => ({patientId, identityStatus: "VERIFIED"}))}});
    return;
   }
   const patient = url.pathname.split("/").pop();
   const encounters = url.pathname.includes("encounter-worklist-patient");
   // Snapshot each response contract at request start; a later scenario cannot
   // change the meaning of an already held response.
   const mode = responseMode;
   const status = denialStatus;
   const body = encounters ? {
    items: [{
     patientId: mode === "wrong" ? patientAlpha : patient,
     encounterId: patient === patientAlpha ? encounterAlpha : encounterBeta,
     stage: "ACTIVE", revision: 1, startedAt: null, updatedAt: "2026-11-29T00:00:00Z"
    }]
   } : {legalName: patient === patientAlpha ? "SYNTHETIC ALPHA" : "SYNTHETIC BETA", dateOfBirth: null};
   const held = heldRequests.get(`${encounters ? "encounters" : "detail"}:${patient}`);
   if (held) await held.promise;
   if (closing) return;
   await route.fulfill(mode === "denied" ? {status, json: {error: "denied"}} : {json: body});
  } catch (error) {
   if (!closing) throw error;
  }
 });
 await page.goto("https://picker.fixture/");
 await page.addScriptTag({content: await readFile(path.join(temporary, "bundle.js"), "utf8")});

 const encounterOption = encounter => page.locator(`#encounter option[value="${encounter}"]`);
 const detailText = patient => page.getByText(patient === patientAlpha ? "SYNTHETIC ALPHA" : "SYNTHETIC BETA", {exact: true});
 const isPatientRequest = (request, patient, encounters) => {
  const suffix = encounters ? `/encounter-worklist-patient/${patient}` : `/read/${patient}`;
  return request.method() === "GET" && new URL(request.url()).pathname.endsWith(suffix);
 };
 async function changePatient(patient, encounter = "") {
  const detailStarted = page.waitForRequest(request => isPatientRequest(request, patient, false));
  const encountersStarted = page.waitForRequest(request => isPatientRequest(request, patient, true));
  await page.evaluate(({patient, encounter}) => window.choosePatient(patient, encounter), {patient, encounter});
  return Promise.all([detailStarted, encountersStarted]);
 }
 async function completeRequests(requests, patient) {
  for (const request of requests) {
   const response = await request.response();
   assert.ok(response, "each observed request receives a fixture response");
   assert.equal(await response.finished(), null, "each fixture response finishes without a network error");
  }
  await page.evaluate(patient => window.flushPickerRequests(patient), patient);
 }
 async function ready(patient, encounter) {
  await detailText(patient).waitFor();
  await encounterOption(encounter).waitFor({state: "attached"});
  await page.evaluate(patient => window.flushPickerRequests(patient), patient);
 }

 await ready(patientAlpha, encounterAlpha);
 assert.equal(await page.locator("#encounter").inputValue(), encounterAlpha);
 passedCases.push("initial matching patient and encounter");

 const releaseBeta = holdPatientRequests(patientBeta);
 const betaRequests = await changePatient(patientBeta, encounterBeta);
 assert.ok(!(await page.evaluate(() => window.committedPickerText)).includes("SYNTHETIC ALPHA"), "old detail under new patient at commit");
 assert.equal(await encounterOption(encounterAlpha).count(), 0, "old encounters under new patient");
 assert.equal(await page.locator("#encounter").isDisabled(), true);
 passedCases.push("context switch immediately clears old detail and encounters");

 releaseBeta();
 await completeRequests(betaRequests, patientBeta);
 await ready(patientBeta, encounterBeta);
 assert.equal(await page.locator("#encounter").inputValue(), encounterBeta);
 passedCases.push("matching replacement responses populate the new context");

 const releaseStaleAlpha = holdPatientRequests(patientAlpha);
 const staleAlphaRequests = await changePatient(patientAlpha);
 const currentBetaRequests = await changePatient(patientBeta);
 await completeRequests(currentBetaRequests, patientBeta);
 await ready(patientBeta, encounterBeta);
 const callbacksBeforeStaleResponse = callbacks.length;
 releaseStaleAlpha();
 await completeRequests(staleAlphaRequests, patientAlpha);
 assert.equal(await encounterOption(encounterAlpha).count(), 0);
 assert.equal(await detailText(patientAlpha).count(), 0);
 assert.equal(callbacks.length, callbacksBeforeStaleResponse, "stale callback");
 passedCases.push("completed stale responses cannot repopulate or notify");

 responseMode = "denied";
 let requests = await changePatient(patientAlpha);
 await completeRequests(requests, patientAlpha);
 await page.getByText("Your job does not open the list of visits, or this is not one of your patients.", {exact: true}).waitFor();
 assert.equal(await page.locator("#encounter option").count(), 1);
 assert.deepEqual(callbacks.at(-1), []);
 assert.equal(await detailText(patientBeta).count(), 0);
 passedCases.push("403 refusal clears encounter choices and patient detail");

 for (const status of [401, 404]) {
  denialStatus = status;
  const callbacksBeforeDenial = callbacks.length;
  requests = await changePatient(patientBeta);
  await completeRequests(requests, patientBeta);
  assert.equal(callbacks.length, callbacksBeforeDenial + 1, "new denial publishes its own empty callback");
  await page.getByText(status === 401 ? "Hospital sign-in required." : "Your job does not open the list of visits, or this is not one of your patients.", {exact: true}).waitFor();
  assert.equal(await page.locator("#encounter").isDisabled(), true);
  assert.equal(await page.locator("#encounter option").count(), 1);
  assert.deepEqual(callbacks.at(-1), []);
  requests = await changePatient(patientAlpha);
  await completeRequests(requests, patientAlpha);
  passedCases.push(`${status} refusal completes before the next scenario`);
 }

 responseMode = "wrong";
 requests = await changePatient(patientBeta);
 await completeRequests(requests, patientBeta);
 await page.getByText("Encounter list unavailable.", {exact: true}).waitFor();
 assert.equal(await encounterOption(encounterBeta).count(), 0);
 assert.deepEqual(callbacks.at(-1), []);
 passedCases.push("wrong-patient response is rejected");

 responseMode = "normal";
 const releaseUnmountedAlpha = holdPatientRequests(patientAlpha);
 const unmountedRequests = await changePatient(patientAlpha);
 await page.evaluate(() => window.showPickers(false));
 const callbacksBeforeUnmountedResponse = callbacks.length;
 releaseUnmountedAlpha();
 await completeRequests(unmountedRequests, patientAlpha);
 assert.equal(callbacks.length, callbacksBeforeUnmountedResponse);
 passedCases.push("completed responses after unmount cannot notify");

 const remountDetail = page.waitForRequest(request => isPatientRequest(request, patientAlpha, false));
 const remountEncounters = page.waitForRequest(request => isPatientRequest(request, patientAlpha, true));
 await page.evaluate(() => window.showPickers(true));
 await completeRequests(await Promise.all([remountDetail, remountEncounters]), patientAlpha);
 await ready(patientAlpha, encounterAlpha);
 const translatedList = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/page"));
 const translatedEncounters = page.waitForRequest(request => isPatientRequest(request, patientAlpha, true));
 await page.evaluate(() => window.chooseLanguage("fr"));
 await completeRequests(await Promise.all([translatedList, translatedEncounters]));
 await page.getByRole("button", {name: "Rechercher", exact: true}).waitFor();
 passedCases.push("French labels survive remount and refreshed requests");

 assert.deepEqual(errors, []);
 passedCases.push("no browser runtime errors");
 assert.equal(passedCases.length, 11);
 console.log(JSON.stringify({assertionGroups: passedCases.length, cases: passedCases, react: "real-development-StrictMode", browser: browser.version(), clinicalWrites: 0, liveHospitalIntegration: false}));
} finally {
 closing = true;
 for (const gate of heldRequests.values()) gate.resolve();
 await browser?.close();
 await rm(temporary, {recursive: true, force: true});
}
