// Mounts the real StaffHome.tsx on a small hook runtime with React Native replaced by plain elements. It proves state and request behaviour, not device rendering.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
const ts = createRequire(import.meta.url)("typescript");

let cur = null, dirty = false;
const changed = (a, b) => !a || !b || a.length !== b.length || a.some((x, i) => !Object.is(x, b[i]));
const slot = make => { const i = cur.i++; return cur.slots[i] ??= make(); };
const useEffect = (fn, deps) => { const s = slot(() => ({})); if (changed(s.deps, deps)) { s.deps = deps; cur.effects.push(() => { s.off?.(); s.off = fn(); }); } };
const useState = init => {
 const me = cur, s = slot(() => ({ v: typeof init === "function" ? init() : init }));
 s.set ??= x => { if (me.gone) return; const n = typeof x === "function" ? x(s.v) : x; if (!Object.is(n, s.v)) { s.v = n; dirty = true; } };
 return [s.v, s.set];
};
const useMemo = (fn, deps) => { const s = slot(() => ({})); if (changed(s.deps, deps)) { s.deps = deps; s.v = fn(); } return s.v; };
globalThis.__miniReact = {
 Fragment: "fragment", createElement: (type, props, ...kids) => ({ type, key: props?.key, props: { ...props, children: kids.length > 1 ? kids : kids[0] } }),
 useState, useEffect, useMemo, useCallback: (fn, deps) => useMemo(() => fn, deps), useRef: v => slot(() => ({ current: v })),
 useSyncExternalStore: (_sub, get) => get()
};
const js = source => ({ format: "module", shortCircuit: true, source });
registerHooks({
 resolve(spec, ctx, next) {
  if (spec === "react" || spec === "react-native") return { url: "stub:" + spec, shortCircuit: true };
  if (spec.startsWith("./") && ctx.parentURL?.endsWith(".tsx") && !/\.tsx?$/.test(spec)) return { url: new URL(spec + ".tsx", ctx.parentURL).href, shortCircuit: true };
  return next(spec, ctx);
 },
 load(url, ctx, next) {
  if (url === "stub:react") return js("const R=globalThis.__miniReact;export default R;export const {useState,useEffect,useMemo,useCallback,useRef,useSyncExternalStore}=R;");
  if (url === "stub:react-native") return js("export const View='View',Text='Text',Pressable='Pressable',TextInput='TextInput',StyleSheet={create:s=>s};");
  if (url.endsWith(".tsx")) return js(ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText);
  return next(url, ctx);
 }
});
const { StaffHome } = await import("../ui/StaffHome.tsx");
const { dict } = await import("../src/i18n.ts");

function mount(type, props) {
 const live = new Map();
 let host = [];
 const render = () => {
  for (let n = 0; n < 50; n++) {
   dirty = false; host = [];
   const seen = new Set(), effects = [];
   const walk = (e, path) => {
    if (Array.isArray(e)) return e.forEach((x, i) => walk(x, path + "." + (x?.key ?? i)));
    if (e === null || e === undefined || typeof e === "boolean") return;
    if (typeof e !== "object") { host.push({ type: "#text", text: String(e) }); return; }
    const p = path + "/" + (e.key ?? "") + ":" + (typeof e.type === "function" ? e.type.name : e.type);
    if (typeof e.type === "function") {
     const f = live.get(p) ?? { slots: [] };
     live.set(p, f); seen.add(p);
     cur = Object.assign(f, { i: 0, effects });
     return walk(e.type(e.props), p);
    }
    if (e.type !== "fragment") host.push(e);
    walk(e.props.children, p);
   };
   walk({ type, props }, "");
   for (const [p, f] of live) if (!seen.has(p)) { f.gone = true; f.slots.forEach(s => s.off?.()); live.delete(p); }
   effects.forEach(fn => fn());
   if (!dirty) return;
  }
  assert.fail("render loop");
 };
 const label = e => [e.props.children].flat(9).map(x => typeof x === "object" && x ? label(x) : x ?? "").join("");
 const buttons = l => host.filter(e => e.type === "Pressable" && label(e) === l);
 const input = l => host.find(e => e.type === "TextInput" && e.props.accessibilityLabel === l).props;
 const ui = {
  settle: async () => { for (let i = 0; i < 30; i++) { await new Promise(r => setImmediate(r)); if (dirty) render(); } },
  text: () => host.filter(e => e.type === "#text").map(e => e.text).join("|"),
  has: l => buttons(l).length > 0,
  enabled: l => !buttons(l)[0].props.disabled,
  selected: () => host.filter(e => e.type === "Pressable" && e.props.accessibilityState?.selected).map(label),
  press: l => { const b = buttons(l)[0]; assert.ok(b, "no button " + l); assert.ok(!b.props.disabled, l + " is disabled"); b.props.onPress(); render(); },
  tap: async l => { ui.press(l); await ui.settle(); },
  type: async (l, v) => { input(l).onChangeText(v); render(); await ui.settle(); },
  value: l => input(l).value
 };
 render();
 return ui;
}

