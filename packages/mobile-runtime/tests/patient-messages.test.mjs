// Runs the real PatientHome component with the real React. Only the native host elements and the HTTP transport are substituted.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
// react and react-dom must be the same release; apps/web is the workspace that pins both.
const web = createRequire(path.join(root, "apps/web/package.json")), ts = createRequire(import.meta.url)("typescript");

// The few DOM operations react-dom needs to commit a tree.
class Node {
 constructor(type, name, doc) { this.nodeType = type; this.nodeName = this.tagName = name; this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.style = {}; this.namespaceURI = "http://www.w3.org/1999/xhtml"; this.nodeValue = ""; }
 get firstChild() { return this.childNodes[0] ?? null; }
 get lastChild() { return this.childNodes.at(-1) ?? null; }
 get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
 insertBefore(n, before) { n.parentNode?.removeChild(n); const i = before ? this.childNodes.indexOf(before) : this.childNodes.length; this.childNodes.splice(i, 0, n); n.parentNode = this; return n; }
 appendChild(n) { return this.insertBefore(n, null); }
 removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; return n; }
 get textContent() { return this.nodeType === 3 ? this.nodeValue : this.childNodes.map(n => n.textContent).join(""); }
 set textContent(v) { for (const n of [...this.childNodes]) this.removeChild(n); if (v) this.appendChild(this.ownerDocument.createTextNode(v)); }
 setAttribute() {} removeAttribute() {} addEventListener() {} removeEventListener() {}
}
const doc = new Node(9, "#document", null);
doc.createElement = n => new Node(1, n.toUpperCase(), doc);
doc.createTextNode = v => Object.assign(new Node(3, "#text", doc), { nodeValue: v });
doc.documentElement = doc.createElement("html"); doc.body = doc.activeElement = doc.createElement("body"); doc.defaultView = globalThis;
globalThis.window = globalThis; globalThis.document = doc; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.HTMLIFrameElement ??= class {};

