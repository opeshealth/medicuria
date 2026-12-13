// Owner, 13 December 2026: "implement all the dashboards we drew" (2-doctor.html). Every page the doctor's menu opens is the drawn page first,
// with the existing screen kept as the second tab (DrawnFirst), so nothing that exists today disappears.
// Static checks: routing, English and French words, flat styling (no inline styles), no invented figures, only existing reads.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=rel=>readFileSync(path.join(root,rel),"utf8").replace(/\r\n/g,"\n");
const DIR="apps/web/components/dashboards/doctor/pages";
const pages=readdirSync(path.join(root,DIR)).filter(f=>f.endsWith("Page.tsx"));
const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");

const ROUTES={"M03-S01":"PatientQueuePage","M02-S01":"AppointmentsPage","M02-S04":"FollowUpsPage","M04-S02":"InpatientsPage","M04-S04":"InpatientsPage",
 "M01-S01":"PatientsPage","G-S04":"WorkdayPage","M10-S03":"TasksPage","M24-S03":"TeamPage","M28-S04":"ReportsPage",
 "M10-S04":"HandoverPage","M40-S02":"IncidentsPage","G-S11":"HelpPage","M37-S01":"NotificationsPage"};

test("each drawn doctor page is routed for physicians only, drawn first and the existing screen second",()=>{
 for(const [id,name] of Object.entries(ROUTES)){
  assert.match(page,new RegExp('"'+id+'":\\{drawn:<Doctor'+name+'[ />]'),id+" opens the drawn "+name);
  assert.match(page,new RegExp('const Doctor'+name+'=nextDynamic\\(\\(\\)=>import\\("../../../../components/dashboards/doctor/pages/'+name+'"\\)'));
 }
 assert.match(page,/const doctorPage=physician\?doctorPages\[screenId\]:undefined;/,"only a doctor's menu (R01, R03, R04) gets the drawn pages");
 assert.match(page,/if\(doctorPage\)return <DrawnFirst drawn=\{doctorPage\.drawn\} existing=\{doctorPage\.existing\}/);
 // The block sits after the access check and before the first module branch, so a refused role never sees it and M02/M16/M04 do not skip it.
 const access=page.indexOf('\n if(access==="role"||access==="off")redirect("/workforce?refused=1");\n'),block=page.indexOf("const doctorPages"),m02=page.indexOf('if(screen.module==="M02")');
 assert.ok(access>0&&access<block&&block<m02,"after the access check, before the module branches");
});