const t = dict.en;
const head = (recordType, recordKey, o = {}) => ({ id: recordType + recordKey, recordType, recordKey, ownershipEpoch: 1, headVersion: 1, frozen: false, ...o });
const many = (type, prefix, n) => Array.from({ length: n }, (_, i) => head(type, prefix + String(i).padStart(4, "0")));
const OPS = [{ operationType: "note.add", recordType: "note", maxQueueAgeMinutes: 60 }, { operationType: "vitals.add", recordType: "vitals", maxQueueAgeMinutes: 60 }];

/** Lists are served as the service does: page and size, a maximum size of 100, and a total. `gate` can hold back or replace a reply. */
function app(data, { operations = OPS, gate = () => null, locale = "en" } = {}) {
 const calls = [], commands = [], subs = new Set();
 const view = { indicator: "READY", reason: null, unlocked: true, counts: null, lastSyncAt: 1, referenceAt: 1, rows: [], operations };
 const device = {
  view: async () => ({ ...view, operations: view.operations.map(o => ({ ...o })) }), subscribe: f => { subs.add(f); return () => subs.delete(f); },
  syncNow: async () => undefined, createCommand: async c => { commands.push(c); return { ok: true, entry: {} }; }
 };
 const http = async url => {
  const u = new URL(url), page = Number(u.searchParams.get("page") ?? 0), size = Number(u.searchParams.get("size") ?? 25);
  calls.push({ path: u.pathname, page, size });
  const all = data[u.pathname.slice(1)];
  const reply = size < 1 || size > 100 ? { ok: false, status: 422, json: async () => ({ error: "invalid_pagination" }) }
   : { ok: true, status: 200, json: async () => ({ items: all.slice(page * size, (page + 1) * size), page, size, total: all.length }) };
  return (await gate(calls.length)) ?? reply;
 };
 const api = { base: "https://api.test", token: () => "t", http, uuid: () => "u" };
 const controller = { offlineDevice: () => device, offlineApi: () => api, subscribe: () => () => undefined, snapshot: () => ({}) };
 const ui = mount(StaffHome, { controller, locale, uuid: () => "c-" + commands.length });
 return { ui, calls, commands, view, device, emit: async () => { subs.forEach(f => f()); await ui.settle(); }, open: async tab => { await ui.settle(); await ui.tap(dict[locale].nav[tab]); } };
}
const draft = async ui => { await ui.type(t.field, "text"); await ui.type(t.value, "synthetic"); };

test("changing the change type drops the old record, its draft and any late reply", async () => {
 let release;
 const a = app({ heads: [head("note", "N-1", { headVersion: 7 }), head("vitals", "V-1")] }, { gate: n => n === 2 ? new Promise(r => { release = r; }) : null });
 await a.open("S02");
 await a.ui.tap("N-1");
 await draft(a.ui);
 await a.ui.tap("Record vital signs");
 assert.ok(!a.ui.has("N-1"), "a note must not stay selectable under a vitals change");
 assert.ok(!a.ui.enabled(t.queue));
 assert.equal(a.ui.value(t.value), "", "the note draft must not move to another change type");
 await a.ui.tap("Add a note");
 release(null); await a.ui.settle();
 assert.ok(a.ui.has("N-1") && !a.ui.has("V-1"), "a late vitals reply must not replace the note list");
 assert.equal(a.commands.length, 0);
});

test("a record is used only after the person picks it, and the command carries that record's own type, version and epoch", async () => {
 const a = app({ heads: [head("note", "N-1"), head("vitals", "V-1"), head("vitals", "V-2", { headVersion: 4, ownershipEpoch: 3 })] });
 await a.open("S02");
 await a.ui.tap("Record vital signs");
 await draft(a.ui);
 assert.ok(!a.ui.enabled(t.queue), "no record is preselected");
 await a.ui.tap("V-2");
 assert.equal(a.ui.value(t.value), "synthetic");
 await a.ui.tap(t.queue);
 assert.deepEqual(a.commands.map(c => [c.operationType, c.recordType, c.recordKey, c.baseVersion, c.baseEpoch]), [["vitals.add", "vitals", "V-2", 4, 3]]);
 await draft(a.ui);
 await a.ui.tap("V-1");
 assert.equal(a.ui.value(t.value), "", "a draft written for V-2 must not move to V-1");
});

test("while a change is being kept it cannot be sent twice or moved to another record", async () => {
 const a = app({ heads: [head("note", "N-1"), head("note", "N-2")] });
 let release;
 a.device.createCommand = c => { a.commands.push(c); return new Promise(r => { release = r; }); };
 await a.open("S02");
 await a.ui.tap("N-1"); await draft(a.ui);
 a.ui.press(t.queue);
 assert.ok(!a.ui.enabled(t.queue));
 await a.ui.tap("N-2");
 release({ ok: true, entry: {} }); await a.ui.settle();
 assert.deepEqual(a.commands.map(c => c.recordKey), ["N-1"]);
 assert.ok(a.ui.selected().includes("N-1") && a.ui.text().includes(t.queued));
});

