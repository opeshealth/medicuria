// M08 navigation contract tests (worker w5): task hand-off validation and source wiring. Synthetic UUIDs only.
// Not browser evidence; tests/nav_m08_browser.cjs is the click-through lane. No clinical acceptance is implied and the Issue #71 gate is unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseContext,TTL_MS,M08_ROUTE} from "../apps/web/lib/medication-prescribing/task-context.ts";

const O="55555555-5555-4555-8555-555555555555",P="44444444-4444-4444-8444-444444444444";
const now=1_800_000_000_000;
const src=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const catalog=JSON.parse(src("apps/web/lib/app-shell/catalog.json"));
const ui=()=>src("apps/web/components/medication/MedicationWorkbench.tsx");

test("a fresh hand-off with an order and/or patient UUID is accepted and lower-cased",()=>{
 assert.deepEqual(parseContext(JSON.stringify({order:O.toUpperCase(),at:now-1}),now),{order:O});
 assert.deepEqual(parseContext(JSON.stringify({order:O,patient:P,at:now}),now),{order:O,patient:P});
});
test("expired, future-dated, untimed, empty or malformed hand-offs are refused",()=>{
 for(const v of [{order:O,at:now-TTL_MS-1},{order:O,at:now+60000},{order:O},{at:now},{order:"x",at:now},{order:O+"/../x",at:now}])
  assert.equal(parseContext(JSON.stringify(v),now),null,JSON.stringify(v));
 for(const raw of [null,"","{","[]","null"])assert.equal(parseContext(raw,now),null,String(raw));
});
test("unknown keys never survive the hand-off",()=>{
 assert.deepEqual(parseContext(JSON.stringify({order:O,at:now,drug:"SYNTHETIC",dose:"1"}),now),{order:O});
});
test("every M08 route is the catalog route of a real M08 screen, with no query or fragment",()=>{
 const m08=catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M08");
 assert.equal(m08.screens.length,7);
 for(const s of m08.screens){assert.equal(M08_ROUTE(s.id),s.route);assert.ok(!/[?#]/.test(s.route));}
});
test("no identifier is written into a URL; legacy ?patient=/?order= links are scrubbed from the address bar",()=>{
 const s=ui();
 assert.doesNotMatch(s,/here\("M08-S0\d",\{/,"no query object passed to the route builder");
 assert.doesNotMatch(s,/\?"\+new URLSearchParams/);
 assert.doesNotMatch(s,/location\.href=/);
 assert.match(s,/rest\.delete\("order"\);history\.replaceState\(history\.state,"",fullAddress\(\)\.pathname\+/,"a legacy ?order= is scrubbed; patient keys are scrubbed by takeActivePatient");
 assert.match(s,/takeActivePatient\(/);
 assert.match(s,/takeContext\(\)/);
});
test("the in-page M08 task list marks the current task without a second aria-current item",()=>{
 const s=ui();
 assert.doesNotMatch(s,/aria-current=/,"the shell sidebar and breadcrumb hold the only aria-current");
 assert.doesNotMatch(s,/<nav\b|data-m08-current/,"moving between the medication screens is the sidebar's job; the page does not repeat it");
 assert.doesNotMatch(s,/<a [^>]*><button/,"no button nested in a link");
});
test("unsaved editor or reconciliation input guards refresh/close and in-app task links",()=>{
 const s=ui();
 assert.match(s,/addEventListener\("beforeunload",guard\)/);
 assert.match(s,/removeEventListener\("beforeunload",guard\)/);
 assert.match(s,/if\(dirty\)\{e\.preventDefault\(\);setPendingLeave\(\{href,ctx\}\);return;\}/);
});
test("hand-off storage is session-scoped and one-use",()=>{
 const c=src("apps/web/lib/medication-prescribing/task-context.ts");
 assert.match(c,/sessionStorage\.removeItem\(M08_CONTEXT_KEY\)/);
 assert.doesNotMatch(c,/localStorage|location\.|URLSearchParams/);
});
test("M08 canonical routes still resolve to the existing gated workbench",()=>{
 const page=src("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/if\(screen\.module==="M08"\)return <MedicationWorkbench screen=\{screenId as MedicationScreen\}\/>/);
});
