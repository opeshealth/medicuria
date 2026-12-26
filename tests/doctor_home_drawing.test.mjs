// Owner, 13 December 2026: "all dashboards must take the form of the new drawn dashboard 100%... a total replacement" (2-doctor.html).
// The doctor's home is exactly the drawing; the lists it used to show under the drawing live on their own pages (nothing disappears).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
/** Where the sources are read from: the repository (a review copy may be listed first in BASES by a local runner). */
const BASES=[root];
const find=rel=>BASES.map(b=>path.join(b,rel)).find(f=>existsSync(f))??path.join(root,rel);
const appRequire=createRequire(path.join(root,"apps/web/package.json"));
const React=appRequire("react"),{renderToStaticMarkup}=appRequire("react-dom/server"),ts=appRequire("typescript");
const doc=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/doctor.mjs")).href);
const read=rel=>readFileSync(find(rel),"utf8");
const cache=new Map();
function load(relative){
 const file=find(relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(path.join(root,relative));
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return appRequire(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){throw Error("Navigation during static rendering");}})};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("dashboards/doctor.mjs"))return doc;
  if(name.includes("facility-profile"))return {useFacilityProfile(){return {};},showTime:v=>"04/12/2026 "+new Date(v).toISOString().slice(11,16)};
  if(name.startsWith(".")&&!path.extname(name)){
   const rel=path.relative(root,path.resolve(path.dirname(path.join(root,relative)),name));
   const ext=[".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(find(rel+e)));
   return load(rel+(ext??".tsx"));
  }
  if(name.startsWith(".")&&name.endsWith(".mjs"))return from(find(path.relative(root,path.resolve(path.dirname(path.join(root,relative)),name))));
  return from(name);
 },module,module.exports);return module.exports;
}
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const NOW=new Date("2026-12-04T12:00:00Z");
const STATE={signedIn:true,identityReady:true,user:"Synthetic Doctor",facility:"F1",scopeKey:"k",staffId:"S1",
 statuses:{M01:"available",M02:"available",M04:"available",M05:"available",M08:"available",M11:"available",M12:"available",M14:"available",M16:"available"}};
const DATA={phases:{encounters:"ready",assigned:"ready",clinic:"ready",labCritical:"ready",labResults:"empty",imagingResults:"empty",notes:"ready",medication:"empty",reassessment:"empty",referrals:"empty",theatre:"empty",triage:"off",alerts:"off",queue:"ready"},
 data:{encounters:[],assigned:[],clinic:[],labCritical:[{id:id(31),patientId:id(1),status:"OPEN",at:"2026-12-04T10:00:00Z",critical:true}],labResults:[],imagingResults:[],
  notes:[{id:id(41),patientId:id(2),kind:"COSIGN",since:"2026-12-03T12:00:00Z"}],medication:[],reassessment:[],referrals:[],theatre:[],queue:[]},
 names:{[id(1)]:{name:"Synthetic Patient One"},[id(2)]:{name:"Synthetic Patient Two"}},namesConnected:true,placements:{},allergies:{},allergiesConnected:true,settled:true,updatedAt:null,refresh(){}};

test("the home is the drawing and nothing else: the lists and notes to sign are no longer on it",()=>{
 const {DoctorDashboardView}=load("apps/web/components/dashboards/doctor/DoctorDashboard.tsx");
 for(const lang of ["en","fr"]){
  const html=renderToStaticMarkup(React.createElement(DoctorDashboardView,{data:DATA,state:STATE,lang,workArea:"M05",now:NOW,timeZone:"Africa/Douala",onDay(){}}));
  const order=['<h1 id="my-work"','data-doctor-welcome','data-home-actions','data-doctor-urgent','data-doctor-counts','data-consultation-queue','data-doctor-attention','data-doctor-panel="results"','data-doctor-followups','data-doctor-charts','data-doctor-activity'].map(m=>html.indexOf(m));
  assert.ok(order.every((i,n)=>i>=0&&(n===0||i>order[n-1])),lang+" "+order);
  for(const gone of ['data-doctor-panel="patients"','data-doctor-panel="notes"','data-doctor-queue','data-doctor-more-actions','id="doctor-lists"'])assert.ok(!html.includes(gone),gone+" is not on the home");
  // No yellow "Not available yet" banners: a card with no API says so in one short line, inside the card.
  assert.doesNotMatch(html,/data-kind="unavailable"/,lang);
  {const hours=html.slice(html.indexOf('data-chart="hours"'),html.indexOf('data-chart="acuity"')>0?html.indexOf('data-chart="acuity"'):html.indexOf('data-chart="orders"'));
   // 2026-12-19: latest activity is read (the doctor's own audited actions), so only Today's orders still says it is not connected.
   assert.equal((html.match(/data-not-connected=""/g)||[]).length,hours.includes('data-not-connected=""')?1:0,"only the hours chart, and only without its clinic read; today's orders, the investigations tile, follow-ups and latest activity are read");}
  // View all: Needs attention opens the Results inbox, as drawn; Follow-ups opens the follow-ups page of the menu.
  {const card=html.slice(html.indexOf("data-doctor-attention"),html.indexOf('data-doctor-panel="results"')),inbox=/<a[^>]*href="([^"]+)"/.exec(html.slice(html.lastIndexOf("<section",html.indexOf("data-doctor-attention")),html.indexOf('data-doctor-panel="results"')));assert.ok(card&&inbox&&/results|laborator/.test(inbox[1]),"needs attention opens the results: "+inbox?.[1]);}
  assert.match(html,/href="\/workforce\/appointments\/waitlist-and-rescheduling"/);
 }
});