test("an operations list that changes order does not move the selection to another operation", async () => {
 const a = app({ heads: [head("note", "N-1"), head("vitals", "V-1")] });
 await a.open("S02");
 await a.ui.tap("Record vital signs"); await a.ui.tap("V-1"); await draft(a.ui);
 a.view.operations = [...OPS].reverse(); a.view.lastSyncAt = 2;
 await a.emit();
 assert.deepEqual(a.ui.selected().slice(-2), ["Record vital signs", "V-1"]);
 assert.equal(a.ui.value(t.value), "synthetic");
});

test("records after the first 100 are reachable, including when another type fills the first pages", async () => {
 const a = app({ heads: [...many("note", "N-", 250), ...many("vitals", "V-", 130)] });
 await a.open("S02");
 assert.ok(a.ui.has("N-0099") && !a.ui.has("N-0249"));
 await a.ui.tap(t.showMore); await a.ui.tap(t.showMore);
 assert.ok(a.ui.has("N-0249"));
 await a.ui.tap("Record vital signs");
 assert.ok(a.ui.has("V-0000"), "the first vitals record is on the third page");
 while (a.ui.has(t.showMore)) await a.ui.tap(t.showMore);
 await a.ui.tap("V-0129"); await draft(a.ui); await a.ui.tap(t.queue);
 assert.equal(a.commands[0].recordKey, "V-0129");
 assert.ok(a.calls.every(c => c.size <= 100));
});

test("one tap reads a bounded number of pages, and the screen says the list is not finished", async () => {
 const a = app({ heads: [...many("note", "N-", 1200), head("vitals", "V-1")] }, { operations: [OPS[1]] });
 await a.open("S02");
 assert.equal(a.calls.length, 5);
 assert.ok(a.ui.text().includes(t.noRecordsYet) && !a.ui.text().includes(t.noRecords));
 await a.ui.tap(t.showMore); await a.ui.tap(t.showMore);
 assert.ok(a.ui.has("V-1") && !a.ui.has(t.showMore));
});

test("a sync re-reads every page already shown: new versions are used, frozen records cannot be, and the draft stays", async () => {
 const heads = many("note", "N-", 150), a = app({ heads });
 await a.open("S02");
 await a.ui.tap(t.showMore); await a.ui.tap("N-0140"); await draft(a.ui);
 heads[140] = head("note", "N-0140", { headVersion: 9 }); a.view.lastSyncAt = 2; await a.emit();
 assert.equal(a.ui.value(t.value), "synthetic");
 await a.ui.tap(t.queue);
 assert.equal(a.commands[0].baseVersion, 9);
 heads[140] = head("note", "N-0140", { frozen: true }); a.view.lastSyncAt = 3; await a.emit(); await draft(a.ui);
 assert.ok(!a.ui.has("N-0140") && !a.ui.enabled(t.queue));
});

test("a failed read is reported as a failure, not as an empty list, and can be retried", async () => {
 let down = true;
 const a = app({ heads: [head("note", "N-1")] }, { gate: () => down ? { ok: false, status: 503, json: async () => ({ error: "unavailable" }) } : null });
 await a.open("S02");
 assert.ok(a.ui.text().includes(t.unavailable) && !a.ui.text().includes(t.noRecords));
 down = false; await a.ui.tap(t.retry);
 assert.ok(a.ui.has("N-1"));
});

test("a slow device view cannot overwrite a newer one", async () => {
 const a = app({ heads: [] });
 await a.open("S02");
 let release;
 a.device.view = () => new Promise(r => { release = r; }); await a.emit();
 a.device.view = async () => ({ ...a.view, rows: [{ seq: 1, operationType: "note.add", recordType: "note", state: "QUEUED" }] }); await a.emit();
 release({ ...a.view, rows: [] }); await a.ui.settle();
 assert.ok(a.ui.text().includes("Add a note · Note"), "the newer view is shown, in words (audit W10-06; EN/FR labels, audit OS-04)");
});

for (const [tab, path, field] of [["S03", "conflicts", "kind"], ["S04", "transfers", "fromOwner"], ["S05", "reconciliations", "reviewer"]])
 test(`${tab}: entries after the first page are reachable and none is shown twice`, async () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({ id: "id-" + i, [field]: "row-" + i + "." }));
  const a = app({ [path]: rows });
  await a.open(tab);
  assert.ok(a.ui.text().includes("row-24.") && !a.ui.text().includes("row-25."));
  rows.unshift({ id: "id-new", [field]: "row-new." }); // newest first: one row moves to the next page
  while (a.ui.has(t.showMore)) await a.ui.tap(t.showMore);
  const shown = a.ui.text().match(/row-\d+\./g);
  assert.equal(shown.length, 60); assert.equal(new Set(shown).size, 60);
  await a.ui.tap(t.refresh);
  assert.ok(a.ui.text().includes("row-new."));
 });

test("French: the paging texts are French", async () => {
 const a = app({ heads: many("note", "N-", 101) }, { locale: "fr" });
 await a.open("S02");
 assert.ok(a.ui.has("Afficher plus") && !a.ui.has("Show more"));
});
