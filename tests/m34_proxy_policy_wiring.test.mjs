import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const policy=readFileSync("apps/web/lib/audit/proxy-policy.ts","utf8");
test("M34 proxy allow-lists provenance and hold endpoints strictly and never ingest",()=>{
 assert.match(policy,/subjects\/"\+uuid\+"\/provenance\$/);
 assert.match(policy,/retention\/holds\/"\+uuid\+"\/rescind\$/);
 assert.match(policy,/writers=\["exports","retention\/reviews","retention\/holds"\]/);
 assert.ok(!policy.includes('"ingest"'));
 assert.ok(!policy.includes("dispose"));
});
