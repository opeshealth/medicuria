/**
 * Hospital settings on the web: a change carries its version, its reason and one command number, and dates, times and currency follow the
 * hospital's own choice.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {codesFrom,parseCodes,saveSetting,showCodes} from "../apps/web/lib/settings/client.ts";
import {showDateTime} from "../apps/web/lib/facility-format.ts";
import * as reliability from "../apps/web/lib/reliability/proxy-policy.ts";
import * as offline from "../apps/web/lib/offline/proxy-policy.ts";
import * as hr from "../apps/web/lib/hr/proxy-policy.ts";
import * as nutrition from "../apps/web/lib/nutrition/proxy-policy.ts";
import * as analytics from "../apps/web/lib/analytics/proxy-policy.ts";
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
 for(const p of [reliability.isAllowed,offline.isAllowed,integrations.allowed,hr.isAllowed,nutrition.isAllowed,analytics.isAllowed]){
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
test("times use the facility time zone and name it when the browser clock differs",()=>{
 const f={dateFormat:"DD/MM/YYYY",timeFormat:"24H"},at="2026-12-31T23:30:00Z",here=new Date(at).getTimezoneOffset();
 assert.equal(showDateTime(at,f,{},"Africa/Douala"),"01/01/2027 00:30"+(here===-60?"":" Africa/Douala"));
 assert.equal(showDateTime(at,f,{},"Asia/Kolkata"),"01/01/2027 05:00"+(here===-330?"":" Asia/Kolkata"));
 assert.equal(showDateTime(at,f,{},"No/Zone"),showDateTime(at,f));assert.equal(showDateTime(at,f,{},null),showDateTime(at,f));
 assert.equal(showDateTime(at,f,{utc:true},"Asia/Kolkata"),"31/12/2026 23:30 UTC");
});
test("no print label and no form names a currency or a period of one hospital",()=>{
 for(const p of ["app/ui/printables/PrintablePreview.tsx","app/ui/printables/print-profiles.ts","app/ui/printables/catalog-fin.json","app/ui/printables/catalog-hr.json","components/print-marks/print-fr.json"])assert.doesNotMatch(read(p),/XAF/,p);
 assert.doesNotMatch(read("components/hr/Roster.tsx"),/"480/);assert.doesNotMatch(read("components/nutrition/Production.tsx"),/4\*3600/);assert.doesNotMatch(read("components/content/Approvals.tsx"),/days:30/);
 for(const p of ["hr/Roster.tsx","nutrition/Production.tsx","analytics/Exports.tsx"])assert.match(read("components/"+p),/<ModuleSettingsPanel base=/,p);
 assert.match(read("components/content/Approvals.tsx"),/approvalMaxDays/);
 assert.doesNotMatch(read("lib/print-bound/bindings.ts"),/facility-profile|defaultCurrency/);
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

test("governed (two-person) settings say they apply after a second person approves, in EN and FR", () => {
 const panel = readFileSync(new URL("../apps/web/components/settings/ModuleSettingsPanel.tsx", import.meta.url), "utf8");
 assert.match(panel, /const governed="proposal" in s;/);
 // Where the hospital lets one person decide, the answer already carries the new value: then it is saved, not proposed.
 assert.match(panel, /setNotice\(governed&&String\(r\.view\.settings\.find\(x=>x\.key===s\.key\)\?\.value\)!==String\(value\)\?t\.proposed:t\.saved\)/);
 assert.match(panel, /\(governed\?t\.confirmGoverned:t\.confirmBody\)/);
 assert.match(panel, /proposed:"Proposed\. It applies after a second, independent person approves it\."/);
 assert.match(panel, /proposed:"Proposé\. Il s'applique après l'approbation d'une seconde personne, indépendante\."/);
 assert.ok(!/Each change applies to this hospital at once/.test(panel));
 assert.ok(!/Chaque modification s'applique aussitôt/.test(panel));
});
