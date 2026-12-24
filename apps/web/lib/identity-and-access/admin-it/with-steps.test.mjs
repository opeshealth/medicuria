// The state a record shows is the state its own service reports. A line of its history never replaces it (audit 08-03, 08-05, 09-03).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {SPEC} from "./spec.ts";
import {optionCode, savedWords} from "./model.ts";

const here = new URL(".", import.meta.url);
const ctx = {lang: "en", who: x => "who:" + x, patient: String};
const row = (key, st, v, x = {}) => ({key, st, v, log: [], files: [], ...x});

/** with-steps.ts run as the page runs it, over a register whose service reports `items` and an operations service that kept `steps`. */
async function shown(register, items, steps, raw = {}) {
  const ts = createRequire(new URL("../../../package.json", here))("typescript");
  const s = v => v == null ? "" : String(v);
  const stubs = {
    "../spec.ts": {SPEC}, "../model.ts": {optionCode, savedWords}, "../../../uuid": {uuidV4: () => "00000000-0000-4000-8000-000000000001"},
    "../../../app-shell/viewer-access": {mayRead: () => true},
    "../../../facility-configuration/api": {OperationsError: class extends Error {}, call: async () => steps},
    "./shared": {row, s, UUID: /^$/, when: s}, "./operations-calls": {opsOnce: async () => ({ok: true})},
  };
  const module = {exports: {}};
  const js = ts.transpileModule(readFileSync(new URL("bindings/with-steps.ts", here), "utf8"),
    {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText;
  new Function("require", "module", "exports", js)(name => stubs[name], module, module.exports);
  const binding = module.exports.withSteps(register, {read: async () => ({ok: true, items}), map: r => row(r.key, r.st, {...r.v}), why: ["", ""], ...raw});
  return (await binding.read()).items.map(r => binding.map(r, ctx));
}
/** Steps in the order they were taken; the service answers the newest first. */
const history = (...taken) => taken.map(([recordRef, step, fromState, toState, values = {}], i) =>
  ({stepId: "s" + i, recordRef, step, fromState, toState, values, reason: "a reason", actorId: "a1", recordedAt: "2026-12-2" + i + "T10:00:00Z"})).reverse();

test("a step the system does not carry out leaves the state and the values of the record as its service reports them", async () => {
  for (const [register, st, step, to] of [["requests", "ACTIVE", "end", "CLOSED"], ["privileges", "ACTIVE", "revoke", "RETIRED"],
    ["privileges", "ACTIVE", "renew", "SUBMITTED"], ["services", "SUBMITTED", "ok", "PUBLISHED"], ["publications", "SUBMITTED", "ok", "PUBLISHED"],
    ["facility", "DRAFT", "use", "ACTIVE"], ["devices", "FAILED", "fix", "ACTIVE"], ["integration", "FAILED", "hold", "HELD"]]) {
    const [r] = await shown(register, [{key: "k1", st, v: {name: "true", to: "31/12/2026"}}], history(["k1", step, st, to, {name: "typed", to: "typed"}]));
    assert.equal(r.st, st, register + "." + step);
    assert.deepEqual(r.v, {name: "true", to: "31/12/2026"}, register + "." + step);
    assert.equal(r.log.length, 1, "the line stays in the history");
  }
});

test("no drawn step of any register changes the state, except the few whose record is kept only here", async () => {
  const changed = [];
  for (const [register, sc] of Object.entries(SPEC.screens)) for (const a of sc.acts ?? []) for (const from of a.from) {
    if (!a.to || a.to === from) continue;
    const [r] = await shown(register, [{key: "k1", st: from, v: {}}], history(["k1", a.id, from, a.to]));
    if (r.st !== from) changed.push(register + "." + a.id);
  }
  assert.deepEqual([...new Set(changed)].sort(), ["emergency.close", "fleet.done", "fleet.move", "publications.send", "reviews.keep", "services.send", "sessions.free", "sessions.lost"]);
});

test("a decision kept only here is shown, until the service itself reports another state", async () => {
  const kept = history(["k1", "keep", "OPEN", "DONE"]);
  assert.equal((await shown("reviews", [{key: "k1", st: "OPEN", v: {}}], kept))[0].st, "DONE");
  assert.equal((await shown("reviews", [{key: "k1", st: "CLOSED", v: {}}], kept))[0].st, "CLOSED", "the access was removed since");
  const moved = history(["k1", "move", "ACTIVE", "HELD", {to: "Douala"}], ["k1", "done", "HELD", "ACTIVE"]);
  assert.equal((await shown("fleet", [{key: "k1", st: "ACTIVE", v: {}}], moved.slice(1)))[0].st, "HELD");
  assert.equal((await shown("fleet", [{key: "k1", st: "ACTIVE", v: {}}], moved))[0].st, "ACTIVE");
  const [cell] = await shown("fleet", [{key: "k1", st: "ACTIVE", v: {qual: ""}}], history(["k1", "qual", "ACTIVE", "ACTIVE", {ev: "report 12"}]));
  assert.equal(cell.v.qual, "report 12", "the qualification is kept only here");
});

test("a blocked device stays Held although its session has ended, and is free after Unblock", async () => {
  const ended = [{key: "k1", st: "CLOSED", v: {}}];
  const steps = history(["k1", "lost", "ACTIVE", "HELD"], ["k1", "free", "HELD", "CLOSED"]);
  assert.equal((await shown("sessions", ended, steps.slice(1)))[0].st, "HELD");
  assert.equal((await shown("sessions", ended, steps))[0].st, "CLOSED");
});

test("a record that exists only in the register shows its latest step", async () => {
  const steps = history(["r1", "start", null, "DRAFT", {name: "Room 4"}], ["r1", "use", "DRAFT", "ACTIVE"]);
  const [r] = await shown("locations", [], steps);
  assert.deepEqual([r.st, r.v.name, r.log.length], ["ACTIVE", "Room 4", 2]);
});
