// The pages of records, emergency, triage and reception tasks say what the hospital's settings decide, not a fixed sentence.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {proposal} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {refusal} from "../apps/web/lib/nursing/task-direction.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ONE=/unless your hospital lets one person do both/,UN=/sauf si votre hôpital permet à une seule personne de faire les deux/;

test("undoing a merge and approving a document code name the hospital's choice",()=>{
 const undo=read("apps/web/components/records/connections-21.ts").split("\n").find(l=>l.includes("Undoing a merge"));
 assert.match(undo,ONE);assert.match(undo,UN);assert.doesNotMatch(undo,/always|toujours/);
 const codes=read("apps/web/components/registry/PatientAttributes.tsx");
 for(const key of ["noCodes","standardNote","govNote"]){
  const [en,fr]=[...codes.matchAll(new RegExp(key+':"([^"]*)"',"g"))].map(m=>m[1]);
  assert.match(en,ONE,key);assert.match(fr,UN,key);
 }
});
test("the emergency settings page shows the rule, the two-person setting and the reassessment time as read",()=>{
 const page=read("apps/web/components/dashboards/triage/emergency/EdScreens.tsx");
 assert.doesNotMatch(page,/Target time: not connected/);
 assert.match(page,/type:"toggle",value:cur\.outcomeSecondPerson/);
 assert.match(page,/cur\?\.twoPerson===false\?tr\("A change applies at once\."/);
 assert.match(page,/l\.reassessMinutes\?/);
 const T="services/clinical-core/src/main/java/org/medicuria/triage/";
 assert.match(read(T+"EmergencyCaseEventHttpHandler.java"),/shown\.put\("outcomeSecondPerson",st\.outcomeSecondPerson\(a\)\)/);
 assert.match(read("contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml"),/outcomeSecondPerson: \{type: boolean\}/);
});
test("the help of the common concerns says that an empty list gives the usual list of the form",()=>{
 const s=JSON.parse(read("registers/facility-settings.d/emergency.json"));
 const concerns=(Array.isArray(s)?s:s.settings).find(x=>x.key==="emergency.common_concerns");
 assert.deepEqual(concerns.default,[]);assert.match(concerns.helpEn,/empty list the form offers its usual list/);assert.match(concerns.helpFr,/liste habituelle/);
 assert.match(read("apps/web/components/triage/EmergencyIntakeWorkbench.tsx"),/setting\.commonConcerns\.length\?setting\.commonConcerns:CONCERN_PRESETS\[lang\]/);
});
test("a hospital that saved no time zone works in the zone given at installation, not in UTC",()=>{
 const J="services/scheduling-core/src/main/java/org/medicuria/scheduling/";
 for(const f of ["SchedulingStore","FollowUpStore","StaffGaps"])assert.doesNotMatch(read(J+f+".java"),/facility_time_zone_required|'UTC'\)\)::date|ZoneOffset\.UTC/,f);
 assert.match(read("services/scheduling-core/src/main/resources/application.yml"),/facility-zone: \$\{MEDICURIA_SCHEDULING_FACILITY_ZONE:\}/);
 const zone=JSON.parse(read("registers/facility-settings.json")).settings.find(x=>x.key==="m02.facilityTimeZone");
 assert.equal(zone.default,"Africa/Douala");
});
test("reception offers Reopen only to those the hospital allows, and a refusal has words",()=>{
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/setMayReopen\(r\.data\.mayReopenOwn!==false\)/);
 for(const lang of ["en","fr"])assert.notEqual(refusal("reopen_disabled",lang,c=>c),"reopen_disabled");
});
test("the incident form asks for one to four severities before anything is sent",()=>{
 const form=JSON.parse(read("registers/facility-settings-forms.json"));
 const all=[];(function walk(o){if(Array.isArray(o))o.forEach(walk);else if(o&&typeof o==="object"){if(o.write?.fields?.some(f=>f.name==="immediateAlertSeverities"))all.push(o.write);Object.values(o).forEach(walk);}})(form);
 assert.equal(all.length,1);
 const send=v=>proposal(all[0],{doctorMayReportIncidents:true,reviewDueHours:"24",immediateAlertSeverities:v,reasonCode:"HOSPITAL_POLICY"},"c",{version:2});
 assert.deepEqual(send("NO_HARM, MINOR, MODERATE, SEVERE, DEATH"),{bad:"immediateAlertSeverities"});
 assert.deepEqual(send(""),{bad:"immediateAlertSeverities"});
 assert.deepEqual(send("SEVERE, DEATH").body.immediateAlertSeverities,["SEVERE","DEATH"]);
});
