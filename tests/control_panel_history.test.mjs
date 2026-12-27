// The change history of the control panel (drawing 23): which lines of the activity log it asks for, what each is about, and when old and new values are shown.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {STEPS,detailOf,historyQuery,stepOf,subjectOf} from "../apps/web/lib/facility-configuration/settings-history.ts";
import {query} from "../apps/web/lib/audit/proxy-policy.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const A="1f8fad5b-d9cb-469f-a165-70867728950e",B="2f8fad5b-d9cb-469f-a165-70867728950e";
const row=o=>({action:"MODULE_SWITCHED",source:"m33.signin",outcome:"SUCCESS",occurredAt:"2026-12-26T08:00:00.120Z",actorRef:A,...o});

test("the log is asked for changes of settings only, and the web proxy lets exactly that through",()=>{
 const q=historyQuery(A,{from:"2026-12-01T23:00:00.000Z",to:"2026-12-26T23:00:00.000Z"});
 assert.deepEqual(q,{settings:"true",from:"2026-12-01T23:00:00.000Z",to:"2026-12-26T23:00:00.000Z",staff:A});
 assert.equal(query("activity",new URLSearchParams({...q,limit:"25"})).get("settings"),"true");
 assert.ok(query("activity/export",new URLSearchParams(q)));
 for(const bad of ["settings=false","settings=1","settings=true&settings=true"])assert.equal(query("activity",new URLSearchParams(bad)),null,bad);
});
/** The expressions of ActivityStore.java, run here on the codes the services write. One of them is built with the name of another. */
function serviceKeeps(){
 const src=read("services/audit-core/src/main/java/org/medicuria/auditcore/ActivityStore.java");
 const words=name=>{const at=src.indexOf(name+"=");assert.ok(at>0,name);let out="",i=at+name.length+1;
  for(;;){const m=/^\s*\+?\s*(?:"([^"]*)"|([A-Z_]+))/.exec(src.slice(i));if(!m)return new RegExp(out);out+=m[1]??words(m[2]).source;i+=m[0].length;}};
 const action=words("SETTING_ACTION"),reads=words("ONLY_READ"),source=words("SETTING_SOURCE");
 return (s,a)=>action.test(a)&&!reads.test(a)||source.test(s+"|"+a);
}
test("the audit service keeps every change of a setting or module, and nothing else",()=>{
 const keeps=serviceKeeps();
 for(const [s,a] of [["m33.signin","MODULE_SWITCHED"],["m33.signin","SETTINGS_CHANGED"],["m29.facility-profile","FACILITY_PROFILE_CHANGE_PROPOSED"],["ops.facility-settings","FACILITY_SETTING_CHANGED"],["m37.settings","M37_LIMITS_CHANGED"],
  ["m24.hr","CHANGE"],["m40.reliability","CHANGE"],["programmes.exchange","CHANGED"],["m32.privacy","SET"],["m18.portal","APPLY"],["m02.schedule","TIME_ZONE_SET"],["m02.schedule","RECEPTION_PUBLISH_ALLOWED"],
  ["m07.safety-command","SETTINGS_WORKFLOW_RULE_CHANGED"],["m07.safety-command","AUTHORITY_WORK_BY_JOB_CHANGE"],["m12.imaging","M12_SETTINGS_CHANGE"],["m11.lab-command","LAB_CONFIG_PROPOSE"],["m21.procurement-codes","ACTIVATED"]])assert.equal(keeps(s,a),true,s+" "+a);
 for(const [s,a] of [["m33.signin","SIGNIN_GRANTED"],["m24.hr","APPROVE"],["m24.hr","SET"],["m24.hr","APPLY"],["m07.safety-command","SAFETY_CONFIG_READ"],["m11.lab-command","LAB_RESULT_VERIFIED"],["m02.schedule","PUBLISH"],["ops.audit","STOCK_COUNT_APPROVED"],["m18.portal","REQUEST"]])assert.equal(keeps(s,a),false,s+" "+a);
});
test("each line says what it is about and where the setting stands, in both languages",()=>{
 const s=(source,action,lang="en")=>subjectOf({source,action},lang);
 assert.deepEqual(s("m33.signin","MODULE_SWITCHED"),{module:null,section:"modules",name:"Module switched on or off"});
 assert.deepEqual(s("m33.signin","SETTINGS_CHANGED","fr"),{module:"M33",section:null,name:"Paramètres de connexion"});
 assert.equal(s("m07.safety-command","settings.workflow_rule_changed").section,"workflows");
 assert.equal(s("m07.safety-command","SETTINGS_RECEPTION_CHANGED").module,"M01");assert.equal(s("m07.safety-command","SETTINGS_CHANGE").module,"M06");
 assert.equal(s("m23.procurement-policy","ACTIVATED").module,"M21");assert.equal(s("m24.hr","CHANGE").module,"M24");assert.equal(s("m19.billing","CONFIG_PROPOSED").module,"M19");
 // The log does not name the module of these settings: the page says so instead of guessing.
 assert.deepEqual([s("ops.facility-settings","FACILITY_SETTING_CHANGED").module,s("ops.facility-settings","FACILITY_SETTING_CHANGED").section],[null,null]);
 for(const lang of ["en","fr"])assert.doesNotMatch(s("m15.blood","POLICY_CREATE",lang).name,/_|undefined/);
});
test("asked, approved, not approved and refused are told apart",()=>{
 const is=(action,outcome="SUCCESS")=>stepOf({action,outcome});
 assert.equal(is("SETTINGS_PROPOSED"),"asked");assert.equal(is("FACILITY_PROFILE_CHANGE_APPROVED"),"approved");assert.equal(is("SETTINGS_REFUSED"),"declined");assert.equal(is("FACILITY_PROFILE_CHANGE_WITHDRAWN"),"withdrawn");
 assert.equal(is("LAB_CONFIG_RETIRE"),"retired");assert.equal(is("CHANGE"),"changed");assert.equal(is("SETTINGS_CHANGE","DENIED"),"stopped");
 for(const w of Object.values(STEPS))assert.ok(w[0]&&w[1]);
});
test("old and new values are shown only for the same person at the same moment",()=>{
 const k=(at,by,name)=>({at,by:[by],test:/[|]MODULE_SWITCHED$/,name,lines:["On → Off"],why:"Works on the server"});
 const known=[k("2026-12-26T08:00:01.500Z",A,"late"),k("2026-12-26T08:00:00.121Z",A.toUpperCase(),"right"),k("2026-12-26T08:00:00.120Z",B,"other person")];
 assert.equal(detailOf(row(),known).name,"right");
 assert.equal(detailOf(row({occurredAt:"2026-12-26T09:00:00Z"}),known),null);assert.equal(detailOf(row({action:"SETTINGS_CHANGED"}),known),null);
 assert.equal(detailOf(row({outcome:"DENIED"}),known),null,"a refused attempt changed nothing");
});
test("the page has five different messages and never shows a code or a reference",()=>{
 const src=read("apps/web/components/facility-configuration/control-panel/History.tsx");
 for(const kind of ["login","denied","unavailable","error","loading","empty"])assert.match(src,new RegExp('kind="'+kind+'"'),kind);
 assert.doesNotMatch(src,/[^=]\{r\.(action|source|actorRef|eventId)\}/);
 const spec=read("contracts/openapi/medicuria-m34-audit-v1.yaml");
 assert.equal(spec.split("#/components/parameters/Settings'").length-1,2,"the page and the export");
});
