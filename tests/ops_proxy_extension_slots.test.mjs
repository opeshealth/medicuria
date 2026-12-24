/**
 * The shared operations route: each module adds its own addresses in its own place, and unknown questions stay refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const proxy=readFileSync("apps/web/app/api/operations/proxy/[...segments]/route.ts","utf8");
const workbench=readFileSync("apps/web/components/OperationsWorkbench.tsx","utf8");

test("the shared operations proxy exposes per-module extension slots and no module-specific code in the shared expressions", () => {
 for (const m of ["M21","M22","M23","M25"]) {
  for (const edge of ["begin","end"]) {
   assert.equal(proxy.split("// ===== proxy slot "+m+" "+edge+" =====").length-1,1,"proxy slot "+m+" "+edge);
   assert.equal(workbench.split("// ===== import slot "+m+" "+edge+" =====").length-1,1,"workbench slot "+m+" "+edge);
  }
  assert.ok(proxy.indexOf("// ===== proxy slot "+m+" begin")<proxy.indexOf("// ===== proxy slot "+m+" end"));
 }
 // the shared allow-list expressions consult the extension lists, so a module never edits those long lines
 for (const needle of ["extraGet.some(r=>r.test(path))","extraPost.some(r=>r.test(path))","extraLimited.some(r=>r.test(path))","extraQuery.find(q=>q.test(path))"]) assert.ok(proxy.includes(needle), needle);
});

test("extension queries are validated before anything is forwarded and unknown query keys stay refused", () => {
 assert.ok(proxy.includes("for(const q of extraQuery){if(q.test(path)&&q.validate)"));
 assert.ok(proxy.includes('return send("unsupported_filter",400)'));
 assert.ok(proxy.includes('redirect:"error"')&&proxy.includes('method!=="GET"&&(!opsCheckOrigin(request,config)||!opsCheckCsrf(request))'));
 // the baseline allow-list still contains only the documented routes (no wildcard was introduced by the refactor)
 assert.ok(!/\.\*\)\$/.test(proxy.slice(0,proxy.indexOf("function allow"))), "no catch-all pattern");
});

test("evidence issuance is proxied for the seven operations modules only, and never for M27", () => {
 assert.ok(proxy.includes('new RegExp("^"+moduleIds+"/items/"+uuid+"/evidence-requests$")'));
 assert.ok(proxy.includes('new RegExp("^"+moduleIds+"/items/"+uuid+"/evidence-requests/"+uuid+"/decision$")'));
 assert.ok(proxy.includes("extraPost.push(evidenceRequests,evidenceDecision)"));
 assert.ok(!proxy.includes("extraGet.push(evidenceDecision"),"a decision is POST only");
 assert.ok(!/const moduleIds="[^"]*27/.test(proxy),"M27 stays outside this path");
});
