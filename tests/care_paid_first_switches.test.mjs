/** Clinic sessions, antenatal visits and planned births may wait for the payment (owner, 23 December 2026: "Make them configurable"). Three switches, all off as
 *  shipped. What the web allows and says, and source checks that the charge is made once and that the database repeats the rule. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as maternity from "../apps/web/lib/maternity/proxy-policy.ts";
import * as specialty from "../apps/web/lib/specialty/proxy-policy.ts";
import {refusalText} from "../apps/web/lib/specialty/labels.ts";
import {PAYMENT_REFUSALS} from "../apps/web/lib/payment-state.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const clinical="services/clinical-core/",ops="services/operations-core/",clinic="services/specialty-core/",id="17000000-0000-4000-8000-000000000001";
const V1396=read(clinical+"db/migration/V1396__m10_maternity_paid_first.sql"),V111=read(clinic+"db/migration/V111__m17_planned_sessions.sql");

test("the three switches are off as shipped and an administrator finds each of them",()=>{
 const entries=["maternity-payment-first","m19-service-charges"].flatMap(f=>JSON.parse(read("registers/facility-settings.d/"+f+".json")));
 for(const [key,off] of [["workflowRules.maternity.payment_before_visit",false],["workflowRules.maternity.payment_before_planned_birth",false],["specialty_sessions_wait_for_payment",0]]){
  const e=entries.find(x=>x.key===key);assert.ok(e,key);assert.equal(e.default,off,key);assert.ok(e.labelEn&&e.labelFr&&e.labelEn!==e.labelFr);}
 const rules=read(clinical+"src/main/java/org/medicuria/workflowrules/WorkflowRule.java");
 for(const key of ["maternity.payment_before_visit","maternity.payment_before_planned_birth"]){
  assert.ok(rules.includes('("'+key+'",false)'),key);assert.match(V1396,new RegExp("'"+key.replace(".","\\.")+"'\\s*,\\s*false"));}
 assert.match(read(ops+"src/main/java/org/medicuria/operations/FacilitySettings.java"),/"specialty_sessions_wait_for_payment"[\s\S]{0,400}?,0,0,1\)/);
});
test("the charge is made once: the recorded care takes the id that was charged at the arrival",()=>{
 const m=read(clinical+"src/main/java/org/medicuria/nursing/MaternityJdbc.java");
 assert.match(m,/UUID id=MaternityPlannedCare\.take\(c,a,pregnancy,MaternityPlannedCare\.ANTENATAL/);
 assert.match(m,/number==1\?MaternityPlannedCare\.take\(/);
 assert.match(read(clinic+"src/main/java/org/medicuria/specialty/SpecialtyStore.java"),/r\.supersedesId\(\)==null\?sessionId\(a,key,id\):UUID\.randomUUID\(\)/);
 const w=read(ops+"src/main/java/org/medicuria/operations/billing/ChargeCaptureWorker.java");
 for(const [kind,planned,ended] of [["ANTENATAL","ANTENATAL_PLANNED","ANTENATAL_CANCELLED"],["BIRTH","BIRTH_PLANNED","BIRTH_CANCELLED"]]){
  assert.ok(w.includes(`new Source("${kind}","${planned}",false,`));assert.ok(w.includes(`new Source("${kind}","${ended}",false,`),"a planned one that does not take place leaves the bill");}
 for(const sql of [V1396,V111])assert.match(sql,/CREATE UNIQUE INDEX \w+one_open/);
});
test("the billing reader may read exactly the columns that are charged",()=>{
 const columns=/GRANT SELECT \(tenant_id,facility_id,plan_id,kind,patient_id,birth_mode,planned_at,state,ended_at\) ON maternity_planned_care TO medicuria_m19_capture_reader;/;
 assert.match(read(ops+"db/source-authority/clinical__m19_capture.sql"),columns);
 assert.match(read(clinical+"db/runtime-authority/R1396__m10_maternity_paid_first_runtime_scope.sql"),columns);
});
test("the database keeps the ground of a start, and labour, a bed and an emergency never wait",()=>{
 for(const sql of [V1396,V111]){assert.match(sql,/FORCE ROW LEVEL SECURITY/);for(const g of ["SETTLED","PAYS_LATER","BILLING_SILENT","OVERRIDE"])assert.ok(sql.includes("'"+g+"'"),g);}
 const p=read(clinical+"src/main/java/org/medicuria/nursing/MaternityPlannedCare.java");
 assert.match(p,/patient_pays_later\(tenant_id,facility_id,patient_id,planned_at\) OR EXISTS\(SELECT 1 FROM maternity_labours l WHERE [^"]*l\.state='ACTIVE'\)/);
 for(const root of ["production/ProductionCompositionRoot","testdeployment/SyntheticTestCompositionRoot"])
  assert.match(read(clinical+"src/main/java/org/medicuria/"+root+".java"),/new org\.medicuria\.nursing\.MaternityHttpHandler\([^\n]*\.withServicePayment\(servicePayment\)/,root);
 assert.doesNotMatch(V1396,/FUNCTION patient_in_emergency/,"the emergency rule is asked, not replaced");
});
test("the browser reaches these routes and no other",()=>{
 assert.ok(maternity.policy("GET",["planned-care"]));assert.ok(!maternity.policy("POST",["planned-care"]));
 for(const s of [["pregnancies",id,"planned-care"],["planned-care",id,"start"],["planned-care",id,"cancellation"]]){assert.ok(maternity.policy("POST",s),s.join("/"));assert.ok(!maternity.policy("GET",s));}
 assert.ok(specialty.policy("GET","session/"+id));assert.ok(!specialty.policy("GET","session-start/"+id));
 for(const [route,to] of [["session","planned-session"],["session-start","planned-session/start"],["session-cancel","planned-session/cancel"]]){
  assert.ok(specialty.policy("POST",route+"/"+id));assert.equal(specialty.upstreamRoute(route+"/"+id),"/api/v1/specialty/episodes/"+id+"/"+to);}
 assert.equal(specialty.upstreamRoute("session/"+id),"/api/v1/specialty/episodes/"+id+"/planned-session");
 const paths=JSON.parse(read("contracts/openapi/medicuria-maternity-v1.json")).paths,sessions=JSON.parse(read("contracts/openapi/medicuria-specialty-planned-sessions-v1.json")).paths,billing=JSON.parse(read("contracts/openapi/medicuria-operations-m19-billing-v1.json")).paths;
 for(const p of ["/planned-care","/pregnancies/{pregnancyId}/planned-care","/planned-care/{planId}/start","/planned-care/{planId}/cancellation"])assert.ok(paths[p],p);
 for(const p of ["","/start","/cancel"])assert.ok(sessions["/api/v1/specialty/episodes/{id}/planned-session"+p],p);
 assert.ok(billing["/api/v1/operations/M19/billing/specialty-sessions/cancellations"].post);
});
test("the installation connects the clinics to billing, so the switch for clinic sessions really holds",()=>{
 const compose=read("deploy/synthetic/compose.e2e.yaml"),links=read("deploy/synthetic/init/round3-links.sh"),config=read(clinic+"src/main/java/org/medicuria/specialty/SpecialtySessionRelayConfig.java");
 for(const n of ["BASE_URL","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","AUDIENCE"])assert.ok(compose.includes("MEDICURIA_SPECIALTY_BILLING_"+n+": "),n);
 assert.match(links,/medicuria-synthetic-m17-sessions\|%s\|[^\n]*\|m19:session_capture\|/);assert.match(links,/'%s\|m19:session_capture\\n' "\$A" >> "\$OUT\/seed\/ops_grants\.txt"/);
 assert.match(config,/SpecialtyPlannedSessions\.Payment specialtySessionPayment\(/,"the payment question uses the same connection");
});
test("the general clinic page shows the same line as the page of one clinic",()=>{
 for(const f of ["SpecialtyWorkbench","SpecialtyPackageScreen"])assert.match(read("apps/web/components/specialty/"+f+".tsx"),/!\["CLOSED","CANCELLED"\]\.includes\(detail\.status\)[^\n]*<SessionPaidFirst key=\{detail\.id\} episode=\{detail\.id\}/,f);
});
test("a wait for the cashier has the words of the laboratory and the pharmacy, in both languages",()=>{
 for(const code of Object.keys(PAYMENT_REFUSALS)){assert.equal(refusalText(code,"en"),PAYMENT_REFUSALS[code][0]);assert.equal(refusalText(code,"fr"),PAYMENT_REFUSALS[code][1]);}
 assert.ok(read("apps/web/lib/maternity/client.ts").includes("...PAYMENT_REFUSALS"));
 const line=read("apps/web/components/ui/PaidFirst.tsx");
 assert.ok(line.includes("paymentWords(")&&line.includes("UNPAID_WHY"));
 assert.match(line,/if\(!on&&!row\?\.state\)return null;/,"off shows nothing");
});
