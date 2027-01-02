// The changes the services tell themselves, in the change history of the control panel: one line of time, values in words, every source allowed through its proxy.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as H from "../apps/web/lib/facility-configuration/settings-history-services.ts";
import {speak} from "../apps/web/lib/audit/activity-words.ts";
import {subjectOf,stepOf} from "../apps/web/lib/facility-configuration/settings-history.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n"); // the sources have Windows line ends in a Windows checkout
const register=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),byKey=H.settingsByKey(register);
const A="1f8fad5b-d9cb-469f-a165-70867728950e",B="2f8fad5b-d9cb-469f-a165-70867728950e";
const service=id=>H.SERVICES.find(s=>s.id===id);
const raw=o=>({id:B,module:"M22",key:"expiry_warning_days",step:"CHANGED",version:1,previousValue:null,value:60,reason:"More time to use them",actorId:A,occurredAt:"2026-12-26T08:00:00.120Z",...o});

test("a page of a service is read as the contract says, or not at all",()=>{
 const page=H.parseEntries({modules:["M22"],items:[raw(),raw({step:"PROPOSED"}),raw({step:"APPROVED"}),raw({step:"REJECTED",reason:null})],nextOffset:50},service("operations"));
 assert.deepEqual(page.items.map(i=>i.step),["changed","asked","approved","declined"]);assert.equal(page.next,50);assert.equal(page.items[3].why,"");
 assert.equal(H.parseEntries({items:[raw({module:undefined})],nextOffset:null},service("hr")).items[0].module,"M24");
 for(const bad of [null,{},{items:[]},{items:[raw({step:"ELSE"})],nextOffset:null},{items:[raw({occurredAt:"x"})],nextOffset:null},{items:[raw({module:undefined})],nextOffset:null}])assert.equal(H.parseEntries(bad,service("operations")),null);
});
test("every setting that a service keeps is found in the register by the key of the service",()=>{
 for(const k of ["M22|laboratory_may_request_stock","PROGRAMMES|require_client_certificate","M40|backup_auto_enabled","M18|m18.portalOpen","M30|m30.governance.decider","M19|cash_denominations"])assert.ok(byKey.get(k),k);
});
test("values are shown in words",()=>{
 const w=(k,before,after,lang="en")=>H.changeWords({before,after},byKey.get(k),lang);
 assert.deepEqual(w("M40|backup_auto_enabled",1,0),["On → Off"]);assert.deepEqual(w("M18|m18.portalOpen",null,false,"fr"),["Valeur fixée à l’installation → Désactivé"]);
 assert.deepEqual(w("M30|m30.governance.approvalMaxDays",366,180),["366 days → 180 days"]);
 for(const lang of ["en","fr"])for(const v of ["MEDICAL_DIRECTOR","HOSPITAL_DIRECTOR","EITHER"])assert.doesNotMatch(w("M30|m30.governance.decider",null,v,lang)[0],/_|undefined/);
 const list=n=>[..."ABCDEF"].slice(0,n).map(c=>({code:c,en:"Kind "+c,fr:"Sorte "+c}));
 assert.deepEqual(w("M23|facility_categories",list(4),list(5),"fr"),["Ajouté : Sorte E"]);assert.deepEqual(w("M23|facility_categories",list(1),list(2)),["Kind A → Kind A, Kind B"]);
 assert.deepEqual(w("M23|facility_categories",list(2),[]),["Kind A, Kind B → Empty list"]);
 assert.deepEqual(H.changeWords({before:null,after:"NEW_CODE"},undefined,"en"),["Value set at installation → new code"]);
});
test("no line is shown before every unfinished source was read past it, and a source that stopped hides nothing",()=>{
 const t=(id,last,next,stopped=false)=>({id,last,next,stopped});
 assert.equal(H.horizon([t("a",null,undefined)]),Infinity);assert.deepEqual(H.toRead([t("a",null,undefined),t("b",5000,"50")]),["a"]);
 assert.equal(H.horizon([t("a",9000,"50"),t("b",5000,"50"),t("c",1,null)]),11000);assert.deepEqual(H.toRead([t("a",9000,"50"),t("b",5000,"50")]),["a"]);
 assert.equal(H.horizon([t("a",9000,null),t("b",9500,"50",true),t("c",null,undefined,true)]),-Infinity);assert.deepEqual(H.toRead([t("b",9500,"50",true)]),[]);
});
test("the log line of a change that its service tells is left out; another person, moment or service is not",()=>{
 const row=o=>({action:"FACILITY_SETTING_CHANGED",source:"ops.facility-settings",outcome:"SUCCESS",occurredAt:"2026-12-26T08:00:00.500Z",actorRef:A.toUpperCase(),...o});
 const told=[{service:service("operations"),entry:{by:A,at:"2026-12-26T08:00:00.120Z"}}];
 assert.equal(H.covered(row(),told),true);
 for(const o of [{actorRef:B},{occurredAt:"2026-12-26T08:00:09Z"},{source:"m24.hr"},{outcome:"DENIED"}])assert.equal(H.covered(row(o),told),false);
});
test("a log line that names its setting is shown with the name of the setting and the right step",()=>{
 const of=(source,action)=>H.settingOfLine({source,action},byKey)?.key,step=action=>stepOf({action,outcome:"SUCCESS"});
 assert.equal(of("ops.facility-settings","SETTING_CHANGE__M22_LABORATORY_MAY_REQUEST_STOCK"),"m22.laboratory.mayRequestStock");assert.equal(of("m40.reliability","SETTING_CHANGE__BACKUP_AUTO_ENABLED"),"backup_auto_enabled");
 for(const old of [["ops.facility-settings","FACILITY_SETTING_CHANGED"],["m24.hr","CHANGE"],["m40.reliability","SETTING_CHANGE__BACKUP_AU"]])assert.equal(of(...old),undefined);
 assert.deepEqual([step("SETTING_CHANGE__APPROVAL_MAX_DAYS"),step("SETTING_PROPOSE__MIN_REST_HOURS"),step("SETTING_APPROVE__MIN_REST_HOURS"),step("SETTING_REJECT__MIN_REST_HOURS")],["changed","asked","approved","declined"]);
 assert.equal(subjectOf({source:"ops.facility-settings",action:"SETTING_CHANGE__M22_EXPIRY_WARNING_DAYS"},"en").name,"Hospital setting");
 for(const lang of ["en","fr"])for(const a of ["CHANGE","CHANGED","PROPOSE","APPROVE","REJECT"]){const s=speak("SETTING_"+a+"__MIN_REST_HOURS",lang);assert.deepEqual(s.unknown,[],a);assert.doesNotMatch(s.text,/_|rest/i);}
 // The relay is told, for each of these services, which column of the row holds the setting.
 const src=JSON.parse(read("services/audit-relay/config/sources.json")).sources;
 assert.deepEqual(src.filter(s=>s.setting).map(s=>s.key).sort(),["m24.hr","m26.nutrition","m28.analytics","m38.offline","m39.fleet","m40.reliability","ops.facility-settings","programmes.exchange"]);
});
test("the web lets each question through, with these filters and no other",async()=>{
 const from="2026-12-01T23:00:00.000Z",to="2026-12-26T23:00:00.000Z",ask=id=>new URL(H.serviceUrl(service(id),A,{from,to},50),"http://x").searchParams;
 const policy=m=>import("../apps/web/lib/"+m+"/proxy-policy.ts");
 for(const id of ["hr","nutrition","analytics","offline","fleet","reliability","content"]){
  const p=await policy(id),path=id==="content"?"governance/settings/history":"facility-settings/history";
  assert.equal(p.isAllowed("GET",path),true,id);
  assert.deepEqual([...p.safeQuery(ask(id),path).keys()].sort(),["from","limit","offset","staff","to"],id);assert.equal(p.safeQuery(new URLSearchParams("facility=1"),path),null);
 }
 for(const id of ["programmes","integrations"]){const p=await policy(id);assert.equal(p.allowed("GET","facility-settings/history"),true);const q=ask(id==="integrations"?"integration":id);assert.equal(p.query("GET","facility-settings/history",q).size,5,id);assert.equal(p.query("GET","facility-settings/history",new URLSearchParams("cell=1")),null);}
 const portal=await policy("patient-portal");assert.equal(portal.isAllowed("GET","admin/settings/history"),true);assert.equal(portal.safeQuery("admin/settings/history",ask("portal")).size,5);assert.equal(portal.safeQuery("admin/settings/history",new URLSearchParams("limit=1&limit=2")),null);
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/extraGet\.push\(\/\^facility-settings\\\/history\$\/\)/);
});
test("each service reads its own table with the right that opens its settings, and keeps to the hospital of the session",()=>{
 const J=[["hr-payroll-core","hr","SettingHistory","ROSTER_READ"],["nutrition-core","nutrition","SettingHistory","WORKLIST_READ"],["analytics-core","analytics","SettingHistory","STAT_READ"],["offline-sync-core","offline","SettingHistory","SYNC_READ"],["cell-lifecycle-core","fleet","SettingHistory","FLEET_READ"],["programmes-core","programmes","SettingHistory","CONNECTION_READ"],["reliability-core","reliability","SettingHistory","HEALTH_READ"],["clinical-content-core","content","SettingHistory","GOV_SETTINGS"],["integration-management-core","integrationmanagement","SettingHistory","m35:read"],["portal-core","portal","SettingHistory","m18:portal_settings"],["operations-core","operations","FacilitySettingHistory","readPermission"]];
 for(const [dir,pkg,name,right] of J){
  const src=read(`services/${dir}/src/main/java/org/medicuria/${pkg}/${name}.java`);
  assert.ok(src.includes(right),dir);assert.match(src,/cell_id=\? AND \w\.facility_id=\?/,dir);assert.match(src,/scoped\(a,/,dir);assert.doesNotMatch(src,/INSERT|UPDATE |DELETE/,dir);
  // As many values as question marks: the SQL constant, the page around it, and the arguments of the call.
  const sql=src.slice(src.indexOf("ROWS="),src.indexOf(";\n private final")),call=src.slice(src.indexOf('"SELECT ',src.indexOf("scoped(a,"))),marks=(sql+call.slice(0,call.indexOf("OFFSET ?")+8)).split("?").length-1;
  const args=/a\.cell\(\),[\s\S]*?limit\+1,offset/.exec(src)[0].split(",").length;assert.equal(args,marks,dir);
 }
});
