/**
 * Audit holds and origin search: reachable routes, limits, confirmation, and an archive that is not connected says so.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowed,query,safeSegments} from "../apps/web/lib/audit/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="12345678-1234-4234-8234-123456789abc";
const q=s=>new URLSearchParams(s);

test("proxy: hold placement/rescission and provenance reachable; ingest/dispose/authority are not",()=>{
 assert.equal(allowed("POST","retention/holds"),true);
 assert.equal(allowed("POST","retention/holds/"+ID+"/rescind"),true);
 assert.equal(allowed("GET","retention/holds"),true);
 assert.equal(allowed("GET","subjects/"+ID+"/provenance"),true);
 assert.equal(allowed("GET","exports/"+ID+"/manifest"),true);
 for(const p of ["ingest","authority","dispose","retention/holds/"+ID,"retention/holds/"+ID+"/delete","exports/"+ID+"/manifest"])
  assert.equal(allowed("POST",p),false,p);
 assert.equal(allowed("GET","retention/holds/"+ID+"/rescind"),false);
 assert.equal(safeSegments(["subjects",ID,"provenance"]),true);
 assert.equal(safeSegments(["a","b","c","d","e"]),false);
});
test("proxy query: bounded limit and offset only where listing is allowed",()=>{
 assert.equal(query("retention/holds",q("limit=26&offset=25")).toString(),"limit=26&offset=25");
 assert.equal(query("subjects/"+ID+"/provenance",q("limit=10&offset=20")).toString(),"limit=10&offset=20");
 assert.equal(query("events",q("")).toString(),"");
 for(const [route,bad] of [["events","limit=0"],["events","limit=101"],["events","offset=-1"],["events","offset=100001"],
  ["events","limit=1&limit=2"],["events","status=ACTIVE"],["exports/"+ID+"/manifest","limit=5"],
  ["streams/"+ID+"/timeline","offset=5"],["streams/"+ID+"/verify","limit=5"]])
  assert.equal(query(route,q(bad)),null,route+"?"+bad);
 assert.equal(query("streams/"+ID+"/timeline",q("limit=100")).toString(),"limit=100");
});
test("workbench: place/rescind holds, provenance search, confirmation dialogs",()=>{
 const ui=read("apps/web/components/audit/AuditWorkbench.tsx");
 for(const s of ['"retention/holds"','/rescind','"subjects/"','/provenance',"useConfirmDialog","patientName","searchProv","placeHold",
  "rescindConfirm","approveConfirm","invalidAuthority","offset:"])assert.ok(ui.includes(s),s);
 assert.ok(!/mockData|fakePatient|localStorage|setInterval/.test(ui));
});
test("manifest UI states NOT_CONNECTED honestly in EN and FR",()=>{
 const ui=read("apps/web/components/audit/AuditWorkbench.tsx");
 assert.ok(ui.includes("signedNOT_CONNECTED"));
 assert.match(ui,/NOT CONNECTED\. No signing service/);
 assert.match(ui,/NON CONNECTÉ\. Aucun service de signature/);
 assert.ok(ui.includes('manifest.signedObjectStatus==="NOT_CONNECTED"'));
 assert.ok(ui.includes("signedOther"),"unknown status is treated as not signed");
 assert.ok(ui.includes('role="alert"'));
});
test("EN and FR text dictionaries have the same keys",()=>{
 const ui=read("apps/web/components/audit/AuditWorkbench.tsx");
 const a=ui.indexOf(" en:{"),b=ui.indexOf(" fr:{"),c=ui.indexOf("} as const",b);
 const block=n=>n==="en"?ui.slice(a,b):ui.slice(b,c);
 const keys=b=>new Set([...b.matchAll(/(?:^|[,{\s])([A-Za-z_][A-Za-z0-9_]*):"/g)].map(m=>m[1]));
 const en=keys(block("en")),fr=keys(block("fr"));
 assert.ok(en.size>60);
 assert.deepEqual([...en].sort(),[...fr].sort());
});
test("backend exposes the routes the screens call, with offset",()=>{
 const api=read("services/audit-core/src/main/java/org/medicuria/auditcore/AuditApi.java");
 for(const r of ['"/retention/holds"','"/retention/holds/{id}/rescind"','"/subjects/{id}/provenance"','"/exports/{id}/manifest"'])
  assert.ok(api.includes(r),r);
 assert.ok((api.match(/int offset/g)||[]).length>=5);
 const store=read("services/audit-core/src/main/java/org/medicuria/auditcore/AuditStore.java");
 assert.ok(store.includes('"NOT_CONNECTED"'));
});
