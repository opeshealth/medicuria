/**
 * Medical devices and gateways: what a browser may read or do, what only a gateway may send, and that each write carries a command
 * number.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {allowed,safeSegments,query,commandIdOk} from "../apps/web/lib/devices-and-gateways/proxy-policy.mjs";
const id="0b6c8e42-6a53-4c9e-9d3b-5d3b2f1a7c10";
test("browser can read and act on fleet, mapping, association and review routes",()=>{
 for(const p of ["models","policy","devices","associations","readings","gateways","devices/"+id,"devices/"+id+"/mappings","gateways/"+id+"/reports","entities/"+id+"/audit"])
  assert.equal(allowed("GET",p),true,p);
 for(const p of ["models","policy","devices","associations","gateways","models/"+id+"/decision","policy/"+id+"/decision","devices/"+id+"/actions","devices/"+id+"/mappings","mappings/"+id+"/decision","associations/"+id+"/actions","readings/"+id+"/review"])
  assert.equal(allowed("POST",p),true,p);
});
test("gateway-only writes and unknown routes are not reachable from a browser",()=>{
 assert.equal(allowed("POST","readings"),false);
 assert.equal(allowed("POST","gateways/"+id+"/reports"),false);
 assert.equal(allowed("POST","gateways/"+id+"/diagnostics/claim"),false);
 assert.equal(safeSegments(["gateways",id,"diagnostics","claim"]),false);
 assert.equal(allowed("GET","readings/"+id),false);
 assert.equal(allowed("PUT","models"),false);
 assert.equal(allowed("DELETE","devices"),false);
 assert.equal(allowed("POST","devices/not-a-uuid/actions"),false);
 assert.equal(allowed("POST","../models"),false);
});
test("an operator can request a diagnostic and manage gateway keys, and read their history",()=>{
 for(const p of ["gateways/"+id+"/diagnostics","gateways/"+id+"/keys"])for(const m of ["GET","POST"])assert.equal(allowed(m,p),true,m+" "+p);
 assert.equal(allowed("POST","gateway-keys/"+id+"/decision"),true);
 assert.equal(query("GET","gateways/"+id+"/diagnostics",new URLSearchParams("limit=10")).get("limit"),"10");
});
test("segments are bounded and character-restricted",()=>{
 assert.equal(safeSegments(["devices",id]),true);
 assert.equal(safeSegments([]),false);
 assert.equal(safeSegments(["a","b","c","d"]),false);
 assert.equal(safeSegments(["a%2e"]),false);
 assert.equal(safeSegments([".."]),false);
});
test("query parameters are allowlisted per route and validated",()=>{
 assert.equal(query("GET","devices",new URLSearchParams("state=ACTIVE&limit=20")).toString(),"limit=20&state=ACTIVE");
 assert.equal(query("GET","devices",new URLSearchParams("state=BOGUS")),null);
 assert.equal(query("GET","devices",new URLSearchParams("limit=101")),null);
 assert.equal(query("GET","devices",new URLSearchParams("limit=0")),null);
 assert.equal(query("GET","devices",new URLSearchParams("evil=1")),null);
 assert.equal(query("GET","models",new URLSearchParams("state=ACTIVE")),null);
 assert.equal(query("GET","readings",new URLSearchParams("status=QUARANTINED&deviceId="+id)).get("deviceId"),id);
 assert.equal(query("GET","readings",new URLSearchParams("deviceId=x")),null);
 assert.equal(query("GET","policy",new URLSearchParams("limit=5")),null);
 assert.equal(query("GET","gateways/"+id+"/reports",new URLSearchParams("limit=5")).get("limit"),"5");
 assert.equal(query("POST","devices",new URLSearchParams("a=1")),null);
 assert.equal(query("POST","devices",new URLSearchParams()).size,0);
});
test("every write must carry a UUID commandId",()=>{
 assert.equal(commandIdOk({commandId:id}),true);
 assert.equal(commandIdOk({}),false);
 assert.equal(commandIdOk({commandId:"x"}),false);
 assert.equal(commandIdOk([]),false);
 assert.equal(commandIdOk(null),false);
});
test("M36-S05 offers the diagnostic action and tells every outcome apart in English and French",()=>{
 const ui=readFileSync("apps/web/components/devices-and-gateways/M36Workbench.tsx","utf8");
 for(const k of ["runDiagnostic","stREQUESTED","stPICKED_UP","stOBSERVED","stFAILED","stTIMED_OUT","errKey","errOpen","errRole"]){
  const texts=[...ui.matchAll(new RegExp("[ ,]"+k+':"([^"]+)"',"g"))].map(m=>m[1]);
  assert.equal(texts.length,2,k);assert.notEqual(texts[0],texts[1],k);
 }
 assert.ok(ui.includes('runDiagnostic:"Run authorized diagnostic"'));
 assert.ok(ui.includes("const commandId=pending??uuidV4()"),"an unconfirmed request is retried under the same command");
});
