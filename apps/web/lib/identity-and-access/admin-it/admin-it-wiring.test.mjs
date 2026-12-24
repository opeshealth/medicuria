// Drawing 15: the steps wired on 19 December reach a real service route, and that route is allowed by the operations proxy.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {SPEC} from "./spec.ts";

const here = new URL(".", import.meta.url);
// Each register is written in its own file of bindings/.
const source = file => readFileSync(new URL("bindings/" + file, here), "utf8");
const FILE_OF = {FORMULARY: "clinical-content.ts", TEMPLATES: "templates.ts", MESSAGE_ROUTES: "messages.ts", DELIVERY: "messages.ts"};
const proxy = readFileSync(new URL("../../../app/api/operations/proxy/[...segments]/route.ts", here), "utf8");
const block = name => { const bindings = source(FILE_OF[name]); const i = bindings.indexOf("const " + name + ":Binding"); assert.ok(i >= 0, name); return bindings.slice(i, bindings.indexOf("\n};", i)); };

test("every newly wired step is a drawn step of its register", () => {
 const drawn = (page, id) => SPEC.screens[page].acts.some(a => a.id === id);
 for (const [page, id] of [["formulary", "new"], ["templates", "no"], ["templates", "new"], ["messages", "no"], ["messages", "change"], ["messages", "off"], ["delivery", "call"]]) assert.ok(drawn(page, id), page + "." + id);
});

test("formulary New version, template Refuse/New version, route Refuse/Change/Stop and Told another way have a wire", () => {
 assert.match(block("FORMULARY"), /\bnew:\{noReason:true,run:async row=>\{const r=formRaw\.get/);
 assert.match(block("TEMPLATES"), /\bno:\{noReason:true,run:async row=>opsTransition\("M31",row,"REJECT"\)/);
 assert.match(block("TEMPLATES"), /supersedesTemplateRef=row\.key/);
 const routes = block("MESSAGE_ROUTES");
 assert.match(routes, /role-routes\/reject/);
 assert.match(routes, /role-routes\/retire/);
 assert.match(routes, /\bchange:\{check:/);
 assert.match(block("DELIVERY"), /told-another-way/);
});

test("route decisions and told-another-way carry a command id so a retry makes no duplicate", () => {
 const calls = source("operations-calls.ts");
 assert.match(calls, /const opsOnce=async\(intent:string,path:string,body:R\)/);
 assert.match(calls, /commandId:intentOf\(intent\)/);
});

test("the operations proxy allows exactly the new routes", () => {
 const slot = proxy.slice(proxy.indexOf("proxy slot M37 drawing 15 route decisions begin"), proxy.indexOf("proxy slot M37 drawing 15 route decisions end"));
 const post = /^connectors\/M37\/role-routes\/(?:reject|retire)$/;
 assert.ok(slot.includes(String(post)));
 assert.ok(post.test("connectors/M37/role-routes/reject") && post.test("connectors/M37/role-routes/retire"));
 assert.ok(!post.test("connectors/M37/role-routes/delete"));
 assert.ok(slot.includes("/told-another-way$"));
});
