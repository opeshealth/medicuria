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
const temporary = await mkdtemp(path.join(tmpdir(), "synqoria-shared-picker-scope-"));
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
let listStatus = 200;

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
  .replace('"../../lib/clinical-bff"', JSON.stringify(observedClient)));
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
  window.committedPickerText = document.getElementById("root").textContent;
 }, [selection]);
 const loaded = useCallback(rows => {
  window.callbackReports.push(window.record(rows));
 }, []);
 const [reference, setReference] = useState({mode: "", value: ""});
 window.showReference = mode => act(() => {
  flushSync(() => setReference({mode, value: ""}));
 });
 if (!selection.show) return null;
 if (reference.mode) return <>
  <PatientPicker key={reference.mode} id="booking" label="Verified patient UUID" referenceEntry={reference.mode !== "off"}
   value={reference.value} onChange={value => setReference(current => ({...current, value}))}/>
  <output id="reference-value">{reference.value}</output>
 </>;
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
  module: {rules: [{test: /\.tsx?$/, use: loader}]},
  resolve: {
   extensions: [".tsx", ".ts", ".js"],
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
   if (url.pathname.endsWith("/page") && listStatus !== 200) {
    await route.fulfill({status: listStatus, json: {error: "denied"}});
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
 await page.getByText("Your role cannot list encounters, or the patient is outside your care scope.", {exact: true}).waitFor();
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
  await page.getByText(status === 401 ? "Hospital sign-in required." : "Your role cannot list encounters, or the patient is outside your care scope.", {exact: true}).waitFor();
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
 await page.getByRole("button", {name: "Rechercher par nom", exact: true}).waitFor();
 passedCases.push("French labels survive remount and refreshed requests");

 // M02 booking: a role the registry refuses (403) may type the reference its independent proof names; nothing else opens the field.
 const referenceInput = page.getByLabel("Verified patient UUID", {exact: true});
 const listNotes = {200: null, 401: "Hospital sign-in required.", 503: "Patient list unavailable.", 403: "Your role cannot list patients."};
 for (const [mode, status, shown] of [["off", 403, 0], ["listed", 200, 0], ["signed-out", 401, 0], ["outage", 503, 0], ["refused", 403, 1]]) {
  listStatus = status;
  const list = page.waitForRequest(request => new URL(request.url()).pathname.endsWith("/page"));
  await page.evaluate(mode => window.showReference(mode), mode);
  await completeRequests([await list]);
  if (listNotes[status]) await page.getByText(listNotes[status], {exact: true}).waitFor();
  else await page.locator(`#booking option[value="${patientAlpha}"]`).waitFor({state: "attached"});
  assert.equal(await referenceInput.count(), shown, `reference entry after ${mode}`);
 }
 responseMode = "denied";
 denialStatus = 403;
 await referenceInput.fill("not-a-reference");
 assert.equal(await page.locator("#reference-value").textContent(), "");
 await referenceInput.fill(patientBeta);
 await page.waitForFunction(expected => document.getElementById("reference-value").textContent === expected, patientBeta);
 await referenceInput.fill(patientBeta.slice(0, -1));
 await page.waitForFunction(() => document.getElementById("reference-value").textContent === "");
 passedCases.push("verified reference entry opens only on a registry 403 and rejects malformed input");

 assert.deepEqual(errors, []);
 passedCases.push("no browser runtime errors");
 assert.equal(passedCases.length, 12);
 console.log(JSON.stringify({assertionGroups: passedCases.length, cases: passedCases, react: "real-development-StrictMode", browser: browser.version(), clinicalWrites: 0, liveHospitalIntegration: false}));
} finally {
 closing = true;
 for (const gate of heldRequests.values()) gate.resolve();
 await browser?.close();
 await rm(temporary, {recursive: true, force: true});
}
