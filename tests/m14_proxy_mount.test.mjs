import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const proxy=readFileSync("apps/web/app/api/operations/proxy/[...segments]/route.ts","utf8");
const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
const slot=proxy.slice(proxy.indexOf("// ===== proxy slot M14 begin"),proxy.indexOf("// ===== proxy slot M14 end"));
const U="16200000-0000-4000-8000-000000000001";
const pattern=name=>{
 const uuid="[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[1-8][a-fA-F0-9]{3}-[89aAbB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}";
 const m14Case="^M14/cases/"+uuid;
 const source=slot.match(new RegExp("const "+name+"=new RegExp\\((.*)\\);"))[1];
 return new RegExp(new Function("uuid","m14Case","return "+source)(uuid,m14Case));
};
test("M14 mounts its workbench on the canonical routes",()=>{
 assert.ok(page.includes('if(screen.module==="M14")return <M14Workbench screen={screenId as M14ScreenId} viewerRole={theatreViewerRole(dashboardProfile(shellState.roleProfile))}/>;'));
});
test("the recovery handover contract covers both authenticated Spring and browser commands",()=>{
 const contract=JSON.parse(readFileSync("contracts/openapi/medicuria-m14-recovery-handover-v1.json","utf8"));
 const api=readFileSync("services/operations-core/src/main/java/org/medicuria/operations/M14Api.java","utf8");
 const writes=pattern("m14Writes");
 const reads=pattern("m14Reads");
 for(const [path,item] of Object.entries(contract.paths)){
  const [[method,operation]]=Object.entries(item);
  assert.ok(api.includes((method==="get"?"@GetMapping":"@PostMapping")+'("'+path.replace("/api/v1/operations/M14","")+'")'));
  assert.ok((method==="get"?reads:writes).test(path.replace("/api/v1/operations/","").replace("{id}",U)));
  assert.deepEqual(operation.security,[{staffBearer:[]}]);
 }
 assert.equal(Object.keys(contract.paths).length,4);
 const body=p=>contract.paths["/api/v1/operations/M14/cases/{id}/handover"+p].post.requestBody.content["application/json"].schema.required;
 for(const f of ["situation","background","assessment","recommendation"])assert.ok(body("").includes(f));
 for(const f of ["identityConfirmed","readBack"])assert.ok(body("/acknowledge").includes(f));
});
test("M14 proxy exposes the documented routes only",()=>{
 const reads=pattern("m14Reads"),writes=pattern("m14Writes");
 for(const p of ["M14/config","M14/config/status","M14/cases","M14/cases/"+U,"M14/handovers/incoming","M14/handovers/receivers"])assert.ok(reads.test(p),p);
 for(const p of ["M14/config","M14/config/decision","M14/cases",...["schedule","cancel","checklist","exceptions","exception-approvals","readiness","start","anaesthesia","intraop","outcome","recovery","handover","handover/acknowledge"].map(x=>"M14/cases/"+U+"/"+x)])assert.ok(writes.test(p),p);
 for(const p of ["M14/items","M14/cases/x","M14/cases/"+U+"/consent-proofs","M14/admin"]){assert.ok(!reads.test(p),p);assert.ok(!writes.test(p),p);}
 assert.ok(!writes.test("M14/config/status"));assert.ok(!reads.test("M14/cases/"+U+"/start"));
});
test("M14 proxy validates every forwarded query value",()=>{
 assert.ok(slot.includes('keys:["kind"]')&&slot.includes('keys:["state","from","to","offset"]'));
 // offset (operation register paging) is validated before it is forwarded: digits only, at most 1 000 000.
 assert.ok(slot.includes('return "invalid_offset"')&&slot.includes("Number(offset)>1_000_000"));
 assert.ok(slot.includes("isoInstant.test(value)")&&slot.includes("invalid_state")&&slot.includes("invalid_kind"));
 assert.ok(!proxy.slice(0,proxy.indexOf("// ===== proxy slot M21 begin")).includes("M14"),"the shared moduleIds list stays untouched: M14 has no generic items API");
});
