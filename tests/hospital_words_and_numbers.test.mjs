import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {hospitalLabel,hospitalWords} from "../apps/web/lib/triage/hospital-words.ts";
import {parseAlertChange} from "../apps/web/lib/observation-governance.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const CORE="services/clinical-core/",J=CORE+"src/main/java/org/medicuria/",list=JSON.parse(read("registers/facility-settings.d/hospital-own-words.json"));
const V=CORE+"db/migration/V1621__hospital_own_words_beside_the_standard_lists.sql",U=CORE+"db/undo/U1621__hospital_own_words_beside_the_standard_lists.sql";
const codes=text=>[...text.matchAll(/"([A-Z][A-Z0-9_]+)"/g)].map(m=>m[1]);

test("each setting has the name, the default and the bounds of the clinical service, and both languages",()=>{
 const java=read(J+"triage/ArrivalOption.java"),contract=read("contracts/openapi/medicuria-m03-arrival-identify-v1.yaml"),page=read("apps/web/lib/facility-configuration/facility-settings.json");
 assert.equal(list.length,8);
 for(const s of list){
  const name=s.web.write.fixed.setting,field=s.web.valuePath;
  for(const f of ["labelEn","labelFr","helpEn","helpFr","basis"])assert.ok(s[f]?.trim(),s.key+" "+f);
  assert.ok(contract.includes(name)&&contract.includes(field+":"),s.key);assert.ok(page.includes('"'+s.key+'"'),s.key+": run tools/build_facility_settings.py");
  if(s.type==="integer")assert.ok(java.includes(`${name}("${field}",${s.min},${s.max},${s.default})`),s.key);
  else{assert.deepEqual(s.default,[],"empty: nothing changes until the hospital adds a word");assert.ok(java.includes(`${name}("${field}",Set.of(`),s.key);}
 }
});
test("the standard codes are the same in the setting, the module, the database and the undo file",()=>{
 const option=read(J+"triage/ArrivalOption.java"),sql=read(V),undo=read(U);
 for(const [field,file,marker] of [["observationAnswers","observation/ObservationAlertJdbc.java","ACTIONS=Set.of("],["scanReasons","doseadministration/DoseAdministrationModel.java","SCAN_UNAVAILABLE=Set.of("],["newbornCare","nursing/MaternityRules.java","NEWBORN_CARE=List.of("],["queueRemoveReasons","triage/ReceptionQueueHttpHandler.java","REMOVE_REASONS=Set.of("]]){
  const after=(t,m)=>{const i=t.indexOf(m);assert.ok(i>=0,m);return codes(t.slice(i+m.length,t.indexOf(")",i)));};
  const standard=after(option,`("${field}",Set.of(`);assert.deepEqual(standard,after(read(J+file),marker),field);
  if(field==="queueRemoveReasons")continue;
  assert.ok(sql.includes(`'${field}', '${standard.join(",")}'`),field+" in V1621");assert.ok(undo.includes("NOT IN ('"+standard.join("','")+"')"),field+" in U1621");
 }
 assert.match(sql,/FUNCTION hospital_own_word\([^)]*\) RETURNS boolean\n LANGUAGE sql STABLE SET search_path = public, pg_temp/,"a restore finds the table");
 assert.match(read(CORE+"db/runtime-authority/R1621__hospital_own_words_runtime_scope.sql"),/GRANT EXECUTE ON FUNCTION hospital_own_word\(uuid,uuid,text,text\) TO medicuria_clinical_runtime/);
});
test("the service asks whether a word is the hospital's after a repeat was answered, never before",()=>{
 const act=read(J+"triage/ReceptionQueueHttpHandler.java");assert.ok(act.indexOf("ArrivalOption.QUEUE_REMOVE_REASONS.has(")>act.indexOf("if(repeat.isPresent())"));
 const care=read(J+"nursing/MaternityJdbc.java");assert.ok(care.indexOf('HospitalWords.known(c,a,"newbornCare"')>care.indexOf('existing(c,"maternity_newborn_care"'));
 assert.match(read(J+"doseadministration/DoseAdministrationJdbc.java"),/scan_reason_required"\);\n    if\(!DoseAdministrationModel\.SCAN_UNAVAILABLE\.contains/);
 assert.match(read(J+"observation/ObservationAlertJdbc.java"),/!ACTIONS\.contains\(action\)&&!HospitalWords\.known\(c,a,"observationAnswers",action\)/);
});
test("the pages read the hospital's words and leave out what is no word",()=>{
 const words=hospitalWords({scanReasons:[{code:"POWER_CUT",en:"Power cut",fr:"Coupure de courant"},{code:"bad code",en:"x",fr:"y"},null]},"scanReasons");
 assert.deepEqual(words.map(w=>w.code),["POWER_CUT"]);assert.equal(hospitalLabel(words,"POWER_CUT",true),"Coupure de courant");assert.equal(hospitalLabel(words,"GONE",false),undefined);
 assert.deepEqual(hospitalWords(null,"scanReasons"),[]);assert.deepEqual(hospitalWords({scanReasons:"x"},"scanReasons"),[]);
 const change={commandId:"11111111-1111-4111-8111-111111111111",version:1};
 assert.ok(parseAlertChange("action",{...change,actionCode:"FAMILY_CALLED"}));assert.equal(parseAlertChange("action",{...change,actionCode:"family called"}),null);
 for(const [file,name] of [["components/observations/ObservationGovernance.tsx","observationAnswers"],["components/nursing/NurseMedicationRound.tsx","scanReasons"],["components/dose-administration/DoseAdministrationWorkbench.tsx","scanReasons"],["components/wards-maternity/MaternityDrawn.tsx","newbornCare"],["components/dashboards/office/ReceptionPages.tsx","queueRemoveReasons"]])
  assert.ok(read("apps/web/"+file).includes('useHospitalWords("'+name+'")'),file);
});
test("the colours of the waiting time and the plan of an observation bed come from the service",()=>{
 assert.match(read("apps/web/components/dashboards/triage/TriageDashboard.tsx"),/mins>=limits\.waitLate\?"urgent":mins!==null&&mins>=limits\.waitAttention/);
 assert.match(read("apps/web/lib/triage/use-triage-options.ts"),/waitAttention:30,waitLate:60/);
 assert.ok(read("apps/web/components/dashboards/triage/emergency/EdScreens.tsx").includes("c.observationPlan"));
 assert.ok(read(J+"triage/EmergencyCaseEventHttpHandler.java").includes('m.put("observationPlan"'));
});
test("a merge notice says when the merge was made, so a retry sends the same words",()=>{
 assert.match(read(J+"events/ClinicalOutboxDispatcher.java"),/delivery_attempts,fence,created_at /);
 assert.match(read(J+"registration/PatientOhnMergeRelay.java"),/e\.createdAt\(\)!=null\?e\.createdAt\(\):clock\.instant\(\)/);
});
