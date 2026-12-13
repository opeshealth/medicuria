// Owner, 13 December 2026: "Now do a total swap. A total replacement. Delete all the old UI and dashboards totally and replace with the new one."
// The doctor's menu pages (2-doctor.html) are the drawn pages in components/dashboards/doctor/drawn, styled only by the drawing's own CSS
// (drawn.module.css); a doctor gets no second tab and no old screen on those addresses.
// Static checks: routing, English and French words, flat styling (no inline styles), no invented figures, only existing reads and commands.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync,existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=rel=>readFileSync(path.join(root,rel),"utf8").replace(/\r\n/g,"\n");
const DIR="apps/web/components/dashboards/doctor/drawn";
const pages=readdirSync(path.join(root,DIR)).filter(f=>/^Doctor.*\.tsx$/.test(f));
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");

const ROUTES={"M03-S01":"DoctorPatientQueue","M03-S05":"DoctorPatientQueue","M04-S01":"DoctorPatientQueue","M02-S01":"DoctorAppointments","M02-S03":"DoctorAppointments",
 "M02-S04":"DoctorFollowUps","M04-S06":"DoctorFollowUps","M04-S07":"DoctorFollowUps","M04-S02":"DoctorInpatients","M04-S04":"DoctorInpatients","M04-S03":"DoctorInpatients",
 "M04-S05":"DoctorInpatients","M01-S01":"DoctorPatients","G-S04":"DoctorWorkday","M37-S01":"DoctorNotifications","M10-S03":"DoctorTasks","M24-S03":"DoctorTeam",
 "M28-S04":"DoctorReports","M10-S04":"DoctorHandover","M40-S02":"DoctorIncidents","G-S11":"DoctorHelp","M22-S03":"DoctorStockRequests"};

test("each doctor address opens only its drawn page: no second tab, no old screen",()=>{
 for(const [id,name] of Object.entries(ROUTES)){
  assert.match(page,new RegExp('"'+id+'":<'+name+'[ />]'),id+" opens the drawn "+name);
  assert.match(page,new RegExp('const '+name+'=nextDynamic\\(\\(\\)=>import\\("../../../../components/dashboards/doctor/drawn/'+name+'"\\)'));
 }
 assert.match(page,/const doctorScreen=physician\?doctorDrawn\[screenId\]:undefined;\n if\(doctorScreen\)return doctorScreen;/,"only a doctor's menu (R01, R03, R04) gets the drawn pages, alone");
 assert.doesNotMatch(page,/doctorPages|existing:<|components\/dashboards\/doctor\/pages\/(?!PatientsPage|ReferralsPage)/,"no old doctor page and no second tab");
 assert.doesNotMatch(page,/physician\?<TabbedScreenStack/,"the doctor's encounter worklist is the drawn one");
 for(const old of ["PatientQueuePage","AppointmentsPage","FollowUpsPage","InpatientsPage","WorkdayPage","TasksPage","TeamPage","ReportsPage","HandoverPage","IncidentsPage","HelpPage","NotificationsPage"])
  assert.ok(!existsSync(path.join(root,"apps/web/components/dashboards/doctor/pages",old+".tsx")),old+" is deleted (owner order)");
 // The block sits after the access check and before the first module branch, so a refused role never sees it.
 const access=page.indexOf('if(access==="role"||access==="off")redirect("/workforce?refused=1");'),block=page.indexOf("const doctorDrawn"),m02=page.indexOf('if(screen.module==="M02")');
 assert.ok(access>0&&access<block&&block<m02,"after the access check, before the module branches");
});