// Owner order 13 December 2026 (total replacement): the doctor's clinical workflow routes render the drawn screen alone, no DrawnFirst tab.
test("the doctor's clinical routes show the drawn screen only, on every screen id the drawn menu item lights",()=>{
 const map=page.slice(page.indexOf("const DOCTOR_DRAWN"),page.indexOf("};",page.indexOf("const DOCTOR_DRAWN")));
 for(const [id,kind] of [["M05-S01","consultation"],["M05-S04","consultation"],["M11-S08","results"],["M11-S09","results"],["M12-S07","results"],
  ["M08-S01","orders"],["M11-S02","orders"],["M16-S01","referrals"],["M16-S05","referrals"],["M31-S04","documents"],["M31-S05","documents"]])
  assert.match(map,new RegExp('\\[[^\\]]*"'+id+'"[^\\]]*\\]\\.map\\(id=>\\[id,"'+kind+'" as const\\]\\)'),id+" opens the drawn "+kind);
 assert.match(page,/const doctorDrawn=physician\?DOCTOR_DRAWN\[screenId\]:undefined;/);
 for(const [k,c] of [["consultation","DrawnConsultationScreen"],["results","DrawnResultsInbox"],["orders","DrawnOrders"],["referrals","DrawnReferrals"],["documents","DrawnClinicalDocuments"]])
  assert.match(page,new RegExp('if\\(doctorDrawn==="'+k+'"\\)return <'+c+'[ />]'));
 assert.doesNotMatch(page,/components\/dashboards\/doctor\/(ResultsInbox|OrdersPage|pages\/ReferralsPage)"/,"the old doctor pages are gone");
 const access=page.indexOf('\n if(access==="role"||access==="off")redirect("/workforce?refused=1");\n');
 assert.ok(access>0&&access<page.indexOf("const doctorDrawn=physician"),"after the access check");
});

test("every drawn page carries its words in English and French, with the same keys",()=>{
 for(const f of pages){
  const src=read(DIR+"/"+f),en=src.match(/\n en:\{([\s\S]*?)\},\n fr:\{/)?.[1],fr=src.match(/\n fr:\{([\s\S]*?)\},?\n\} as const/)?.[1];
  assert.ok(en&&fr,f+" has an en and a fr block");
  const keys=s=>[...s.matchAll(/(?:^|[,{]|\n)\s*([A-Za-z_][A-Za-z0-9_]*):(?=["{`])/g)].map(m=>m[1]).sort().join(",");
  assert.equal(keys(fr),keys(en),f+": the French words cover the same keys");
 }
});

test("the drawn pages are flat and use the shared kit: no inline style, no shadow, no hardcoded colour",()=>{
 for(const f of pages){
  const src=read(DIR+"/"+f);
  assert.doesNotMatch(src,/style=\{\{/,f+" has no inline style");
  assert.doesNotMatch(src,/#[0-9a-f]{3,6}\b|rgb\(/i,f+" takes no colour of its own");
 }
 const css=read(DIR+"/page-kit.module.css");
 assert.doesNotMatch(css,/box-shadow:(?!\s*none)|gradient\(/,"flat: no shadow, no gradient");
});

test("a figure is read or says it is not counted yet; a missing backend says so in the drawn place",()=>{
 for(const f of pages){
  const src=read(DIR+"/"+f);
  assert.doesNotMatch(src,/Math\.random|faker|MC-00\d{3}/,f+" invents no data");
 }
 for(const f of ["FollowUpsPage.tsx","IncidentsPage.tsx","HelpPage.tsx","NotificationsPage.tsx","TasksPage.tsx","HandoverPage.tsx","TeamPage.tsx","ReportsPage.tsx"])
  assert.match(read(DIR+"/"+f),/<NotConnected>/,f+" names what is not connected yet");
 assert.match(read(DIR+"/IncidentsPage.tsx"),/disabled aria-describedby="in-report-not-yet"/,"Report incident is drawn but cannot be used without the service");
 assert.match(read(DIR+"/HelpPage.tsx"),/disabled aria-describedby=\{id\+"-why"\}/,"Send to support says why it cannot send");
});

test("commands reuse the existing services: Done is the task's own perform with one command id and the version",()=>{
 const tasks=read(DIR+"/TasksPage.tsx");
 assert.match(tasks,/nursingCall\("POST","tasks\/"\+s\(task\.taskId\)\.toLowerCase\(\)\+"\/perform",\{commandId:cmds\.id\("perform",inputs\),expectedVersion:Number\(task\.version\)\}\)/);
 assert.match(tasks,/cmds\.done\("perform",inputs\)/,"the command id is dropped only once the answer is known");
 const notes=read(DIR+"/NotificationsPage.tsx");
 assert.match(notes,/"\/api\/operations\/proxy\/connectors\/M37\/"\+encodeURIComponent\(id\)\+"\/acknowledge"/);
 assert.match(notes,/"Idempotency-Key":key/,"Mark all read never acknowledges twice");
 assert.match(notes,/<CriticalAlert /,"the one critical alert component");
});

test("patient sex is male or female; an empty sex is 'Not recorded' and never an option",()=>{
 const kit=read(DIR+"/PageKit.tsx");
 assert.match(kit,/sexKey/);
 for(const f of pages)assert.doesNotMatch(read(DIR+"/"+f),/"(other|unknown|intersex)"/i,f);
});

test("the doctor's My workday opens the drawn workday; the bell's Notifications keeps M37",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 const items=JSON.stringify(nav.drawn.R01);
 assert.match(items,/"en":"My workday","fr":"Ma journée","icon":"Calendar","ids":\["G-S04","M37-S01","M37-S02"\]/);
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
