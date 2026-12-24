/**
 * Patient search filters and the identity page: only permitted routes, corrections only for a record that was not merged, and possible
 * duplicates shown honestly.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as f from "../apps/web/lib/registry/patient-filter.ts";
import * as registry from "../apps/web/lib/registry/proxy-policy.ts";
const read=p=>readFileSync(p,"utf8");
const A="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", B="ffeeddcc-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const rows=[{patientId:A,identityStatus:"PROVISIONAL",revision:1},{patientId:B,identityStatus:"VERIFIED",revision:3},{patientId:"0a99aaaa-4e5f-4a6b-8c7d-9e0f1a2b3c4d",identityStatus:"MERGED",revision:2}];

test("M01-S01 filter policy matrix: prefix and status, fail closed on anything else", () => {
 assert.equal(f.filterRows(rows,"","ALL").length,3);
 assert.deepEqual(f.filterRows(rows,"0a","ALL").map(r=>r.revision),[1,2]);
 assert.deepEqual(f.filterRows(rows,"0A1B","ALL").map(r=>r.revision),[1]);
 assert.deepEqual(f.filterRows(rows,"","VERIFIED").map(r=>r.revision),[3]);
 assert.equal(f.filterRows(rows,"0a","VERIFIED").length,0);
 for (const bad of ["Jane Doe","a","%","0a;drop","x".repeat(5),"0".repeat(37)]) assert.equal(f.filterRows(rows,bad,"ALL").length,0, bad);
 assert.equal(f.filterRows(rows,"","BOGUS").length,0);
});

test("M01-S03 correction hand-off only for non-merged patients; duplicate flag is connected read-only and fail-honest", () => {
 assert.equal(f.canRequestCorrection("VERIFIED",null),true);
 assert.equal(f.canRequestCorrection("MERGED",null),false);
 assert.equal(f.canRequestCorrection("VERIFIED",A),false);
 assert.equal(f.DUPLICATE_CANDIDATE_ROUTE_CONNECTED,true);
 assert.equal(f.duplicatePanelMode(f.DUPLICATE_CANDIDATE_ROUTE_CONNECTED),"connected");
 assert.equal(f.duplicatePanelMode(false),"not_connected");
 assert.deepEqual(f.duplicateFlag([]),{state:"none"});
 assert.deepEqual(f.duplicateFlag([{},{}]),{state:"leads",count:2});
 for (const bad of [undefined,null,"x",{},1]) assert.deepEqual(f.duplicateFlag(bad),{state:"unavailable"},"a failed read is never shown as no duplicates");
});

test("panel uses only registry BFF routes that the allow-list permits; no duplicate-candidate route assumed", () => {
 const src=read("apps/web/components/registry/PatientIdentityPanel.tsx");
 const routes=[...src.matchAll(/bff<[^>]*>\("registry","(GET|POST)",("[^"]*"[^,)]*)/g)];
 assert.ok(routes.length>=2);
 assert.ok(registry.policy("GET","page")&&registry.policy("GET","read/"+A));
 assert.ok(!registry.policy("GET","duplicate-candidates/"+A), "BFF exposes only the candidates/<id> alias");
 assert.ok(registry.policy("GET","candidates/"+A)&&!registry.policy("POST","candidates/"+A));
 const openedPatient=src.match(/"GET","read\/"\+(\w+)\)/)?.[1];
 assert.ok(openedPatient && src.includes("patientId!=="+openedPatient), "the profile must identify the patient that was opened");
 assert.ok(src.includes('"GET","candidates/"+'+openedPatient) &&
  src.includes('screen==="M01-S03"&&DUPLICATE_CANDIDATE_ROUTE_CONNECTED'), "read duplicate leads for that patient only on the profile screen");
 assert.ok(!src.includes("duplicate-candidates"));
 assert.ok(!src.includes('"POST"'), "search/profile panel is read only");
 assert.ok(!/tenantId|facilityId|cellId|x-synq/i.test(src), "no scope fields from the browser");
});

test("page wiring keeps ClinicalReadWorkspace guarantees and adds the panel on the same canonical routes", () => {
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('if(screenId==="M01-S01"||screenId==="M01-S03")return <PatientIdentityPanel screen={screenId}/>;'));
 assert.ok(page.includes("PatientIdentityPanel"));
 assert.ok(page.includes('const registryScreens=new Set(["M01-S02","M01-S04","M01-S05","M01-S06"]);'), "S01/S03 are not moved into the writing workbench");
 const smoke=read("tests/ops001_browser_smoke.cjs");
 assert.ok(smoke.includes("New patient registration"));
});
