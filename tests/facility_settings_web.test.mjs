import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {codesFrom,parseCodes,saveSetting,showCodes} from "../apps/web/lib/settings/client.ts";
import {showDateTime} from "../apps/web/lib/facility-format.ts";
import * as reliability from "../apps/web/lib/reliability/proxy-policy.ts";
import * as offline from "../apps/web/lib/offline/proxy-policy.ts";
import * as integrations from "../apps/web/lib/integrations/proxy-policy.ts";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("a pick list keeps the present codes until the hospital saves its own",()=>{
 const view=(version,value)=>({canEdit:true,settings:[{key:"reasons",type:"CODES",version,value}]});
 assert.deepEqual(codesFrom(null,"reasons",["A1"]).map(x=>x.code),["A1"]);
 assert.deepEqual(codesFrom(view(0,[{code:"ZZ",en:"z",fr:"z"}]),"reasons",["A1"]).map(x=>x.code),["A1"]);
 assert.deepEqual(codesFrom(view(2,[{code:"ZZ",en:"z",fr:"z"}]),"reasons",["A1"]).map(x=>x.code),["ZZ"]);
});
test("the list editor accepts only complete, unique CODE | English | French lines",()=>{
 const list=[{code:"LOST",en:"Lost",fr:"Perdu"},{code:"FOUND",en:"Found",fr:"Retrouvé"}];
 assert.deepEqual(parseCodes(showCodes(list)),list);
 for(const bad of ["","LOST","lost | a | b","LOST | a |","LOST | a | b\nLOST | c | d"])assert.equal(parseCodes(bad),null,bad);
});
test("a change carries its version, reason, CSRF proof and one identity per decision",async()=>{
 const seen=[];const before=globalThis.fetch;
 globalThis.document={cookie:"__Host-synq_ops_csrf=abc%3D1"};
 globalThis.fetch=async(url,init)=>{seen.push({url,init});return new Response(JSON.stringify({settings:[],canEdit:true}),{status:200});};
 try{
  assert.equal((await saveSetting("/api/operations/proxy/M22/facility-settings","expiry_warning_days",60,0,"Board decision","c-1")).ok,true);
  await saveSetting("/api/reliability/proxy/facility-settings","backlog_warn",60,3,"Board decision","c-2");
 }finally{globalThis.fetch=before;delete globalThis.document;}
 assert.equal(JSON.parse(seen[0].init.body).commandId,"c-1");assert.equal(seen[0].init.headers["Idempotency-Key"],undefined);
 assert.equal(seen[1].init.headers["Idempotency-Key"],"c-2");assert.equal(seen[1].init.headers["x-synq-ops-csrf"],"abc=1");
 assert.deepEqual(JSON.parse(seen[1].init.body),{value:60,expectedVersion:3,reason:"Board decision"});
});
test("every browser proxy forwards only the settings read and one-setting change",()=>{
 for(const p of [reliability.isAllowed,offline.isAllowed,integrations.allowed]){
  assert.equal(p("GET","facility-settings"),true);assert.equal(p("POST","facility-settings/backlog_warn"),true);
  assert.equal(p("POST","facility-settings"),false);assert.equal(p("GET","facility-settings/backlog_warn"),false);assert.equal(p("POST","facility-settings/Bad-Key"),false);
 }
 const route=read("app/api/operations/proxy/[...segments]/route.ts");
 assert.ok(route.includes("extraGet.push(/^M(?:21|22|23|25|27)\\/facility-settings$/)"));
 assert.ok(route.includes("extraPost.push(/^M(?:21|22|23|25|27)\\/facility-settings\\/[a-z][a-z0-9_]{2,59}$/)"));
});
test("dates follow the hospital's date and time format",()=>{
 const at="2026-12-03T14:05:09Z",utc={utc:true};
 assert.equal(showDateTime(at,{dateFormat:"DD/MM/YYYY",timeFormat:"24H"},utc),"03/12/2026 14:05 UTC");
 assert.equal(showDateTime(at,{dateFormat:"MM/DD/YYYY",timeFormat:"12H"},{utc:true,seconds:true}),"12/03/2026 2:05:09 PM UTC");
 assert.equal(showDateTime("2026-12-03T00:05:00Z",{dateFormat:"YYYY-MM-DD",timeFormat:"12H"},utc),"2026-12-03 12:05 AM UTC");
 assert.equal(showDateTime("nonsense",{dateFormat:"DD/MM/YYYY",timeFormat:"24H"}),"—");
});
test("procurement forms start with the currency of the hospital profile and guess none",()=>{
 for(const f of ["ProcurementPanel.tsx","ProcurementExtPanel.tsx"]){
  assert.doesNotMatch(read("components/"+f),/XAF/);
  assert.match(read("components/"+f),/hospital\.values\.defaultCurrency\?\?""/);
 }
 assert.doesNotMatch(read("components/offline/DevicePanel.tsx"),/"480"/);
});
test("the hospital language applies only without a personal choice",()=>{
 assert.match(read("lib/app-shell/lang-sync.ts"),/readShellLang\(\) \?\? explicit \?\? facilityLanguage \?\? initial/);
 assert.match(read("lib/app-shell/lang-sync.ts"),/facilityLanguage && !readShellLang\(\)/);
});
test("each module shows its settings in its own screen",()=>{
 assert.match(read("components/OperationsWorkbench.tsx"),/\["M21-S01","M22-S01","M23-S01","M25-S01"\]\.includes\(screenId\)&&<ModuleSettingsPanel/);
 for(const f of ["MortuaryWorkbench.tsx","reliability/Health.tsx","offline/OfflineAdmin.tsx","integrations/IntegrationWorkbench.tsx"])assert.match(read("components/"+f),/<ModuleSettingsPanel base=/,f);
 assert.doesNotMatch(read("components/StoresControlPanel.tsx"),/withinDays=30/);
 assert.doesNotMatch(read("components/transport/TransportBoardPanel.tsx"),/staleAfterMinutes=15/);
});
