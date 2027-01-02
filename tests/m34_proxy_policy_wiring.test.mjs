/**
 * The audit route of the web server allows origin search and holds, and never the writing of audit events.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowed} from "../apps/web/lib/audit/proxy-policy.ts";
const policy=readFileSync("apps/web/lib/audit/proxy-policy.ts","utf8");
test("M34 proxy allow-lists provenance and hold endpoints strictly and never ingest",()=>{
 assert.match(policy,/subjects\/"\+uuid\+"\/provenance\$/);
 assert.match(policy,/retention\/holds\/"\+uuid\+"\/rescind\$/);
 assert.match(policy,/writers=\["activity\/people","exports","retention\/reviews","retention\/holds","settings","review-settings"\]/); // review-settings: which jobs review exports and holds; // settings: how fresh each department's records must be; the service asks for m34:activity_all
 assert.ok(!policy.includes('"ingest"'));
 // The names question is the only writer under activity; nothing that receives audit records is reachable from a browser.
 for(const path of ["ingest","relay/departments","relay/sources","activity","activity/records"])assert.equal(allowed("POST",path),false,path);
 assert.equal(allowed("POST","activity/people"),true);
 assert.ok(!policy.includes("dispose"));
});