const React = web("react"), { createRoot } = web("react-dom/client"), { act, createElement: h } = React;
const host = {
 StyleSheet: { create: s => s },
 View: p => h("div", null, p.children), Text: p => h("div", null, p.children),
 Pressable: p => h("button", { disabled: !!p.disabled, onClick: p.onPress }, p.children),
 TextInput: p => h("div", { title: "input:" + p.accessibilityLabel, lang: p.value, onInput: p.onChangeText })
};
const cache = new Map();
function load(file) {
 const f = [file, file + ".ts", file + ".tsx"].find(x => /\.tsx?$/.test(x) && existsSync(x));
 if (cache.has(f)) return cache.get(f);
 const exports = {}; cache.set(f, exports);
 const js = ts.transpileModule(readFileSync(f, "utf8"), { fileName: f, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
 new Function("exports", "require", js)(exports, id => id === "react" ? React : id === "react-native" ? host : load(path.resolve(path.dirname(f), id)));
 return exports;
}
const { PatientHome } = load(path.join(root, "packages/mobile-runtime/ui/PatientHome.tsx"));
const { pdict } = load(path.join(root, "apps/web/lib/m18/patient-i18n.ts"));
const { dict } = load(path.join(root, "packages/mobile-runtime/src/i18n.ts"));

const A = "11111111-1111-4111-8111-111111111111", B = "33333333-3333-4333-8333-333333333333";
const team = { [A]: "CARDIOLOGY", [B]: "DIABETES" }, name = { [A]: "About my heart", [B]: "About my insulin" };
const detailOf = id => ({ id, teamCode: team[id], subjectLine: name[id], status: "OPEN", version: 1, messages: [{ id: id + "m", senderKind: "STAFF", body: "Body for " + team[id], createdAt: "2026-12-01T00:00:00Z" }] });

async function open(locale = "en") {
 const w = pdict[locale], gets = [], posts = [];
 let hold = false, holdPosts = false;
 const http = (url, init) => new Promise(resolve => {
  const send = (body, status = 200) => resolve({ ok: status < 400, status, json: async () => body });
  const route = new URL(url).pathname.split("/me/")[1];
  if (init.method === "POST") { posts.push({ route, body: JSON.parse(init.body), send }); if (!holdPosts) send({ id: "ok" }); return; }
  if (route === "threads") return send([A, B].map(id => ({ id, teamCode: team[id], subjectLine: name[id], unread: 1 })));
  if (route.startsWith("threads/")) { const id = route.slice(8); if (hold) gets.push({ id, send }); else send(detailOf(id)); return; }
  send({ sections: {} });
 });
 const portal = { base: "https://portal.test", token: () => "t", http, uuid: () => "22222222-2222-4222-8222-222222222222" };
 const container = doc.createElement("div"), view = createRoot(container);
 const all = (n = container) => [n, ...n.childNodes.flatMap(x => all(x))];
 const props = n => n[Object.keys(n).find(k => k.startsWith("__reactProps$"))];
 const buttons = label => all().filter(n => n.nodeName === "BUTTON" && n.textContent === label);
 const field = () => all().find(n => n.nodeName === "DIV" && props(n)?.title === "input:" + w.reply);
 const ui = {
  w, gets, posts, hold: v => { hold = v; }, holdPosts: v => { holdPosts = v; },
  text: () => container.textContent,
  press: async (label, i = 0) => {
   const b = buttons(label)[i];
   assert.ok(b, "button " + label); assert.ok(!props(b).disabled, label + " is disabled");
   await act(async () => { props(b).onClick(); });
  },
  has: label => buttons(label).length > 0,
  enabled: label => buttons(label).some(b => !props(b).disabled),
  reply: () => { const f = field(); return f ? props(f).lang : null; },
  type: async v => { const f = field(); assert.ok(f, "reply field"); await act(async () => { props(f).onInput(v); }); },
  settle: async fn => { await act(async () => { fn(); }); },
  close: async () => { await act(async () => { view.unmount(); }); }
 };
 await act(async () => { view.render(h(React.StrictMode, null, h(PatientHome, { controller: { portal: () => portal }, locale }))); });
 await ui.press(dict[locale].patientNav.S05);
 return ui;
}

for (const locale of ["en", "fr"]) test("M18-S05 " + locale + ": switching conversation never leaves the old message or reply form on screen with a new destination", async () => {
 const ui = await open(locale);
 await ui.press(ui.w.openThread, 0);
 assert.match(ui.text(), /Body for CARDIOLOGY/);
 await ui.type("For cardiology only");
 ui.hold(true);
 await ui.press(ui.w.openThread, 1);
 assert.doesNotMatch(ui.text(), /Body for CARDIOLOGY/);
 assert.equal(ui.reply(), null); assert.equal(ui.has(ui.w.send), false); assert.equal(ui.has(ui.w.markRead), false);
 for (const g of ui.gets.splice(0)) await ui.settle(() => g.send(detailOf(g.id)));
 assert.match(ui.text(), /Body for DIABETES/);
 assert.equal(ui.reply(), "");
 await ui.type("For diabetes only"); ui.hold(false); await ui.press(ui.w.send);
 assert.deepEqual(ui.posts.map(p => [p.route, p.body]), [["threads/" + B + "/messages", { teamCode: "DIABETES", body: "For diabetes only", attachmentRefs: [] }]]);
 await ui.press(ui.w.openThread, 0);
 assert.equal(ui.reply(), "For cardiology only", "the draft stays with its own conversation");
 await ui.press(ui.w.markRead);
 assert.equal(ui.posts.at(-1).route, "threads/" + A + "/read");
 assert.equal(ui.reply(), "For cardiology only", "marking as read keeps the draft");
 await ui.close();
});

test("M18-S05: a late response for the previous conversation is ignored", async () => {
 const ui = await open(); ui.hold(true);
 await ui.press(ui.w.openThread, 0); const first = ui.gets.splice(0);
 await ui.press(ui.w.openThread, 1); const second = ui.gets.splice(0);
 assert.ok(first.length && second.length && first.every(g => g.id === A) && second.every(g => g.id === B));
 for (const g of second) await ui.settle(() => g.send(detailOf(B)));
 for (const g of first) await ui.settle(() => g.send(detailOf(A)));
 assert.match(ui.text(), /Body for DIABETES/); assert.doesNotMatch(ui.text(), /Body for CARDIOLOGY/);
 await ui.type("x"); await ui.press(ui.w.send);
 assert.equal(ui.posts[0].route, "threads/" + B + "/messages"); assert.equal(ui.posts[0].body.teamCode, "DIABETES");
 await ui.close();
});

test("M18-S05: a late refusal for the previous conversation does not hide the open one", async () => {
 const ui = await open(); ui.hold(true);
 await ui.press(ui.w.openThread, 0); const first = ui.gets.splice(0);
 await ui.press(ui.w.openThread, 1); for (const g of ui.gets.splice(0)) await ui.settle(() => g.send(detailOf(B)));
 for (const g of first) await ui.settle(() => g.send({ error: "not_found" }, 404));
 assert.match(ui.text(), /Body for DIABETES/);
 await ui.close();
});

test("M18-S05: a send that finishes after a switch still lets the open conversation load and reports only on its own", async () => {
 const ui = await open();
 await ui.press(ui.w.openThread, 0); await ui.type("To cardiology");
 ui.holdPosts(true); await ui.press(ui.w.send);
 ui.hold(true); await ui.press(ui.w.openThread, 1); const pending = ui.gets.splice(0);
 await ui.settle(() => ui.posts[0].send({ id: "ok" }));
 for (const g of pending) await ui.settle(() => g.send(detailOf(B)));
 assert.match(ui.text(), /Body for DIABETES/);
 assert.ok(!ui.text().includes(ui.w.ok), "the other conversation shows no result");
 ui.hold(false); ui.holdPosts(false);
 await ui.press(ui.w.openThread, 0);
 assert.equal(ui.reply(), "", "the sent draft is cleared"); assert.ok(ui.text().includes(ui.w.ok));
 await ui.close();
});

test("M18-S05: a draft changed or started while a send is pending is not erased by its success", async () => {
 const ui = await open();
 await ui.press(ui.w.openThread, 0); await ui.type("First");
 ui.holdPosts(true); await ui.press(ui.w.send); await ui.type("First and more");
 await ui.press(ui.w.openThread, 1); await ui.type("Diabetes draft");
 assert.equal(ui.enabled(ui.w.send), false, "one send at a time");
 await ui.settle(() => ui.posts[0].send({ id: "ok" }));
 assert.equal(ui.reply(), "Diabetes draft");
 await ui.press(ui.w.openThread, 0); assert.equal(ui.reply(), "First and more");
 await ui.close();
});

for (const locale of ["en", "fr"]) test("M18-S05 " + locale + ": the receiving team is shown, a server team mismatch is explained and the draft is kept", async () => {
 const ui = await open(locale);
 await ui.press(ui.w.openThread, 0);
 assert.ok(ui.w.replyTeam && ui.text().includes(ui.w.replyTeam + "CARDIOLOGY"));
 await ui.type("Keep me"); ui.holdPosts(true); await ui.press(ui.w.send);
 await ui.settle(() => ui.posts[0].send({ error: "thread_team_mismatch" }, 409));
 assert.ok(ui.w.teamMismatch && ui.text().includes(ui.w.teamMismatch)); assert.equal(ui.reply(), "Keep me");
 await ui.close();
});

test("M18-S05: a response that names another conversation is never shown or answerable", async () => {
 const ui = await open(); ui.hold(true);
 await ui.press(ui.w.openThread, 0); for (const g of ui.gets.splice(0)) await ui.settle(() => g.send(detailOf(B)));
 assert.doesNotMatch(ui.text(), /Body for DIABETES/); assert.equal(ui.has(ui.w.send), false);
 assert.ok(ui.text().includes(ui.w.unavailable));
 await ui.close();
});
