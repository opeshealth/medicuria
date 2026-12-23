// The hospital stay repairs (V1240, V1241), read from the source: what a signed order, a death, a discharge taken back and a handover must do.
import test from "node:test";
import {wardDietRequest} from "../apps/web/lib/nutrition/client.ts";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/",M="services/clinical-core/db/migration/";
const setting=f=>JSON.parse(read("registers/facility-settings.d/"+f))[0];

test("a signed ward order makes its doses in the same transaction, and never twice",()=>{
 const orders=read(J+"medication/MedicationJdbc.java"),doses=read(J+"medication/MedicationDoses.java");
 assert.match(orders,/int doses=scheduleDoses\(c,a,order,/);
 assert.match(doses,/scheduled_at>=\?",r->1,a\.tenantId\(\),order,now\)\.isPresent\(\)\)return 0/);
 assert.match(doses,/scheduled_at=\?",r->1,a\.tenantId\(\),order,at\)\.isPresent\(\)\)return false/);
});
test("the end of a stay stops the medicines and closes the visit where the bed is freed",()=>{
 const adt=read(J+"facility/AdtWorkflowJdbc.java"),beds=read(J+"facility/BedOccupancyJdbc.java");
 assert.equal((adt.match(/stay\.stopMedicines\(c,a,command,/g)??[]).length,2,"a confirmed outcome and a recorded death");
 assert.match(beds,/stay\.stopMedicines\(c,a,command,/);
 assert.match(read(J+"medication/MedicationDoses.java"),/AND NOT "\+org\.medicuria\.facility\.api\.StayReads\.ended\("o"\)/);
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])assert.ok((read(J+root).match(/withStayEnding\(/g)??[]).length>=3,root);
});
test("a discharge can be taken back from the ward, with a reason",()=>{
 assert.match(read("apps/web/lib/beds/proxy-policy.ts"),/cancel-discharge/);
 assert.match(read("apps/web/components/wards-maternity/InpatientRecord.tsx"),/"cancel-discharge\/"\+e/);
});
test("a care plan needs a second person only when the hospital asks; the database reads the same setting",()=>{
 const s=setting("nursing-care-plan-second-person.json");assert.equal(s.key,"m10.carePlan.secondPerson");assert.equal(s.default,false);
 assert.match(read(J+"nursing/CarePlanSettings.java"),/SELECT nursing_care_plan_second_person\(\?,\?\)/);
 assert.match(read(M+"V1240__m04_m08_m10_hospital_stay_repairs.sql"),/decided_by <> proposed_by OR second_person_required IS FALSE/);
 assert.equal((read("apps/web/lib/nursing/proxy-policy.ts").match(/"care-plan-settings"/g)??[]).length,2,"read and write");
});
test("a handover without a published shift is the hospital's choice; a nurse HR has stopped is always refused",()=>{
 const h=read(J+"nursing/NursingHandoverJdbc.java");
 assert.equal((h.match(/verifiedShift\(a\.actorId\(\),now\)/g)??[]).length,6,"send, accept, refuse, take back, and the two ward steps");
 assert.equal((h.match(/ allowed\(c,a,/g)??[]).length,4);assert.match(h,/"WITHHELD"\.equals\(s\.check\(\)\)\)throw new Refused\("withheld_by_hr"\)/);
 const s=setting("nursing-handover-shift.json"),key="nursing.handover_without_verified_shift",sql=read(M+"V1385__m10_handover_shift_check.sql");
 assert.equal(s.key,"workflowRules."+key);assert.equal(s.default,true);assert.ok(sql.includes("('"+key+"', true)"));
 const checks=sql.slice(sql.indexOf("ADD CONSTRAINT"));assert.equal((checks.match(/ADD CONSTRAINT/g)??[]).length,4);
 assert.doesNotMatch(checks,/'WITHHELD'/,"no constraint accepts that answer");
 const words=read("apps/web/lib/nursing/task-direction.ts");for(const c of ["handover_needs_shift","withheld_by_hr"])assert.match(words,new RegExp(" "+c+":\\{en:\"[^\"]+\",fr:\"[^\"]+\"\\}"));
 assert.match(read("apps/web/components/nursing/NursingWorkbench.tsx"),/Service non vérifié/);
});
test("new visits, arrivals and orders are refused for a deceased patient",()=>{
 for(const f of ["facility/GatedPlacementGuard.java","imaging/ImagingJdbc.java","laboratory/LabOrderService.java","medication/MedicationJdbc.java"])assert.match(read(J+f),/DeathMarks\.deceased\(/,f);
 assert.match(read("services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java"),/cancelForDeath\(a,key,req\.patientRef\(\)\)/);
 // Brought in dead is a death too: the backfill and the trigger of V1241 mark both outcomes.
 assert.equal(read("services/clinical-core/db/migration/V1241__m01_patient_death_mark.sql").match(/code IN \('DECEASED','DEAD_ON_ARRIVAL'\)/g)?.length,2);
});
test("a death recorded in the emergency room or by the records office stops the medicines, and nothing starts again by itself",()=>{
 assert.match(read(J+"triage/EmergencyCaseEvents.java"),/DEATHS\.contains\(code\)\)stay\.stopMedicines\(c,a,command,patientId,null,true,now\)/);
 assert.match(read(J+"registration/PatientDeathMarks.java"),/followers\.stopOrders\(c,a,command,patient,now\)/);
 for(const f of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"]){const root=read(J+f);assert.match(root,/registry\.recordedDeaths\(/,f);assert.match(root,/mergencyCaseEvents[\s\S]*withStayEnding\(stayEnding\)/,f);}
 const page=read("apps/web/components/registry/DeathMark.tsx");
 assert.match(page,/do not start again by themselves: the doctor orders them again/);assert.match(page,/ne reprennent pas d’eux-mêmes : le médecin les prescrit à nouveau/);
});
test("the kitchen sees the diet the ward wrote until a newer order answers it",()=>{
 const at="2026-12-23T08:00:00Z",later="2026-12-23T09:00:00Z";
 assert.equal(wardDietRequest({wardDiet:" ",wardDietAt:at}),null);
 assert.deepEqual(wardDietRequest({orderId:null,wardDiet:"No salt",wardDietAt:at}),{text:"No salt",ordered:false});
 assert.deepEqual(wardDietRequest({orderId:"x",approvedAt:at,wardDiet:"No salt",wardDietAt:later}),{text:"No salt",ordered:true});
 assert.equal(wardDietRequest({orderId:"x",approvedAt:later,wardDiet:"No salt",wardDietAt:at}),null);
});