// Owner order 13 December 2026 (total replacement): the doctor's clinical workflow routes render the drawn screen alone, no DrawnFirst tab.
test("the doctor's clinical routes show the drawn screen only, on every screen id the drawn menu item lights",()=>{
 const map=page.slice(page.indexOf("const DOCTOR_DRAWN"),page.indexOf("};",page.indexOf("const DOCTOR_DRAWN")));
 for(const [id,kind] of [["M05-S01","consultation"],["M05-S04","consultation"],["M11-S08","results"],["M11-S09","results"],["M12-S07","results"],
  ["M08-S01","orders"],["M11-S02","orders"],["M16-S01","referrals"],["M31-S04","documents"],["M31-S05","documents"]])
  assert.match(map,new RegExp('\\[[^\\]]*"'+id+'"[^\\]]*\\]\\.map\\(id=>\\[id,"'+kind+'" as const\\]\\)'),id+" opens the drawn "+kind);
 assert.match(page,/const clinicalDrawn=physician\?DOCTOR_DRAWN\[screenId\]:undefined;/);
 for(const [k,c] of [["consultation","DrawnConsultationScreen"],["results","DrawnResultsInbox"],["orders","DrawnOrders"],["referrals","DrawnReferrals"],["documents","DrawnClinicalDocuments"]])
  assert.match(page,new RegExp('if\\(clinicalDrawn==="'+k+'"\\)return <'+c+'[ />]'));
 assert.doesNotMatch(page,/DrawnFirst|<ResultsInbox\/>|OrdersPage|DoctorWorklists|pages\/ReferralsPage/,"no old doctor page, wrapper or second tab");
 const access=page.indexOf('if(access==="role"||access==="off")redirect("/workforce?refused=1");');
 assert.ok(access>0&&access<page.indexOf("const clinicalDrawn=physician"),"after the access check");
});

test("the doctor's drawn menu is the whole UI: no All work areas",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 assert.equal(nav.drawn.R01.total,true);
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/const canListAreas=!drawn\?\.total&&\(/);
 const items=JSON.stringify(nav.drawn.R01);
 assert.match(items,/"en":"My workday","fr":"Ma journée","icon":"Calendar","ids":\["G-S04","M37-S01","M37-S02"\]/);
});

