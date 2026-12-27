// The last second-person checks of the care services are hospital settings (V1590 clinical, V1780 operations, V1574 patient portal): two people as shipped.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const CJ="services/clinical-core/src/main/java/org/medicuria/",OJ="services/operations-core/src/main/java/org/medicuria/operations/";
const V1590="V1590__m01_m06_m12_the_last_second_person_checks_are_settings",V1780="V1780__m14_m15_blood_checks_and_recovery_handover_by_one_person_are_settings",V1574="V1574__m18_result_and_correction_by_one_person_is_a_setting";
const register=JSON.parse(read("registers/facility-settings.d/care-second-person.json")),page=read("apps/web/lib/facility-configuration/facility-settings.json");
const CLINICAL=["registration.unmerge_second_person","registration.codes_second_person","imaging.archive_second_person","observation.held_second_person","practitioner.credential_second_person","incident.close_second_person","settings.switch_off_second_person"];
const OPS=[["M15","blood_release_needs_second_person"],["M15","blood_bedside_needs_second_person"],["M15","blood_review_needs_second_person"],["M14","recovery_handover_needs_second_person"]];

test("each check is on the control panel, two people by default, with its risk explained in both languages",()=>{
 assert.deepEqual(register.map(s=>s.key),[...CLINICAL.map(k=>"workflowRules."+k),...OPS.map(o=>o[1]),"m18.resultsSecondPerson"]);
 for(const s of register){
  assert.ok(s.default===true||s.default===1,s.key);
  assert.match(s.helpEn,/On \(default\)/,s.key);assert.match(s.helpEn,/Off:/,s.key);assert.match(s.helpFr,/Activé \(défaut\)/,s.key);assert.match(s.helpFr,/Désactivé :/,s.key);
  assert.ok(page.includes('"'+s.key+'"'),s.key+": run tools/build_facility_settings.py");
 }
 const wf=JSON.stringify(JSON.parse(read("apps/web/lib/facility-configuration/workflows.json"))),drawing=read("docs/drawings/23-control-panel.html");
 for(const s of register){assert.ok(wf.includes('"'+s.key+'"'),s.key);assert.ok(drawing.split('"'+s.key+'"').length>2,s.key+" in the list and in a workflow of the drawing");}
});
test("the service and the database hold the same clinical rules, and the undo is there",()=>{
 const rules=read(CJ+"workflowrules/WorkflowRule.java"),sql=read("services/clinical-core/db/migration/"+V1590+".sql"),undo=read("services/clinical-core/db/undo/"+V1590.replace("V","U")+".sql");
 for(const k of CLINICAL){assert.ok(rules.includes('("'+k+'",true)'),k);assert.ok(sql.includes("('"+k+"', true"),k);assert.ok(undo.includes("'"+k+"'"),k);}
 assert.match(sql,/SET LOCAL lock_timeout/);
 const lock=JSON.stringify(JSON.parse(read("registers/migration-sha256-lock.json")));
 assert.ok(lock.includes('"'+V1590+'.sql":"'+createHash("sha256").update(sql).digest("hex")+'"'),"checksum line");
});
test("a rule that asks for a second person is switched off by two people, and the page says the wish was sent",()=>{
 const sql=read("services/clinical-core/db/migration/"+V1590+".sql"),route=read("apps/web/app/api/hospital-settings/proxy/workflow-rules/route.ts");
 assert.match(sql,/clinical_workflow_rule_off_requests/);assert.match(route,/\[200,201,202,/);
 const contract=JSON.parse(read("contracts/openapi/medicuria-clinical-workflow-rules-v1.json"));
 assert.ok(contract.paths["/api/v1/clinical/workflow-rules/{ruleKey}"].post.responses["202"]);
 const receipt=contract.components.schemas.WorkflowRuleReceipt;assert.ok(receipt.required.includes("waiting"));
 for(const k of CLINICAL)assert.equal(register.find(s=>s.key==="workflowRules."+k).web.write.secondPersonFrom,k.replaceAll(".","_")+"_waits");
});
test("operations: the service, the database and the undo know the four settings, and one person alone leaves a line of its own",()=>{
 const java=read(OJ+"FacilitySettings.java"),sql=read("services/operations-core/db/migration/"+V1780+".sql"),undo=read("services/operations-core/db/undo/"+V1780.replace("V","U")+".sql");
 for(const [m,k] of OPS){assert.match(java,new RegExp('"'+k+'"[^;]{0,500}?,1,0,1\\)'),k);assert.ok(sql.includes("'"+m+"','"+k+"',1)")||sql.includes("'"+k+"'"),k);}
 assert.match(undo,/one person did both steps: keep V1780/);for(const f of ["blood_unit_guard","blood_emergency_releases","m14_handover_requests"])assert.ok(undo.includes(f),f);
 const blood=read(OJ+"blood/BloodStore.java");for(const a of ["SCREEN_REVIEW_ONE_PERSON","RETURN_REVIEW_ONE_PERSON","BEDSIDE_CHECK_ONE_PERSON","REVIEW_REACTION_ONE_PERSON"])assert.ok(blood.includes('"'+a+'"'),a);
 assert.match(read(OJ+"M14Service.java"),/HANDOVER_ONE_PERSON/);
});
test("portal: one person decides a result or a correction only when the hospital said so, and that choice always takes two people",()=>{
 const sql=read("services/portal-core/db/migration/"+V1574+".sql"),store=read("services/portal-core/src/main/java/org/medicuria/portal/PortalStore.java"),admin=read("services/portal-core/src/main/java/org/medicuria/portal/PortalAdminStore.java");
 assert.match(sql,/NEW\.setting_key IN\('m18\.settingsSecondPerson','m18\.resultsSecondPerson'\) THEN NEW\.single_person_allowed:=false/);
 for(const c of ["released_by<>requested_by","resolved_by<>opened_by"])assert.ok(sql.includes(c+" OR single_person_allowed"),c);
 assert.equal(store.split("alone&&!oneAnswers(actor)").length-1,2);assert.match(admin,/TWO_PEOPLE=Set\.of\([^)]*RESULTS_SECOND_PERSON/);
});
test("recovery: with the setting off, the person who hands over receives with that right alone, in the service, the database and the list",()=>{
 const n="1790__m14_one_person_receives_from_recovery_with_the_right_to_hand_over.sql",sql=read("services/operations-core/db/migration/V"+n),undo=read("services/operations-core/db/undo/U"+n),java=read(OJ+"M14Service.java");
 assert.match(sql,/SET LOCAL lock_timeout/);assert.match(sql,/'m14:handover'=ANY\(g\.permissions\)/);
 assert.match(sql,/NEW\.single_person_allowed AND NEW\.receiver_id=NEW\.submitted_by AND medicuria_operations\.m14_sender_on_shift/);assert.match(sql,/r\.single_person_allowed AND r\.receiver_id=r\.submitted_by AND/);
 assert.match(undo,/DROP FUNCTION medicuria_operations\.m14_sender_on_shift/);
 assert.equal(java.split("m14_sender_on_shift").length-1,2);assert.match(java,/if\(!receives&&!\(/);
 assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/mayRead\("theatreIncoming"\)\|\|mayRead\("theatreReceivers"\)\?optional\("handovers\/incoming"\)/);
});
test("the pages say who does the second step as the setting says, and both cases while it is not read",()=>{
 const nurse=read("apps/web/components/nursing/NurseTransfusion.tsx"),bench=read("apps/web/components/blood-bank/BloodBankWorkbench.tsx"),cssd=read("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 assert.match(nurse,/byRule\(twoCheck,t\.secondNote,t\.secondNoteOne,t\.secondNoteAny\)/);assert.match(nurse,/byRule\(twoReview,t\.reactionOpen,/);assert.match(nurse,/byRule\(twoReview,t\.reactionOpenOver,/);
 assert.match(bench,/byRule\(bloodOptions\.reviewNeedsSecondPerson,/);assert.match(cssd,/sub=\{cyclesSub\}/);
 for(const f of [nurse,bench,cssd]){assert.match(f,/unless your hospital lets one person do both/);assert.match(f,/sauf si votre hôpital laisse une seule personne faire les deux/);}
 const store=read(OJ+"blood/BloodRequestStore.java"),contract=read("contracts/openapi/medicuria-operations-m15-blood-requests-v1.yaml");
 for(const k of ["screeningTests","bedsideNeedsSecondPerson","reviewNeedsSecondPerson"]){assert.ok(store.includes(k),k);assert.ok(contract.includes("        "+k+":"),k);}
});
test("what never becomes a setting is still refused",()=>{
 const sql=read("services/clinical-core/db/migration/"+V1590+".sql"),guard=sql.slice(sql.indexOf("FUNCTION practitioner_credentials_guard()"));
 assert.match(guard,/practitioner|actor/);assert.ok(!/DISABLE ROW|NO FORCE|DISABLE TRIGGER/.test(sql));
 for(const k of ["controlled_witness_needs","own_access_needs","own_leave_needs","emergency_access_review_needed"])assert.ok(!page.includes(k),k);
});
