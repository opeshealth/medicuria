// Four faults of the tracker (2 January 2027): discharge medicines were cut without a word, an allergy in free words passed the check in silence, a round note
// was kept as six checks "not done" that nobody was asked, and a low haemoglobin or protein in the urine of a pregnant woman was kept without a prompt.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {DISCHARGE_PLAN_MAX,DISCHARGE_MEDICINES_MAX,plannedDischarge,tooLong} from "../apps/web/lib/clinical/kept-text.mjs";
import * as allergy from "../apps/web/lib/medication/allergy-match.mjs";
import * as card from "../apps/web/lib/maternity/antenatal-card.ts";
import * as rounds from "../apps/web/lib/nursing/round-checks.mjs";
const at=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(at(p),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/",DB="services/clinical-core/db/";
const json=p=>JSON.parse(read(p));

test("a long list of medicines reaches the discharge plan whole, or is refused with the number of characters too many",()=>{
 const list=Array.from({length:45},(_,i)=>"Medicine "+(i+1)+" 500 mg tablet, 1 three times a day, 7 days").join("\n");
 assert.ok(list.length>1800&&list.length<3000);
 const plan=plannedDischarge([["Expected date","2027-01-05"],["Needs at home",""],["Medicines",list]]);
 assert.ok(plan.includes(list)&&plan.startsWith("Expected date: 2027-01-05\nMedicines: "));
 assert.equal(tooLong("en","Plan",plan,DISCHARGE_PLAN_MAX),"");
 assert.match(tooLong("en","Plan","x".repeat(DISCHARGE_PLAN_MAX+7),DISCHARGE_PLAN_MAX),/7 characters too many.*Nothing was saved/);
 assert.match(tooLong("fr","Plan","x".repeat(DISCHARGE_PLAN_MAX+7),DISCHARGE_PLAN_MAX),/7 caractères de trop.*Rien n’a été enregistré/);
});
test("no discharge form cuts the medicines or the plan: computer and phone",()=>{
 const forms=read("apps/web/components/dashboards/doctor/drawn/DoctorAdtForms.tsx"),f=forms.slice(forms.indexOf("function DischargePlanningDrawn"),forms.indexOf("Discharge authorisation ----"));
 assert.doesNotMatch(f,/slice\(0,|maxLength=\{1800\}/);assert.match(f,/useState\(medicines\)/);assert.match(f,/tooLong\(lang,/);assert.match(f,/leftWords\(lang,folded\.length,DISCHARGE_PLAN_MAX\)/);
 const rec=read("apps/web/components/wards-maternity/InpatientRecord.tsx"),d=rec.slice(rec.indexOf('if(k==="dcplan")'),rec.indexOf('if(k==="ama")'));
 assert.doesNotMatch(d,/slice\(0,/);assert.match(d,/tooLong\(l,/);
 assert.doesNotMatch(read("apps/workforce-mobile/src/doctor/consultEncounter.ts"),/plan\.trim\(\)\.slice/);
 assert.doesNotMatch(read("apps/workforce-mobile/src/drawn/wire/doctor/ward.ts"),/plan = values\[2\]\.trim\(\)\.slice/);
});
test("form, service, database and contract keep the same length of medicines",()=>{
 assert.equal(DISCHARGE_MEDICINES_MAX,4000);
 assert.match(read(J+"wardlist/DischargePlan.java"),/MAX_MEDICINES=4000/);
 assert.match(read(DB+"migration/V1700__m04_discharge_medicines_kept_whole.sql"),/CHECK \(length\(medicines\) <= 4000\)/);
 assert.match(read("apps/web/components/wards-maternity/ward-record-spec.ts"),/name:"meds"[^}]*keep:4000/);
 const p=json("contracts/openapi/medicuria-m04-adt-workflow-v1.json").paths["/api/v1/clinical/adt/encounters/{encounterId}/discharge-plan"];
 assert.equal(p.post.requestBody.content["application/json"].schema.properties.medicines.maxLength,4000);
 assert.equal(p.get.responses["200"].content["application/json"].schema.properties.plan.properties.medicines.maxLength,4000);
});

test("every free-text allergy without a match is said to be not checked automatically",()=>{
 const list=[{allergyId:"a",substance:"the red tablets",coded:false},{allergyId:"b",substance:"Penicillin",coded:false},{allergyId:"c",substance:"Aspirin",coded:true}];
 assert.deepEqual(allergy.notChecked(list,[{allergyId:"b",substance:"Penicillin",kind:"SAME_NAME",family:null}]).map(x=>x.allergyId),["a"]);
 assert.deepEqual(allergy.notChecked(list,undefined).map(x=>x.allergyId),["a","b"]);assert.deepEqual(allergy.notChecked(null,null),[]);
 assert.match(allergy.notCheckedWords(false),/not checked automatically/i);assert.match(allergy.notCheckedWords(true),/non vérifiée automatiquement/i);
 const ui=read("apps/web/components/medication/AllergyReading.tsx");
 assert.match(ui,/data-allergy-unchecked/);assert.match(ui,/notChecked\(reading\.allergies,reading\.matchedAllergies\)/,"also on the signed prescription");
 assert.match(read("apps/workforce-mobile/src/consult/OrderPanels.tsx"),/allergyNotChecked/);assert.match(read("apps/workforce-mobile/src/consult/orders.ts"),/coded\?: boolean/);
});
test("the service compares one spelling of a name with another, and loosens nothing",()=>{
 const j=read(J+"medication/MedicationAllergyMatch.java");
 assert.match(j,/static String spelling\(/);assert.match(j,/x\.equals\(y\)\|\|spelling\(x\)\.equals\(spelling\(y\)\)/);
 assert.match(read("services/clinical-core/src/test/java/org/medicuria/medication/MedicationAllergyMatchTest.java"),/amoxicilin/);
});

test("a note of the round sends its checks as not asked, never as not done",()=>{
 assert.deepEqual(rounds.NOT_ASKED,{checkPain:null,checkPosition:null,checkToileting:null,checkPossessions:null,checkIvSite:null,checkSkinFalls:null});
 for(const f of ["components/wards-maternity/InpatientRecord.tsx","components/nursing/WardRoundNote.tsx","lib/nursing/vital-round.ts"]){
  const s=read("apps/web/"+f);assert.ok(s.includes("...NOT_ASKED"),f);assert.doesNotMatch(s,/checkPain:false/,f);}
});
test("the log of rounds tells not asked from not done, in both languages",()=>{
 const all=v=>({pain:v,position:v,potty:v,possessions:v,ivSite:v,skinFalls:v});
 assert.equal(rounds.checksWords(all(null),"en"),"Not asked");assert.equal(rounds.checksWords(all(null),"fr"),"Non demandé");
 assert.equal(rounds.checksWords(all(true),"en"),"6/6");assert.equal(rounds.checksWords({...all(true),pain:false},"en"),"5/6");
 assert.equal(rounds.checksWords({...all(true),pain:null},"fr"),"5/5 · 1 non demandé");
 const p=read("apps/web/components/beds/WardRoundsPanel.tsx");assert.equal(p.split("checksWords(r.checks,lang)").length-1,2,"screen and paper");assert.doesNotMatch(p,/\+"\/6"|\{passed\}\/6/);
});
test("service, database and contract keep not asked as empty; a note is still needed",()=>{
 const b=read(J+"facility/WardBoardJdbc.java"),h=read(J+"facility/BedOccupancyHttpHandler.java"),sql=read(DB+"migration/V1701__m04_round_check_not_asked.sql");
 assert.match(b,/Boolean\[\] checks/);assert.match(b,/getObject\(10,Boolean\.class\)/);assert.match(h,/v!=null&&!\(v instanceof Boolean\)/);
 for(const c of ["pain","position","toileting","possessions","iv_site","skin_falls"]){assert.match(sql,new RegExp("ALTER COLUMN check_"+c+" DROP NOT NULL"));assert.match(sql,new RegExp("check_"+c+" IS TRUE"));}
 const s=json("contracts/openapi/medicuria-m04-bed-occupancy-v1.json").paths["/api/v1/clinical/wards/{wardId}/rounds"].post.requestBody.content["application/json"].schema;
 for(const k of Object.keys(rounds.NOT_ASKED)){assert.deepEqual(s.properties[k].type,["boolean","null"]);assert.ok(s.required.includes(k));}
 const r=json("contracts/openapi/medicuria-m04-adt-workflow-v1.json").paths["/api/v1/clinical/adt/encounters/{encounterId}/rounds"].get.responses["200"].content["application/json"].schema.properties.rounds.items.properties.checks;
 for(const v of Object.values(r.properties))assert.deepEqual(v.type,["boolean","null"]);
});

test("low haemoglobin and protein in the urine are a prompt to the midwife, never a diagnosis",()=>{
 assert.deepEqual(card.cardPrompts({},"en"),[]);assert.deepEqual(card.cardPrompts({lowHaemoglobin:false,proteinFound:null},"fr"),[]);
 const en=card.cardPrompts({lowHaemoglobin:true,proteinFound:true},"en"),fr=card.cardPrompts({lowHaemoglobin:true,proteinFound:true},"fr");
 assert.equal(en.length,2);assert.match(en[0],/Haemoglobin below the hospital's limit/);assert.match(en[1],/Protein in the urine/);assert.match(fr[0],/Hémoglobine sous la limite de l’hôpital/);assert.match(fr[1],/Protéines dans les urines/);
 for(const x of [...en,...fr])assert.doesNotMatch(x,/ana?emi|anémi|eclampsi|éclampsi/i);
 const page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx");assert.equal(page.split("cardPrompts(").length-1,3,"open record, list of visits, paper");
});
test("the limits are settings of the hospital with their source, and the database judges each visit by them",()=>{
 const all=json("registers/facility-settings.d/maternity.json"),get=k=>all.find(x=>x.key===k);
 const hb=get("maternity.antenatal.haemoglobin_low_g_l"),second=get("maternity.antenatal.haemoglobin_low_second_trimester_g_l"),urine=get("maternity.antenatal.urine_protein_from");
 assert.equal(hb.default,110);assert.equal(second.default,105);assert.equal(urine.default,"PLUS_1");
 assert.match(hb.basis,/WHO.*2024/);assert.match(second.basis,/WHO.*2024/);assert.match(urine.basis,/NG133/);
 const sql=read(DB+"migration/V1702__m10_antenatal_test_prompts.sql");
 assert.match(sql,/SELECT 110/);assert.match(sql,/SELECT 105/);assert.match(sql,/'PLUS_1'/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/BEFORE INSERT ON maternity_antenatal_visits/);
 const jdbc=read(J+"nursing/MaternityJdbc.java"),h=read(J+"nursing/MaternityHttpHandler.java");
 assert.match(jdbc,/low_haemoglobin AS \\"lowHaemoglobin\\"/);assert.match(jdbc,/protein_found AS \\"proteinFound\\"/);assert.match(h,/case "antenatal-test-settings"->svc\.readAntenatalTestSettings\(a\)/);
 assert.ok(json("contracts/openapi/medicuria-maternity-v1.json").paths["/antenatal-test-settings"].post);
 assert.match(read("apps/web/lib/maternity/proxy-policy.ts"),/"antenatal-test-settings"/);
 assert.match(read(DB+"runtime-authority/R1702__m10_antenatal_test_prompts_runtime_scope.sql"),/maternity_antenatal_test_settings/);
});
test("each migration has its way back",()=>{
 for(const f of ["U1700__m04_discharge_medicines_kept_whole","U1701__m04_round_check_not_asked","U1702__m10_antenatal_test_prompts"])assert.ok(existsSync(at(DB+"undo/"+f+".sql")),f);
});

test("a note written on the phone is refused when it is too long, never cut",()=>{
 const dir=new URL("../apps/workforce-mobile/src/drawn/wire/doctor/",import.meta.url);
 const common=readFileSync(new URL("common.ts",dir),"utf8"),clinic=readFileSync(new URL("clinic.ts",dir),"utf8");
 assert.doesNotMatch(common+clinic,/slice\(0, ?8000\)/);
 assert.match(common,/body = wholeNote\(ctx, text\);\n  await onVisit/);
 assert.match(clinic,/wholeNote\(a\.ctx, a\.values\[0\]\.trim\(\)\), p = /);
});