test("the doctor's clinical documents page has no row of buttons above its heading; the sections stay under More",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),own=read("apps/web/components/clinical-documents/DoctorDocuments.tsx");
 const branch=page.slice(page.indexOf('screenId==="M31-S04"&&physician'),page.indexOf('if(screenId==="M31-S04")return <TabbedScreenStack'));
 for(const id of ["records","content","notes"])assert.ok(branch.includes('{id:"'+id+'"'),id+" is still reachable");
 assert.match(own,/<PageMore /);assert.doesNotMatch(own,/TabList|TabbedScreenStack/);
 // A phone hides only the heading line of Latest activity, never its rows.
 assert.doesNotMatch(read("apps/web/components/dashboards/doctor/doctor.module.css"),/\.activityTable\{display:none\}/);
});

test("the doctor's encounter worklist is the drawn one and notes to sign stay on clinical documents",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 // Owner, 13 Dec 2026 ("a total swap"): a doctor's encounter worklist is the drawn screen (doctorDrawn), the others keep the worklist alone.
 assert.match(page,/"M04-S01":<DoctorPatientQueue initialSub=\{2\}\/>/);
 assert.match(page,/if\(screenId==="M04-S01"\)return <EncounterWorklist\/>;/);
 assert.match(page,/\{id:"notes",labelEn:"Notes to sign",labelFr:"Notes à signer",content:<DoctorWorklists state=\{shellState\} only="notes"\/>\}/);
 const lists=read("apps/web/components/dashboards/doctor/DoctorWorklists.tsx");
 assert.match(lists,/if\(only==="notes"\)return <Page data-drawn-doctor="worklists"><div className=\{styles\.extras\}[^>]*>\{panels\.notes\}<\/div><\/Page>;/);
 assert.match(lists,/get\("list"\);if\(list==="mine"\)/,"?list=mine and ?list=needs open their list");
});

test("the drawn sidebar puts Stock requests under Help, resolved like any drawn item",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 assert.deepEqual(nav.drawn.R01.after,[{en:"Stock requests",fr:"Demandes de stock",icon:"Package",ids:["M22-S03"]}]);
 assert.deepEqual(nav.drawn.R01.sections.flatMap(s=>s.items.map(i=>i.en)),["Patient queue","Consultations","Appointments","Follow-ups","Inpatients","Ward & beds","Results inbox","Patients","Orders & prescriptions","Referrals","Clinical documents","Emergency","Transport requests","Health programmes","My workday","Tasks","Team & roster","Reports","Handover","Incidents"]); // Emergency and Transport requests: 24 December 2026, each only with its right; Health programmes: 25 December 2026
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.match(shell,/const drawnAfter=drawn\?\.after\?\.flatMap\(drawnItem\)\?\?\[\];/);
 assert.match(shell,/data-drawn-after/);
});

test("queue rows: the drawn waiting time and the line under the name; the point and 'Priority not set' stay readable",()=>{
 const q=read("apps/web/components/triage/ConsultationQueue.tsx");
 assert.match(q,/const facts=rowFacts\(e,lang\)/);assert.match(q,/waitParts\(wait\.minutes,lang\)/);
 assert.match(q,/unranked:"Not set",unrankedFull:"Priority not set"/);assert.match(q,/unranked:"Non définie",unrankedFull:"Priorité non définie"/);
 assert.match(q,/data-queue-point=""/,"the consultation point is kept, under the reason");
 const css=read("apps/web/components/triage/ConsultationQueue.module.css");
 assert.match(css,/\.wait\{display:inline-flex;flex-wrap:wrap;/);assert.match(css,/\.waitPart\{white-space:nowrap\}/);
});