test("every drawn page carries its words in English and French, with the same keys",()=>{
 for(const f of pages){
  const src=read(DIR+"/"+f),en=src.match(/\n en:\{([\s\S]*?)\},\n fr:\{/)?.[1],fr=src.match(/\n fr:\{([\s\S]*?)\},?\n\} as const/)?.[1];
  assert.ok(en&&fr,f+" has an en and a fr block");
  const keys=s=>[...s.matchAll(/(?:^|[,{]|\n)\s*([A-Za-z_][A-Za-z0-9_]*):(?=["{`])/g)].map(m=>m[1]).sort().join(",");
  assert.equal(keys(fr),keys(en),f+": the French words cover the same keys");
 }
});

test("the drawn pages are flat and styled only by the drawing's CSS: no inline style, no shadow, no hardcoded colour",()=>{
 for(const f of readdirSync(path.join(root,DIR)).filter(f=>f.endsWith(".tsx"))){
  const src=read(DIR+"/"+f);
  assert.doesNotMatch(src,/style=\{\{/,f+" has no inline style");
  assert.doesNotMatch(src,/#[0-9a-f]{3,6}\b|rgb\(/i,f+" takes no colour of its own");
  assert.doesNotMatch(src,/page-kit\.module\.css|DrawnPage|PageKit/,f+" does not mix the old page styling");
 }
 const css=read(DIR+"/drawn.module.css");
 assert.doesNotMatch(css,/box-shadow:(?!\s*none)|gradient\(/,"flat: no shadow, no gradient");
});

test("a figure is read or says it is not connected; a missing backend is drawn, disabled, with the reason",()=>{
 for(const f of pages){
  const src=read(DIR+"/"+f);
  assert.doesNotMatch(src,/Math\.random|faker|MC-00\d{3}/,f+" invents no data");
 }
 const kit=read(DIR+"/Kit.tsx");
 assert.match(kit,/if\(why\)return <button type="button" className=\{cls\} disabled aria-describedby=\{id\+"-why"\}>/,"a button with a reason is disabled, and its reason is read by screen readers");
 for(const f of ["DoctorIncidents.tsx","DoctorHelp.tsx","DoctorFollowUps.tsx","DoctorStockRequests.tsx"])assert.match(read(DIR+"/"+f),/why=\{t\.no[A-Za-z]+\}/,f);
});

test("commands reuse the existing services with one command id per action",()=>{
 const tasks=read(DIR+"/DoctorTasks.tsx");
 assert.match(tasks,/nursingCall\("POST","tasks\/"\+id\+"\/"\+kind,\{commandId:cmds\.id\(kind,inputs\),expectedVersion:Number\(detail\.version\),\.\.\.body\}\)/,"Mark done, Reassign and Cancel are the task's own perform, assign and cancel");
 assert.match(tasks,/cmds\.done\(kind,inputs\)/,"the command id is dropped only once the answer is known");
 const ho=read(DIR+"/DoctorHandover.tsx");
 assert.match(ho,/nursingCall\("POST","handovers\/"\+h\.id\+"\/acknowledge",\{commandId:cmds\.get\(key\)\}\)/,"Accept handover acknowledges each patient's handover");
 assert.match(ho,/nursingCall\("POST","encounters\/"\+v\.encounterId\+"\/handovers",\{commandId:cmds\.get\(key\),\.\.\.body\}\)/,"Send handover submits one per patient");
 const notes=read(DIR+"/DoctorNotifications.tsx");
 assert.match(notes,/"\/api\/operations\/proxy\/connectors\/M37\/"\+encodeURIComponent\(id\)\+"\/acknowledge"/);
 assert.match(notes,/"Idempotency-Key":key/,"Mark all read never acknowledges twice");
});

test("patient sex is male or female; an empty sex is 'Not recorded' and never an option",()=>{
 for(const f of pages)assert.doesNotMatch(read(DIR+"/"+f),/"(other|unknown|intersex)"/i,f);
});

test("the Results inbox draws the Blood chip and the department under each result",()=>{
 const inbox=read("apps/web/components/dashboards/doctor/ResultsInbox.tsx");
 assert.match(inbox,/\["all","lab","blood","xray","us","heart"\]/,"All, Laboratory, Blood, X-ray & CT, Ultrasound, Heart");
 assert.match(inbox,/deptLab:"Laboratory",deptImaging:"Radiology",deptHeart:"Cardiology"/);
 assert.match(inbox,/deptLab:"Laboratoire",deptImaging:"Radiologie",deptHeart:"Cardiologie"/);
 assert.match(inbox,/<CountRing label=\{t\.byKind\+" \("\+all\.length\+" "\+t\.toReview\+"\)"\}/,"the drawn ring, '7 to review'");
});

// Review on #650: a task link to the same address (Results inbox "Open" on a critical result) must open the existing screen on the
// hand-over, and one failed laboratory status read must never leave the orders list looking complete.
test("a same-address task link on a drawn page opens the existing screen on its hand-over", () => {
  const more = read("apps/web/components/dashboards/doctor/DrawnMore.tsx");
  assert.match(more, /closest\?\.\("a\[data-patient-task\]"\)/);
  assert.match(more, /if\(path!==window\.location\.pathname\)return;/);
  assert.match(more, /const taken=takeActivePatient\(\);\n  if\(!taken\)return;\n  handOffActivePatient\(/);
  assert.match(more, /setMode\("task"\);/);
  assert.match(more, /content:<div onClick=\{sameAddressTask\}>\{drawn\}<\/div>/);
});
test("a failed, refused or signed-out laboratory status read is reported, never shown as a complete list", () => {
  const orders = read("apps/web/components/dashboards/doctor/OrdersPage.tsx");
  assert.match(orders, /labPhases\.includes\("failed"\)\?"failed":labPhases\.includes\("login"\)\?"login":labPhases\.includes\("denied"\)\?"denied":labPhases\.includes\("reading"\)\?"reading":labPhases\.includes\("ready"\)\?"ready":"off"/);
  assert.doesNotMatch(orders, /labReads\.some\(r=>r\.phase==="ready"\)\?"ready"/);
});

test("total-doctor-pages round 2: My profile, the wired sub-lists and the page buttons",()=>{
 const route=read("apps/web/app/workforce/my-profile/page.tsx");
 assert.match(route,/PHYSICIAN_MENUS\.has\(dashboardProfile\(shellState\.roleProfile\)\?\?""\)\)return <DoctorProfile\/>;/,"doctors open the drawn profile");
 assert.match(route,/return <MyProfile\/>;/,"everyone else keeps My profile");
 const prof=read(DIR+"/DoctorProfile.tsx");
 for(const k of ["overview","card","schedule","leave","contract","pay","licence","privileges","signature","activity","preferences","security"])assert.match(prof,new RegExp('"'+k+'"'),"profile tab "+k);
 assert.match(prof,/call<Mine>\("GET","me\/profile"/,"the profile reads the staff record");
 assert.match(prof,/medicuria:lock-request/);assert.match(prof,/medicuria:sign-out-request/);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/addEventListener\("medicuria:lock-request",lock\)/,"the shell locks on the profile's request");
 assert.match(shell,/signOutRef\.current=signOut;/,"the shell signs out on the profile's request");
 const css=read(DIR+"/profile.module.css");
 assert.doesNotMatch(css,/box-shadow:(?!\s*none)|gradient\(|#[0-9a-f]{3,6}\b/i,"profile: flat, token colours only");
 const q=read(DIR+"/DoctorPatientQueue.tsx");
 assert.match(q,/useJsonRead<QueueTicket\[\]>\(sub===1\?QUEUE_API:null,parseQueue\)/,"Queue and handover lists the queue");
 assert.match(q,/"\/api\/beds\/proxy\/encounter-worklist-mine"/,"Encounter worklist lists the doctor's visits (the home's View all)");
 const f=read(DIR+"/DoctorFollowUps.tsx");
 assert.match(f,/"\/api\/scheduling\/proxy\/waitlist\/page\?limit=100"/,"Follow-ups read the scheduling waitlist");
 const ip=read(DIR+"/DoctorInpatients.tsx");
 assert.match(ip,/href=\{screenPath\("M04-S08"\)\}>\{t\.wardRound\}/,"Ward round opens the drawn ward round");
 assert.match(ip,/"\/api\/nursing\/proxy\/my-tasks\?limit=100"/,"Assignments list the tasks");
 const g=read(DIR+"/GenericDrawn.tsx");
 assert.match(g,/wired\?:Record<number,WiredList>/,"a generic list is wired by its page");
});

test("total-doctor-pages round 3: drawn profile tabs, record tokens and working Patients buttons",()=>{
 const prof=read(DIR+"/DoctorProfile.tsx");
 assert.doesNotMatch(prof,/<(StaffIdCard|MySchedule|MyLeaveRecord|MyPay|Credentials)\b/,"no old profile record component in the drawn profile");
 const tabs=read(DIR+"/ProfileTabs.tsx");
 for(const r of ['"me/workday"','"me/leave"','"me/leave-requests"','"me/credentials"','"me/credentials/"'])assert.ok(tabs.includes(r),"same read or command "+r);
 const css=read(DIR+"/profile.module.css");
 assert.match(css,/var\(--record-rule\)/);assert.doesNotMatch(css,/border-soft/);
 const g=read("apps/web/app/globals.css");
 assert.equal((g.match(/--record-rule:/g)||[]).length,2,"record rule token has a light and a dark value");
 const pa=read(DIR+"/PatientActions.tsx");
 assert.match(pa,/privacyCall<[^>]*>\("POST","directives"/,"Consent uses the consent directive service");
 assert.match(pa,/bff<\{patientId:string\}>\("registry","POST","register"/,"Register uses registration");
 assert.match(pa,/"registry","POST","search"/,"Register runs the duplicate check");
 assert.match(pa,/accessCall\("POST","break-glass"/,"Emergency access uses the audited break-glass request");
 assert.match(pa,/acknowledged:true/);
 assert.match(pa,/handOffActivePatient\(\{patient,target:"care-chart"\}\)/,"Health record hands the patient to the care chart");
 const pts=read(DIR+"/DoctorPatients.tsx");
 assert.doesNotMatch(pts,/notBuilt/,"no Patients button is left as not built");
});
