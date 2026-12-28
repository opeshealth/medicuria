// A screen does not ask for what its viewer may not read, and a refused list is never counted as one that did not answer.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";
import {mayRead,setViewerAccess} from "../apps/web/lib/app-shell/viewer-access.ts";
import {readNamesTogether} from "../apps/web/lib/registry/names-together.ts";

const web=f=>fs.readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8");
const answer=permissions=>({ok:true,permissions});
/** The shell sets the rights in the browser only. */
const as=(statuses,run)=>{globalThis.window??={};setViewerAccess(statuses);try{return run();}finally{setViewerAccess(null);}};

test("a read is refused ahead only when the service said the right is missing",()=>{
 const ward=featureStatuses({clinical:answer(["patient:read","bed:read"]),operations:answer(["m14:receive","m37:inbox"])});
 assert.equal(ward["read.staffNames"],"role");
 assert.equal(ward["read.patients"],"available");
 assert.equal(ward["read.theatre"],"role");
 assert.equal(ward["read.theatreIncoming"],"available");
 // Not known (no answer, no permission list, service away): the screen asks and the service decides.
 for(const x of [{},{clinical:answer(null)},{clinical:{ok:false,status:503}}])assert.equal(featureStatuses(x)["read.staffNames"],"check");
 assert.equal(featureStatuses({clinical:{ok:false,status:403}})["read.staffNames"],"role");
 // The older parts keep their rule: unknown is not offered.
 assert.equal(featureStatuses({})["M21.approve"],"role");
});

test("a loader asks unless the right is known to be missing",()=>{
 assert.equal(mayRead("inbox"),true);
 as({"read.inbox":"role"},()=>assert.equal(mayRead("inbox"),false));
 as({"read.inbox":"check"},()=>assert.equal(mayRead("inbox"),true));
});

test("patient names are not asked of the registry without the right",async()=>{
 const id="11111111-1111-4111-8111-111111111111";let asked=0;const got={};
 const get=async()=>{asked++;return {status:200,body:{items:[{patientId:id,legalName:"A"}]}};};
 globalThis.window??={};setViewerAccess({"read.patientNames":"role"});
 await readNamesTogether([id],a=>Object.assign(got,a),{get});
 assert.equal(asked,0);assert.equal(got[id],null);
 setViewerAccess(null);
 await readNamesTogether([id],a=>Object.assign(got,a),{get});
 assert.equal(asked,1);assert.equal(got[id].legalName,"A");
});

test("every name a screen asks for is one the server works out",()=>{
 const known=new Set(Object.keys(featureStatuses({})).filter(k=>k.startsWith("read.")).map(k=>k.slice(5)));
 const type=web("lib/app-shell/viewer-access.ts").match(/export type ReadName=([^;]+);/)[1];
 assert.deepEqual([...type.matchAll(/"(\w+)"/g)].map(m=>m[1]).sort(),[...known].sort());
});

