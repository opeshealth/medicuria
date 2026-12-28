// Launch test, 28 December 2026: when somebody leaves, the hospital sees the work that person still holds. The clinical service counts it (counts
// only, no patient), Human Resources never reads another service's tables, and the closing of the leaving follows the hospital's rule
// leaving_open_work_rule. Source files are read with their line ends made plain: the checks run on Linux.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {leavingRefusal,OPEN_WORK,openWorkRemains,openWorkUrl,parseOpenWork} from "../apps/web/lib/hr/people/leaving.ts";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const hr="services/hr-payroll-core/src/main/java/org/medicuria/hr/",cc="services/clinical-core/src/main/java/org/medicuria/";
const KEYS=["NOTES_TO_SIGN","RESULTS_TO_READ","PATIENTS_OF_VISIT","PATIENTS_ON_WARD","CONSULTATIONS_OPEN","NURSING_TASKS","HANDOVERS_SENT","HANDOVERS_TO_ACCEPT","PRESCRIPTIONS_ACTIVE"];
const BLOCKING=KEYS.slice(0,5);

test("leaver open work: every group has its words in English and French, in the page, the contract and both services",()=>{
 assert.deepEqual(Object.keys(OPEN_WORK),KEYS);
 for(const w of Object.values(OPEN_WORK)){assert.ok(w[0]&&w[1]);assert.ok(w[2]===null||w[2].startsWith("/workforce/"),"plain-word staff address");}
 const java=read(cc+"nursing/StaffOpenWorkJdbc.java"),service=read(hr+"LeavingService.java"),m10=JSON.parse(read("contracts/openapi/medicuria-m10-nursing-v1.json")),m24=read("contracts/openapi/medicuria-m24-leaving-v1.yaml");
 const op=m10.paths["/api/v1/clinical/nursing/staff-open-work"].get;
 assert.deepEqual(op.responses["200"].content["application/json"].schema.properties.groups.items.properties.key.enum,KEYS);
 assert.equal(op["x-permission"],"nursing_task:staff_totals");
 assert.match(m24,new RegExp("enum: \\["+KEYS.join(", ")+"\\]"));
 for(const k of KEYS){
  assert.match(java,new RegExp(`group\\("${k}",${BLOCKING.includes(k)},`),k+": the clinical service marks what blocks care");
  assert.ok(service.includes(`"${k}"`),k);
 }
 const blocks=service.match(/BLOCKS_CARE=Set\.of\(([^)]*)\)/)[1].replaceAll('"',"").split(",");
 assert.deepEqual(blocks,BLOCKING,"Human Resources keeps its own list of what blocks care and does not take it from the browser");
});
test("leaver open work: the clinical service gives counts only, behind its own right, through the queries each module publishes",()=>{
 const java=read(cc+"nursing/StaffOpenWorkJdbc.java");
 assert.match(java,/NursingDb\.need\(a,StaffTaskTotalsJdbc\.READ\)/);
 assert.doesNotMatch(java,/SELECT (?!count\(\*\) FROM)/,"every query is a count: no patient and no title leaves the service");
 for(const [file,name] of [["longitudinal/api/ClinicalNoteWorkReads.java","NOTES_AWAITING_ACTOR"],["laboratory/api/LabOrderReads.java","RESULTS_UNREAD_OF_ORDERER"],["facility/api/VisitDoctorReads.java","OPEN_VISITS_OF_DOCTOR"],
   ["facility/api/VisitDoctorReads.java","OPEN_STAYS_OF_WARD_DOCTOR"],["triage/api/ConsultationWorkReads.java","OPEN_CONSULTATIONS_OF_ACTOR"],["medication/api/MedicationOrderReads.java","ACTIVE_ORDERS_OF_PRESCRIBER"]]){
  assert.match(read(cc+file),new RegExp(`public static final String ${name}="SELECT count\\(\\*\\) FROM [a-z_ ]+WHERE [a-z]*\\.?tenant_id=\\? AND [a-z]*\\.?facility_id=\\?|public static final String ${name}="SELECT count\\(\\*\\) FROM encounter_worklist_index e JOIN LATERAL`),name);
  assert.ok(java.includes("."+name),name+" is used through the api package");
 }
 assert.doesNotMatch(java,/FROM (lab_|medication_|note_|encounter_|consultation_|adt_)/,"no table of another module is named here");
 const handler=read(cc+"nursing/NursingHttpHandler.java");
 assert.match(handler,/r\("GET","\/staff-open-work","totals\.staffOpenWork"\)/);
 assert.match(handler,/case "totals\.staffOpenWork"->send\(x,200,ok\(new StaffOpenWorkJdbc\(conn::open\)\.of\(a,staffQ,accountQ,now\)\),rid\);/);
 const policy=read("apps/web/lib/nursing/proxy-policy.ts");
 assert.match(policy,/"staff-open-work",/);assert.match(policy,/\/\^staff-open-work\$\/i\.test\(route\)/);
});
test("leaver open work: Human Resources reads no clinical table and records what the person closing the case read",()=>{
 const service=read(hr+"LeavingService.java");
 assert.doesNotMatch(service,/nursing_|lab_orders|note_signature|encounter_worklist|medication_orders/);
 assert.match(service,/INSERT INTO medicuria_hr\.leaving_open_work\(id,cell_id,facility_id,case_id,recorded_by,groups,blocking,successor_staff_id,note\)/);
 assert.match(service,/log\(a,cmd,id,"OPEN_WORK",/,"the audit record is written in the same command");
 assert.match(service,/r\.successorStaffId\(\)\.equals\(c\.get\("staffId"\)\)/,"the person who leaves is never their own successor");
 assert.match(read(hr+"LeavingApi.java"),/@PostMapping\("\/leavings\/\{id\}\/open-work"\)/);
 assert.match(read("contracts/openapi/medicuria-m24-leaving-v1.yaml"),/\/leavings\/\{id\}\/open-work:[\s\S]*operationId: recordLeavingOpenWork/);
});
test("leaver open work: the closing follows the hospital's rule, WARN by default, and the audit record carries the list",()=>{
 const service=read(hr+"LeavingService.java"),settings=read(hr+"LeavingSettings.java");
 assert.match(settings,/SettingSpec\.text\("leaving_open_work_rule",[^;]*"WARN",4,5,"\(\?:WARN\|BLOCK\)"\)/);
 assert.match(service,/if\(blocks&&remains\)throw new Violation\("leaving_open_work_remains",work==null\?List\.of\("NOT_READ"\):blockingKeys\(work\)\);/);
 assert.match(service,/log\(a,cmd,id,"COMPLETE","APPROVED","COMPLETED",m\("requiredSteps",required,"openWorkRule",blocks\?"BLOCK":"WARN","openWorkRead",work!=null,"openWorkRemains",remains,\s*"openWork",/);
 assert.match(read(hr+"Platform.java"),/"leaving_open_work_remains"->HttpStatus\.CONFLICT/);
 const reg=JSON.parse(read("registers/facility-settings.d/hr-staff-leaving.json")).find(s=>s.key==="leaving_open_work_rule");
 assert.equal(reg.default,"WARN");assert.deepEqual(reg.options,["WARN","BLOCK"]);assert.ok(reg.labelFr&&reg.helpFr&&reg.basis);
});
test("leaver open work: the database repeats the rule and the list is only added to",()=>{
 const v=read("services/hr-payroll-core/db/migration/V1569__m24_leaving_open_work.sql"),u=read("services/hr-payroll-core/db/undo/U1569__m24_leaving_open_work.sql");
 assert.match(v,/setting_key='leaving_open_work_rule'/);
 assert.match(v,/IF NOT FOUND OR \(last\.blocking>0 AND last\.successor_staff_id IS NULL\) THEN\s+RAISE EXCEPTION 'm24_leaving_open_work/);
 assert.match(v,/IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'm24_immutable_record/);
 assert.match(v,/NEW\.successor_staff_id=c\.staff_id THEN RAISE EXCEPTION 'm24_leaving_successor/);
 assert.match(v,/ALTER TABLE medicuria_hr\.leaving_open_work FORCE ROW LEVEL SECURITY/);
 assert.match(v,/GRANT SELECT,INSERT ON medicuria_hr\.leaving_open_work TO medicuria_hr_runtime/);
 for(const drop of ["DROP TRIGGER IF EXISTS leaving_cases_open_work","DROP TABLE IF EXISTS medicuria_hr.leaving_open_work","DROP COLUMN IF EXISTS open_work_rule"])assert.ok(u.includes(drop),drop);
});
test("leaver open work: the page never shows unknown as none, and names what remains in the refusal",()=>{
 assert.equal(openWorkRemains(null),true);assert.equal(openWorkRemains(undefined),true);
 const rec=(blocking,successorStaffId)=>({groups:[],blocking,successorStaffId,successorName:null,note:null,recordedAt:"2026-12-28T10:00:00Z",recordedByName:null});
 assert.equal(openWorkRemains(rec(2,null)),true);assert.equal(openWorkRemains(rec(2,"s1")),false);assert.equal(openWorkRemains(rec(0,null)),false);
 assert.equal(parseOpenWork({groups:[]}),null);assert.equal(parseOpenWork({readAt:"x",groups:[{key:"NOTES_TO_SIGN",count:"2",blocksCare:true}]}),null,"a figure that is not a number is an unread list");
 const w=parseOpenWork({hasAccount:true,readAt:"2026-12-28T10:00:00Z",blocking:99,groups:[{key:"NOTES_TO_SIGN",count:2,blocksCare:true},{key:"NURSING_TASKS",count:4,blocksCare:false}]});
 assert.equal(w.blocking,2,"the sum is worked out from the groups");
 assert.equal(openWorkUrl("s1",null),"/api/nursing/proxy/staff-open-work?staffId=s1");assert.match(openWorkUrl("s1","u1"),/accountRef=u1$/);
 assert.match(leavingRefusal("leaving_open_work_remains",["NOTES_TO_SIGN"],false),/Notes waiting for their signature/);
 assert.match(leavingRefusal("leaving_open_work_remains",["NOT_READ"],true),/la liste n’a pas été lue/);
 const page=read("apps/web/components/hr/people/Leaving.tsx");
 assert.match(page,/function OpenWorkCard\(/);assert.match(page,/data-open-work-count=\{g\.key\}/);
 assert.match(page,/Not recorded means unknown, not none\./);assert.match(page,/Non enregistré veut dire inconnu, pas aucun\./);
 assert.match(page,/`\$\{base\}\/open-work`,\{groups:w\.groups\.map\(g=>\(\{key:g\.key,count:g\.count\}\)\),successorStaffId:v\.successor\|\|null/);
 assert.doesNotMatch(page,/clinicalWork\.readable/,"the old line that only said \"cannot be read here\" is replaced by the card");
});
