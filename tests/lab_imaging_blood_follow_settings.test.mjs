// The laboratory, imaging and blood bank pages say what the hospital's settings say (27 December 2026).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {posix} from "node:path";
import ts from "typescript";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
/** A module of the web app as a data: address. A data: address has no folder, so each module it imports from its own folder is put in the same way. */
const address=(file,swaps=[])=>{
 let src=read(file);for(const [a,b] of swaps){assert.ok(src.includes(a),a);src=src.replace(a,b);}
 const js=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
  .replace(/(from\s*)"(\.{1,2}\/[^"]+)"/g,(_,from,to)=>from+JSON.stringify(address(posix.join(posix.dirname(file),to.replace(/\.ts$/,"")+".ts"))));
 return "data:text/javascript;base64,"+Buffer.from(js).toString("base64");
};
const load=(file,...swaps)=>import(address(file,swaps));

test("the short connection form carries over every value it does not show",async()=>{
 const {archiveChange}=await load("apps/web/lib/facility-configuration/medicine-settings.ts");
 const inForce={viewerUrl:"https://old/v",dicomwebUrl:"https://old/d",patientIdIssuer:"HOSP",launchSeconds:90,sessionSeconds:600,worklistUrl:"https://old/w",worklistZone:"Africa/Douala",worklistStationAeTitles:"ROOM1=CT_ONE"};
 const typed={viewerUrl:"https://new/v",dicomwebUrl:"https://new/d"};
 assert.deepEqual(archiveChange(inForce,typed).body,{kind:"PACS_CONNECTION",key:"default",content:{...inForce,...typed}});
 assert.deepEqual(archiveChange(undefined,typed).body.content,typed);
 assert.deepEqual(archiveChange(inForce,{...typed,worklistUrl:"http://plain"}),{bad:"worklistUrl"});
 const dialog=read("apps/web/components/imaging-drawn/DrawnExtras.tsx");
 assert.match(dialog,/if\(!saved\.ok\)return pick/);assert.match(dialog,/post\("config",made\.body\)/);
});

test("the imaging settings that the service enforces are on the control panel, with the service's defaults",()=>{
 const by=Object.fromEntries(JSON.parse(read("registers/facility-settings.d/imaging-workflow.json")).map(x=>[x.key,x]));
 assert.equal(by["m12.workflow.vettingRequired"].default,false);
 assert.equal(by["m12.workflow.criticalAckMinutes"].default,30);
 assert.equal(by["m12.workflow.criticalEscalationRole"].default,"");
 const forms=read("registers/facility-settings-forms.json");
 for(const [k,f] of [["vettingRequired","vettingRequired"],["criticalAckMinutes","ackMinutes"],["criticalEscalationRole","escalateToRoleCode"]])assert.ok(forms.includes(`"m12.workflow.${k}": "${f}"`),k);
});

test("an open imaging screen reads its settings again after a minute",()=>{
 const src=read("apps/web/lib/imaging/department-settings.ts");
 assert.match(src,/FRESH_MS=60_000/);assert.match(src,/setInterval\(load,FRESH_MS\)/);assert.match(src,/clearInterval/);
});

