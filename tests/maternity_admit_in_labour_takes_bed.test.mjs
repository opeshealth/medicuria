// Launch test MA7 (28 December 2026): "Admit in labour" with a bed saved the labour and answered "the bed is NOT taken on the bed board: she has no
// single open visit. Ask the reception to open one, then the admissions desk." The page itself tried to find her visit and ask the admissions desk
// for the bed, after the labour was saved; a woman with no open visit (or two) was sent back to two desks and the bed stayed free for everyone else.
// Now the maternity service does it in the step that saves the labour: it continues or opens her visit, admits her and gives the bed, in one
// transaction with the ordinary bed event and audit record; a bed that cannot be given refuses the whole step.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Line ends differ between a Windows checkout and the build machine: every source is read with plain line ends.
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const J="services/clinical-core/src/main/java/org/medicuria/";
const page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx"),client=read("apps/web/lib/maternity/client.ts");
const jdbc=read(J+"nursing/MaternityJdbc.java"),handler=read(J+"nursing/MaternityHttpHandler.java");
const visits=read(J+"longitudinal/LabourVisits.java"),bedWork=read(J+"facility/BedOccupancyJdbc.java"),guard=read(J+"facility/GatedPlacementGuard.java"),placement=read(J+"facility/LabourBedPlacement.java");
const contract=JSON.parse(read("contracts/openapi/medicuria-maternity-v1.json"));
const labstart=page.slice(page.indexOf('case "labstart":{'),page.indexOf('case "reading":'));

test("the page sends the bed itself and no longer looks for her visit or sends her to two desks",()=>{
 assert.match(labstart,/bedId:takes\.key\.toLowerCase\(\)/);
 assert.match(labstart,/const takes=choice&&!choice\.patientId\?choice:undefined;/,"a bed she already holds is not asked for again");
 for(const gone of ["encounter-worklist-patient","readEncounterSummary","postEncounterCommand","no single open visit","Ask the reception to open one"])assert.ok(!page.includes(gone),gone);
 assert.match(labstart,/Another woman holds this bed\. Choose another bed\./);
});

