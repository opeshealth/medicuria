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
