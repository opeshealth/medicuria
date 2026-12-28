/** Day round of 26 December 2026: the hospital's own witness list, a lost answer in the medication round, reasons in words, doses in the doctor's workspace, the first ward of a round. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseBody} from "../apps/web/lib/medication/medication-bff.mjs";
import {optionWord,presentInput,proposal} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {lastDoseGiven} from "../apps/web/lib/dose-administration/last-dose-given.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const settings=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const id="0f0e0d0c-1111-4222-8333-444455556666",patient="0f0e0d0c-1111-4222-8333-444455557777";

test("the setting starts with the medicines in force, sends one name on each line, and an emptied list is a choice",()=>{
 const s=settings.find(x=>x.key==="medication.witness_list");assert.ok(s);
 assert.deepEqual(s.default,[],"nothing changes on the day of the update");
 assert.match(s.helpEn,/diazepam, ketamine, phenobarbital and tramadol/);assert.match(s.helpFr,/diazépam, kétamine, phénobarbital et tramadol/);
 const words=["diazepam","tramadol"],now={words,version:3},input=presentInput(s.web,now);assert.equal(input.words,words.join("\n"));
 const made=proposal(s.web.write,{...input,reasonCode:"HOSPITAL_POLICY"},id,now);
 assert.deepEqual(made.body,{commandId:id,expectedVersion:3,words:words.join("\n"),reasonCode:"HOSPITAL_POLICY"});
 assert.ok(parseBody("witnessListChange",made.body));
 const empty=proposal(s.web.write,{words:"",reasonCode:"HOSPITAL_POLICY"},id,now);assert.equal(empty.body.words,"");assert.ok(parseBody("witnessListChange",empty.body));
 for(const bad of [{...made.body,words:["diazepam"]},{...made.body,facilityId:id},{...made.body,reasonCode:"x"}])assert.equal(parseBody("witnessListChange",bad),null);
});
test("the general rule stays on and names the list; the list says that controlled medicines are always witnessed",()=>{
 const rule=settings.find(x=>x.key==="workflowRules.medication.manual_dose_second_person"),list=settings.find(x=>x.key==="medication.witness_list");
 assert.equal(rule.default,true);
 assert.match(rule.helpEn,/Medicines that always need a witness/);assert.match(rule.helpFr,/Médicaments qui exigent toujours un témoin/);
 assert.match(list.helpEn,/morphine, codeine/);assert.match(list.helpFr,/morphine, la codéine/);
});
test("the database puts the list on the check and never touches the fixed list of controlled medicines",()=>{
 const sql=read("services/clinical-core/db/migration/V1507__m08_m09_hospital_witness_list.sql");
 assert.match(sql,/FUNCTION medication_witness_words_default\(\)[^;]*'\{\}'::text\[\]/);
 assert.match(sql,/NEW\.hospital_witness_list := medication_dose_on_witness_list/);assert.match(sql,/this hospital asks for a witness for this medicine/);
 assert.doesNotMatch(sql,/FUNCTION medication_name_is_controlled|(DROP|DISABLE) TRIGGER/);
});
test("no answer keeps the rows and the typed dose and offers the same step again",()=>{
 const x=read("apps/web/components/nursing/NurseMedicationRound.tsx"),words=read("apps/web/components/nursing/nurse-medication-round-i18n.ts");
 assert.match(x,/if\(!opts\?\.quiet&&!lost&&isRefusalCode\(r\.error\)&&!stepOnly\(r\.status,r\.error\)\)setRefusal/);
 assert.match(x,/else if\(!r\.ok&&!noAnswer\(r\.status,r\.error\)&&isRefusalCode/);assert.match(x,/else if\(work\)setWorkStale\(true\)/);
 assert.match(x,/lost\.step==="give"\?give\(d\):notGiven\(d,lost\.why,lost\.escalation\)/);assert.match(x,/if\(!r\.ok&&r\.lost\)return askAgain\(d\)/);
 assert.equal([...words.matchAll(/noAnswer:"/g)].length,2);
});
test("no setting shows the code of a reason",()=>{
 for(const s of settings)for(const f of s.web?.write?.fields??[])if(/reasonCode$/.test(f.name))for(const o of f.options??[])for(const l of ["en","fr"])
  assert.notEqual(optionWord(f,o,l),o,s.key+" "+o);
 assert.equal(optionWord({optionLabels:{CORRECTION:["Mine","Le mien"]}},"CORRECTION","fr"),"Le mien");
 assert.equal(optionWord({options:["AT_ONCE","HOSPITAL_POLICY"]},"HOSPITAL_POLICY","en"),"As the hospital’s policy says");
 assert.match(read("apps/web/components/facility-configuration/SettingsRegister.tsx"),/\{optionWord\(f,o,locale\)\}/);
});
test("the doctor sees the last dose given of each prescription, and nothing is claimed from another chart",()=>{
 const dose=(orderId,status,occurredAt)=>({orderId,status,record:occurredAt?{occurredAt}:null});
 const chart={patientId:patient.toUpperCase(),doses:[dose("A1","ADMINISTERED","2026-12-26T08:00:00Z"),dose("a1","ADMINISTERED","2026-12-26T06:00:00Z"),dose("a1","SCHEDULED"),dose("b2","REFUSED","2026-12-26T08:00:00Z")]};
 assert.deepEqual(lastDoseGiven(chart,patient),{a1:"2026-12-26T08:00:00Z"});
 assert.equal(lastDoseGiven(chart,id),null);assert.equal(lastDoseGiven({code:"forbidden"},patient),null);
 const x=read("apps/web/components/consultation/ConsultationOverview.tsx");assert.equal([...x.matchAll(/\{doseBadge\(o\.orderId\)\}/g)].length,2);
 assert.match(x,/doseAt\?\{tone:"good" as const,result:t\.lastDose/,"also on the drawn page");
});
test("a round with no ward known asks for the ward and opens no patient",()=>{
 const x=read("apps/web/components/nursing/WardRound.tsx");
 assert.match(x,/const askWard=begin&&!handed&&!picked&&wardRows\.length>1&&!wardRows\.some/);
 assert.ok(x.indexOf(":askWard?")>0&&x.indexOf(":askWard?")<x.indexOf(":<WardRound lang={lang}"));
});