test("no dialog button stands inside a paragraph on the ward pages",()=>{
 for(const f of ["WardScreens","InpatientRecord"])
  assert.doesNotMatch(web("components/wards-maternity/"+f+".tsx"),/<p\b(?:(?!<\/p>)[\s\S])*?<(?:WardFormButton|PrintListButton|RetireRuleButton|FormDialog|DrawnDialog)\b/,f);
});
test("a right for one side task does not open another job's My work",()=>{
 const desk=featureStatuses({clinical:answer(["patient:read","nursing_task:desk_perform","nursing_handover_note:write"]),privacy:answer(["m32:directive_create","m32:read"]),reliability:answer(["m40:support_request"])});
 assert.deepEqual([desk["home.M10"],desk["home.M32"],desk["home.M40"]],["role","role","role"]);
 // The jobs of those areas, the reader of the privacy register, and an unknown answer keep their page.
 const own=featureStatuses({clinical:answer(["nursing_task:desk_perform","nursing_task:perform"]),privacy:answer(["m32:read"]),reliability:answer(["m40:support_request","m40:health_read"])});
 assert.deepEqual([own["home.M10"],own["home.M32"],own["home.M40"]],["check","check","check"]);
 assert.equal(featureStatuses({})["home.M10"],"check");
 // PERM-02, 22 December 2026: asking the stores for something is not the storekeeper's work; the storekeeper, the pharmacist and an unknown answer keep theirs.
 assert.equal(featureStatuses({operations:answer(["m22:request","m37:inbox"])})["home.M22"],"role");
 assert.equal(featureStatuses({operations:answer(["m22:request","m22:read"])})["home.M22"],"check");assert.equal(featureStatuses({})["home.M22"],"check");
 assert.match(web("app/workforce/page.tsx"),/state\.statuses\["home\."\+workArea\]==="role"/);
});
test("the pages of 23 December do not send reads their viewer may not make",()=>{
 const lab=featureStatuses({clinical:answer(["lab:read"]),operations:answer(["m22:request"]),hr:answer(["m24:self"]),referrals:{ok:false,status:403}});
 for(const read of ["billing","hrStaff","referrals","transport"])assert.equal(lab["read."+read],"role",read);
 assert.match(web("components/lab/drawn/LabTeamSettings.tsx"),/mayRead\("hrStaff"\)\?await hrCall<[^>]+>\("GET","organisation"\)/);
 assert.match(web("components/lab/LabDrawnPages.tsx"),/if\(!mayRead\("billing"\)\)\{setV\("refused"\);return;\}/);
 const settings=web("components/drawn-support/register/settings-17.ts");
 assert.match(settings,/if\(!mayRead\("referrals"\)\)return null/);assert.match(settings,/module==="M25"&&!mayRead\("transport"\)/);
});
test("the payroll approvals page reads advances, allowances and overtime",()=>{
 const page=web("components/hr/pay/PayApprovals.tsx");
 assert.match(page,/useApi<Page<Advance>>\("advances",\{status:"REQUESTED"/);assert.match(page,/useApi<Page<Overtime>>\("overtime",\{status:"REQUESTED"/);
 assert.match(page,/advances\/\$\{id\}\/decision/);assert.doesNotMatch(page,/NotConnected/);
});

test("the laboratory timetable is read in full only by whoever may read every timetable",()=>{
 const without=featureStatuses({hr:answer(["m24:self"])}),withRight=featureStatuses({hr:answer(["m24:roster_read"])});
 assert.equal(without["read.hrRosters"],"role");assert.notEqual(withRight["read.hrRosters"],"role");
 const source=web("components/lab/drawn/LabTeamSettings.tsx");
 assert.match(source,/!named&&readsAll/);assert.match(source,/teamAskDept/);
});
test("counts and adjustments are never named by a piece of an internal number",()=>{
 for(const f of ["stock-office/StockLivePages.tsx","stock-office/StockDetailPages.tsx","stock-office/StockDrawnPages.tsx","stores/StockApprovalQueue.tsx"])
  assert.doesNotMatch(web("components/"+f),/(?:countId\)?|adjustmentId\)|selId\(sel\)|\|\|id)\.slice\(0, ?8\)/,f);
});
test("nobody approves their own overtime, allowance or advance on the server",()=>{
 const body=(file,start)=>{const t=fs.readFileSync(new URL("../services/hr-payroll-core/src/main/java/org/medicuria/hr/"+file,import.meta.url),"utf8"),i=t.indexOf(start);assert.ok(i>0,start);return t.slice(i,t.indexOf("\n public ",i+10));};
 for(const [file,start] of [["TimeService.java","public Reply authorizeOvertime("],["PayrollService.java","public Reply decideAdjustment("]])assert.match(body(file,start),/decider_is_subject/,start);
 assert.match(body("PayRegisterService.java","public Reply decideAdvance("),/notSubject\(x\)/);
});

test("the emergency page offers arrivals and triage only to the jobs that may record them",()=>{
 const of=permissions=>featureStatuses({clinical:{ok:true,permissions}});
 const manager=of(["triage:read","bed:assign"]),nurse=of(["triage:read","triage:intake","triage:emergency-intake","triage:assess"]);
 for(const r of ["arrivals","emergencyIntake","triageEntry"]){assert.equal(manager["read."+r],"role",r);assert.equal(nurse["read."+r],"available",r);}
 assert.equal(of(["consultation:arrival"])["read.arrivals"],"available","reception reads the arrivals");
 const at=f=>web("components/dashboards/triage/emergency/"+f);
 assert.match(at("EmergencyWorkspace.tsx"),/useMayRead\("arrivals"\)&&/);assert.match(at("EdScreens.tsx"),/useMayRead\("emergencyIntake"\)&&MENUS/);assert.match(at("ed-context.tsx"),/at&&mayTriage&&/);
});

test("the triage nurse is offered no link that only leads to a refusal, and a failed reading is said as one",()=>{
 // Chart (M05) and bed board (M04) stand behind IfOpen on every triage page: a job without a right there does not see them.
 for(const file of ["app/workforce/clinical/TriageQueueWorkspace.tsx","app/workforce/clinical/TriageReassessmentReview.tsx",...["ConsultationAssignStep","EmergencyIntakeWorkbench","TriageAssessmentWorkspace","TriageCommandPanel"].map(f=>`components/triage/${f}.tsx`)]){
  const s=web(file);
  for(const [screen,word] of [["M05-S01","toChart"],["M04-S04","toBeds"]])assert.match(s,new RegExp(`<IfOpen screen="${screen}"><Link [^\\n]*${word}\\}</Link></IfOpen>`),file+" "+screen);
 }
 assert.match(web("lib/app-shell/viewer-access.ts"),/useModuleOpen[^\n]*!=="role"/);
 // Only a refusal hides the assessment buttons; a slow or failed answer is asked again.
 const queue=web("app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.match(queue,/if\(r\.status===200\)setCanAssess\(true\);else if\(r\.status===403\|\|r\.status===404\)setCanAssess\(false\);else probed\.current=false;/);
 assert.match(queue,/stationsState==="error"\?t\.stationsUnread:t\.noStations/);
 // "Not published" is never said for priority levels that could not be read.
 const steps=web("components/triage/TriageCommandPanel.tsx");
 assert.match(steps,/catch\{setLabelsGap\("failed"\);\}/);assert.doesNotMatch(steps,/setLabels\(null\)/);
 assert.match(web("components/triage/TriagePriorityPanel.tsx"),/may&&labelsFailed\?/);
});