test("a blood result verified by one person is never printed as verified by a second person",()=>{
 const sheet=read("apps/web/components/blood-bank/BloodBankWorkbenchPrint.tsx"),paper=read("apps/web/lib/blood-bank/print-blood.ts");
 assert.match(sheet,/xm\.singlePerson\?t\.verifiedAlone:t\.verifiedBy/);assert.match(sheet,/xm\.singlePerson&&xm\.secondCheckedAt/);
 assert.match(paper,/x\.singlePerson===true\?w\.verifiedAlone:w\.verifiedBy/);
 for(const f of [sheet,paper])assert.equal(f.match(/verifiedAlone:"/g).length,2);
});

test("no page promises a second person where one may be enough",()=>{
 assert.doesNotMatch(read("apps/web/components/imaging-drawn/imaging-drawn-text.ts"),/wait(s)? for a second person|attend(ent)? une seconde personne/);
 assert.doesNotMatch(read("apps/web/components/blood-bank/BloodBankWorkbench.tsx"),/verification by a second person|validation par une deuxième personne/);
 assert.doesNotMatch(read("apps/web/components/lab/LabDrawnPages.tsx"),/Another person must approve the retirement/);
 assert.doesNotMatch(read("apps/web/components/lab/drawn/LabAnalyserSendout.tsx"),/[Aa]nother person then validates|validation by another person/);
});

test("phone: a colleague may do the second check and hidden laboratory settings stay hidden",()=>{
 const blood=read("apps/workforce-mobile/src/drawn/wire/lab/blood.ts"),bench=read("apps/workforce-mobile/src/drawn/wire/lab/bench2.ts");
 assert.match(blood,/CHECKER = \['m15:screen_review', 'm15:second_check'\]/);assert.equal(blood.match(/needs: CHECKER/g).length,2);
 assert.match(bench,/if \(x\.settingsShown === false\) return \[\];/);
});

test("blood: one list of products, one largest number and one sample validity, in the service, on the web and with the starting values of today",async()=>{
 const {optionsOf,byRule,DEFAULT_OPTIONS,pastValidity,validityWarning}=await load("apps/web/lib/blood-bank/options.ts",['import {useEffect,useSyncExternalStore} from "react";',""],['import {api} from "./client";',""]);
 assert.deepEqual(DEFAULT_OPTIONS.products.map(x=>x.code),["PACKED_RED_CELLS","WHOLE_BLOOD","PLATELETS","PLASMA"]);
 assert.deepEqual([DEFAULT_OPTIONS.maxUnits,DEFAULT_OPTIONS.sampleValidityDays],[20,3]);
 const own={products:[{code:"CRYO",en:"Cryo",fr:"Cryo"}],maxUnits:4,sampleValidityDays:7,sampleAfterValidity:"REFUSE"};
 assert.deepEqual(optionsOf(own),own);
 const said={...own,screeningTests:[{code:"MALARIA",en:"Malaria",fr:"Paludisme"}],bedsideNeedsSecondPerson:false,reviewNeedsSecondPerson:true};assert.deepEqual(optionsOf(said),said);
 assert.deepEqual([undefined,true,false].map(x=>byRule(x,"two","one","either")),["either","two","one"]);
 for(const bad of [null,{},{products:[],maxUnits:0,sampleValidityDays:"3"}])assert.deepEqual(optionsOf(bad),DEFAULT_OPTIONS);
 const reg=Object.fromEntries(JSON.parse(read("registers/facility-settings.d/blood-bank-rules.json")).map(x=>[x.key,x]));
 assert.equal(reg.blood_request_max_units.default,20);assert.equal(reg.blood_sample_validity_days.default,3);assert.ok(reg.blood_request_products);
 // After those days the hospital is warned as shipped; it refuses only by its own choice.
 assert.equal(DEFAULT_OPTIONS.sampleAfterValidity,"WARN");assert.equal(reg.blood_sample_after_validity.default,"WARN");
 const day=86_400_000;assert.equal(pastValidity(new Date(3.9*day).toISOString(),3,0),false);assert.equal(pastValidity(new Date(4.1*day).toISOString(),3,0),true);
 assert.match(validityWarning(DEFAULT_OPTIONS).en,/may go on/);assert.match(validityWarning(own).en,/refused, except for an emergency/);
 const form=read("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx");
 assert.doesNotMatch(form,/const PRODUCTS=/);assert.match(form,/count>options\.maxUnits/);
 assert.match(read("apps/web/components/drawn-support/register/connect-blood.ts"),/options\.sampleValidityDays/);
});

test("the database refuses what the settings refuse, and every migration can be undone",()=>{
 const m="services/operations-core/db/migration/V1690__m15_blood_request_list_and_sample_validity_are_settings.sql",c="services/clinical-core/db/migration/V1550__m11_outside_laboratory_approval_and_one_critical_timer.sql";
 for(const f of [m,c])assert.ok(read(f.replace("/migration/V","/undo/U")).length>100,f);
 for(const code of ["blood_product_not_offered","sample_validity_days","max_units"])assert.ok(read(m).includes(code),code);
 assert.match(read(m),/s\.value #>> '\{\}'='REFUSE'/);assert.match(read(m),/r\.urgency='EMERGENCY'/);assert.match(read(m),/CHECK\(NOT sample_validity_enforced OR/);
 const store=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java");
 assert.match(store,/past&&"REFUSE"\.equals\([^\n]*&&!emergencyOpen\(a,patient\)/);
 assert.match(read(c),/lab_outside_laboratories_two_people/);
});

test("the help of the blood settings promises only what happens",()=>{
 const all=["blood-bank-rules","blood-bank-emergency"].flatMap(f=>JSON.parse(read("registers/facility-settings.d/"+f+".json"))),by=Object.fromEntries(all.map(x=>[x.key,x]));
 assert.doesNotMatch(by.blood_reservation_hold_hours.helpEn,/goes back/);assert.match(by.blood_reservation_hold_hours.helpFr,/jusqu’à ce qu’une personne/);
 assert.match(by.blood_screening_tests_required.helpEn,/screening rule/);assert.match(by.blood_screening_tests_required.helpFr,/règle de dépistage/);
 // One person alone: the setting decides, not the head's own right.
 assert.doesNotMatch(read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java"),/if\(alone&&!a\.permissions\(\)\.contains\(REVIEWER\)\)/);
});

test("a reservation that has ended is said and freed by a person, never by itself",()=>{
 const bench=read("apps/web/components/blood-bank/BloodBankWorkbench.tsx");
 assert.match(bench,/holdEnded===true/);assert.match(bench,/action:"RELEASE_RESERVATION",expectedVersion:u\.version/);
 assert.match(read("apps/web/components/drawn-support/register/connect-blood.ts"),/mark:HOLD_ENDED/);
});

test("the laboratory menu line follows lab.stockRequestsPage",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")),lines=[];
 const walk=x=>{if(x&&typeof x==="object"){if(x.setting?.key==="stockRequestsPage")lines.push(x);Object.values(x).forEach(walk);}};walk(nav);
 const shown=value=>lines.filter(x=>x.setting.showWhen!==undefined?value===x.setting.showWhen:value!==x.setting.hideWhen).map(x=>x.href);
 assert.deepEqual(shown("SHARED"),["/workforce/stock-requests"]);assert.deepEqual(shown(undefined),["/workforce/stock-requests"]);
 assert.deepEqual(shown("LABORATORY"),["/workforce/laboratory/stock-requests"]);
});

test("stock requests switched off, module switched off and release rights are respected before anything is typed",()=>{
 const api=read("apps/web/lib/stock-requests/api.ts");assert.match(api,/requestsOff!==true/);
 for(const f of ["stock-requests/StockRequestForm","stock-requests/StockRequestList","lab/drawn/LabReagentsReports"])assert.match(read("apps/web/components/"+f+".tsx"),/askingUnits\(/,f);
 for(const f of ["consultation/ConsultationOnePage","nursing/WardRound","dashboards/doctor/drawn/DoctorReports"])assert.match(read("apps/web/components/"+f+".tsx"),/bloodOn=useModuleOn\("M15"\)/,f);
 const flow=read("apps/web/components/lab/drawn/LabFlow.tsx");assert.equal(flow.match(/const bar=useReleaseBar\(\)/g).length,3);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/laboratory/LabSettingsService.java"),/"readerMayRelease"/);
});

test("one critical timer: the laboratory page saves the panel's own setting and says which value is in force",()=>{
 const page=read("apps/web/components/lab/drawn/LabTeamSettings.tsx");
 assert.match(page,/more:\{criticalEscalationMinutes:n\}/);assert.match(page,/criticalEscalationSource==="TIMER"/);assert.doesNotMatch(page,/post\("config\/ESCALATION_TIMER"/);
});

test("the escalation timer says that its minutes stop counting once the hospital saved its own",()=>{
 const reg=JSON.parse(read("registers/facility-settings.json")),list=Array.isArray(reg)?reg:reg.settings,s=list.find(x=>x.key==="m11.config.ESCALATION_TIMER");
 assert.match(s.helpEn,/counts only until the hospital saves its own/);assert.match(s.helpFr,/ne compte que jusqu’à/);
 assert.match(s.web.write.fields.find(f=>f.name==="timerSeconds").labelEn,/not used once/);
 assert.equal(read("apps/web/components/lab/LabDrawnPages.tsx").match(/w\.timerNote/g).length,2);
});

test("the last second-person rules of the blood bank are settings: on as shipped, stamped by the database, with the risk said",()=>{
 const reg=Object.fromEntries(JSON.parse(read("registers/facility-settings.d/blood-bank-rules.json")).map(x=>[x.key,x]));
 const sql=read("services/operations-core/db/migration/V1691__m15_last_second_person_rules_are_settings.sql"),java=read("services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java");
 const code=read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java")+read("services/operations-core/src/main/java/org/medicuria/operations/blood/BloodRequestStore.java");
 for(const k of ["blood_request_answer_needs_second_person","blood_handover_needs_second_person","blood_lists_need_second_person"]){
  // The name ends with second_person: V1666 then asks two people to switch it off.
  assert.match(k,/second_person$/);assert.equal(reg[k].default,1);assert.match(reg[k].helpEn,/Risk:/);assert.match(reg[k].helpFr,/Risque :/);
  assert.ok(sql.includes("'"+k+"',1)=0"),k);assert.ok(java.includes('"'+k+'"'),k);assert.ok(code.includes('"'+k+'"'),k);
 }
 for(const c of ["blood_requests_accepted_by_other","blood_requests_refused_by_other","blood_issue_second_person","blood_ward_receipt_second_person","blood_policy_second_person"])assert.match(sql,new RegExp("CONSTRAINT "+c+" CHECK\\([^\\n]*single_person_allowed"));
 assert.ok(read("services/operations-core/db/undo/U1691__m15_last_second_person_rules_are_settings.sql").includes("keep V1691"));
});

test("every proxy hands on 202: a change that waits for a second person is not shown as \"not saved\"",()=>{
 const root=new URL("../apps/web/app/api/",import.meta.url);
 const files=readdirSync(root,{recursive:true}).map(String).filter(f=>f.endsWith("route.ts"));
 const lists=files.flatMap(f=>[...readFileSync(new URL(f.replaceAll("\\","/").split("/").map(encodeURIComponent).join("/"),root),"utf8").matchAll(/\[200, ?201,[\d, ]+\]/g)].map(m=>[f,m[0]]));
 assert.ok(lists.length>=30,"the proxies were found: "+lists.length);
 assert.deepEqual(lists.filter(([,l])=>!/\b202\b/.test(l)),[]);
});