test("what the service says about the bed is said in English and French, and the bed board of the page is read again",()=>{
 for(const state of ["BED_TAKEN","ALREADY_IN_BED","REQUESTED","NOT_TAKEN"])assert.ok(page.includes('admission==="'+state+'"'),state);
 for(const waits of ["second_person","consent_required"])assert.ok(page.includes('waitsFor==="'+waits+'"'),waits);
 const words=page.slice(page.indexOf("const bedWords="),page.indexOf("const submit=async"));
 assert.equal((words.match(/why\("/g)??[]).length,(words.match(/why\("[^"]+","[^"]+"\)/g)??[]).length+(words.match(/why\("Bed "\+label/g)??[]).length,"every sentence has its French");
 assert.match(words,/why\("Bed "\+label\+" is taken on the bed board\.","Le lit "\+label\+" est pris sur le tableau des lits\."\)/);
 assert.equal(labstart.split("void loadBeds(locale)").length-1,2,"after a save and after a refusal of the bed");
 // Only when a rule of the hospital leaves the bed to somebody else is the admissions desk told which ward was asked.
 assert.match(labstart,/adm\?\.admission==="REQUESTED"&&!!woman&&!!takes&&typeof adm\.encounterId==="string"&&await tellDesk\(woman,adm\.encounterId,takes\)/);
});

test("every refusal of the bed has its own words, and says that nothing was saved",()=>{
 for(const code of ["bed_occupied","bed_reserved","bed_not_clean","bed_out_of_service","ward_closed","patient_deceased","visit_unavailable"]){
  const m=client.match(new RegExp("\\n  "+code+':\\["([^"]+)","([^"]+)"\\]'));
  assert.ok(m,code);assert.match(m[1],/Nothing was saved/);assert.match(m[2],/Rien n'a été enregistré/);
  assert.match(handler,new RegExp('"'+code+'"[^;]*->409;'),code+" answers 409");
 }
});

test("the service admits her in the transaction of the labour: visit, bed, labour, or nothing",()=>{
 const start=jdbc.slice(jdbc.indexOf("public Result startLabour(TrustedAccessContext a,UUID command,UUID pregnancy,String bed,UUID bedId"),jdbc.indexOf("private static final String READING="));
 // One transaction, and the admission comes before the labour row so that a refused bed leaves nothing behind.
 assert.equal(start.split("NursingDb.tx(").length-1,1);
 assert.ok(start.indexOf("admit(c,a,command,patient,bedId,reason,now)")<start.indexOf("INSERT INTO maternity_labours"));
 assert.match(start,/NursingDb\.need\(a,"maternity:write"\)/);
 assert.match(start,/if\(labourBed\.inBed\(c,a,patient\)\)\{out\.put\("admission","ALREADY_IN_BED"\);return out;\}/);
 assert.match(start,/labourVisit\.admit\(c,a,command,patient,bedId,reason,now\)/);
 assert.match(start,/labourBed\.take\(c,a,command,bedId,visit\.encounterId\(\),patient,now\)/);
 // Only a rule of the hospital leaves the labour saved without the bed; a bed that is taken refuses everything.
 assert.match(jdbc,/BED_WAITS=java\.util\.Set\.of\("ward_privilege_required","consent_required"\)/);
 assert.match(start,/if\(!BED_WAITS\.contains\(refused\.code\(\)\)\)throw new Refused\(refused\.code\(\)\);/);
 // Maternity reaches the visit and the bed through the modules' api only.
 assert.doesNotMatch(jdbc,/org\.medicuria\.(longitudinal|facility)\.(?!api\.)[A-Z]/);
 assert.match(handler,/Set\.of\("commandId","pregnancyId","bed","membranes"\),Set\.of\("bedId","admissionReason"\)/);
});

test("her visit is opened with the ordinary steps of a visit, and the hospital's second-person rule is kept",()=>{
 for(const op of ["encounter.checkin","encounter.activate","encounter.request_admission","encounter.approve_admission","encounter.propose_bed","encounter.release_bed_proposal"])assert.ok(visits.includes('"'+op+'"'),op);
 assert.match(visits,/EncounterActions\.run\(new ClinicalCaseCore\(store\),scope,actor,new Command\(own,s\.revision,now\),op,in,new EncounterActions\.Alone\(alone,false\)\)/);
 assert.match(visits,/boolean alone=!WorkflowRules\.on\(c,a,WorkflowRule\.ENCOUNTER_ADMISSION_SECOND_PERSON\);/);
 assert.match(visits,/alone\?Set\.of\("encounter\.write","encounter\.admission\.approve"\):Set\.of\("encounter\.write"\)/,"the right to approve only where the hospital lets one person admit");
 assert.match(visits,/if\(!alone\)return new Admission\(visit,false\);/);
 assert.match(visits,/persistence\.within\(c\)/,"on the connection of the labour, never one of its own");
 assert.match(visits,/provisioning\.initializeWithin\(c,/);
 assert.match(visits,/DeathMarks\.deceased\(c,a\.tenantId\(\),patient\)/);
});

test("the bed is given by the ordinary placement, with its event and audit record, on the same connection",()=>{
 assert.match(bedWork,/Placement placeWithin\(Connection c,[^)]*\) throws SQLException \{\n  return place\(c,a,command,bed,encounter,patient,now,PlacementGuard\.Kind\.ADMIT\);/);
 const place=bedWork.slice(bedWork.indexOf("private Placement place("),bedWork.indexOf("/** Places an admitted encounter in a bed."));
 for(const step of ['Refused("bed_occupied")','Refused("bed_not_clean")','INSERT INTO bed_assignments','"bed.assigned"','FacilityAudit.done(']) assert.ok(place.includes(step),step);
 assert.match(placement,/guard\)\.forLabour\(\)/);assert.match(placement,/beds\.placeWithin\(c,a,command,bed,encounter,patient,now\)/);
 // The labour's guard leaves out only the question to the visit; the patient, the death mark, the ward right, the consent and a held bed stay.
 const labour=guard.slice(guard.indexOf("public BedOccupancyJdbc.PlacementGuard forLabour()"),guard.indexOf("private void recorded("));
 assert.match(labour,/recorded\(c,a,kind,wardId,encounter,patient\);requireNotHeld\(c,a,bedId,encounter\);/);assert.doesNotMatch(labour,/gateway/);
 const recorded=guard.slice(guard.indexOf("private void recorded("),guard.indexOf("private static void requireNotHeld("));
 for(const check of ["patients.requireActive(a,patient)","DeathMarks.deceased(","ward_placement_allowed(","admission.consent_required"])assert.ok(recorded.includes(check),check);
 // The ordinary placement still asks the visit.
 const check=guard.slice(guard.indexOf("@Override public void check("),guard.indexOf("public BedOccupancyJdbc.PlacementGuard forLabour()"));
 for(const code of ["encounter_unverified","admission_not_approved","bed_not_proposed"])assert.ok(check.includes(code),code);
});

test("both deployments connect it, and the contract says it",()=>{
 for(const root of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"]){
  const src=read(J+root);
  assert.match(src,/\.withLabourAdmission\(new org\.medicuria\.longitudinal\.LabourVisits\(persistence,/,root);
  assert.match(src,/new org\.medicuria\.facility\.LabourBedPlacement\(new GatedPlacementGuard\(/,root);
 }
 const post=contract.paths["/labours"].post,body=post.requestBody.content["application/json"].schema;
 assert.deepEqual(body.required,["commandId","pregnancyId","bed","membranes"],"an older page still saves a labour");
 assert.equal(body.properties.bedId.format,"uuid");assert.equal(body.properties.admissionReason.maxLength,200);
 assert.deepEqual(post.responses["201"].content["application/json"].schema.properties.admission.enum,["BED_TAKEN","ALREADY_IN_BED","REQUESTED","NOT_TAKEN"]);
 for(const code of ["bed_occupied","bed_reserved","bed_not_clean","bed_out_of_service","ward_closed"])assert.ok(post.description.includes(code),code);
});
