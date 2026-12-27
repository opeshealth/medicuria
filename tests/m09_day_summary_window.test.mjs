// Drawing 3-nurse Reports: the M09 day summary BFF verb lets only a bounded from/to window cross (round 3, 19 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {VERBS,windowQuery} from "../apps/web/lib/dose-administration/dose-administration-bff.mjs";

const q=s=>windowQuery(new URL("https://x.test/api/dose-administration/proxy/daySummary"+s));

test("daySummary maps to the M09 day summary route and needs medication:read",()=>{
 assert.equal(VERBS.daySummary.method,"GET");
 assert.equal(VERBS.daySummary.cap,"medication:read");
 assert.equal(VERBS.daySummary.subject,"none");
 assert.match(VERBS.daySummary.path(),/\/medication-administration-day-summary$/);
});
test("a hospital day window crosses unchanged",()=>{
 assert.equal(q("?from=2026-12-18T23:00:00.000Z&to=2026-12-19T23:00:00.000Z"),"from=2026-12-18T23:00:00.000Z&to=2026-12-19T23:00:00.000Z");
});
test("anything else is refused",()=>{
 assert.equal(q(""),null);
 assert.equal(q("?from=2026-12-18T23:00:00Z"),null);
 assert.equal(q("?from=2026-12-19T23:00:00Z&to=2026-12-18T23:00:00Z"),null,"to before from");
 assert.equal(q("?from=2026-12-15T00:00:00Z&to=2026-12-19T00:00:00Z"),null,"more than 48 hours");
 assert.equal(q("?from=2026-12-18T23:00:00%2B01:00&to=2026-12-19T23:00:00Z"),null,"offset instead of Z");
 assert.equal(q("?from=2026-12-18T23:00:00Z&to=2026-12-19T23:00:00Z&patient=x"),null,"extra parameter");
 assert.equal(q("?from=2026-12-18T23:00:00Z&from=2026-12-18T23:00:00Z&to=2026-12-19T23:00:00Z"),null,"repeated parameter");
});
// A list that names more columns than it keeps fails as soon as it holds one row: the nurse's whole report was lost by one dose without its batch.
test("the doses to complete keep every column they read",async()=>{
 const {readFileSync}=await import("node:fs");
 const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java",import.meta.url),"utf8");
 const block=java.slice(java.indexOf("List<Object> incomplete="),java.indexOf('out.put("incomplete"'));
 const kept=[...block.slice(block.indexOf("new Object[]{")).split("}")[0].matchAll(/r\.get\w+\((\d+)/g)].map(m=>+m[1]);
 const used=[...block.matchAll(/r\[(\d+)\]/g)].map(m=>+m[1]);
 assert.deepEqual(kept,[1,2,3,4,5,6,7,8]);assert.equal(Math.max(...used),kept.length-1);
});
