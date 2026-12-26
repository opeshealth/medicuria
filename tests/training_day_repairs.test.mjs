// The repairs of 22 December 2026 found by the crawl of the menu pages, before the first training day. No real data.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {answerLimit} from "../apps/web/lib/pharmacy/proxy-policy.ts";
import {readTogether} from "../apps/web/lib/same-moment-read.ts";
import {writeUpdatingPage} from "../deploy/synthetic/e2e/updating-page.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("pharmacy: the whole stock may be longer than 1 MiB, every other answer keeps the small limit",()=>{
 for(const p of ["stock","medicine-reference/active","medicine-reference/pending"])assert.equal(answerLimit(p),12*1048576,p);
 for(const p of ["dispenses","stock/1234","orders"])assert.equal(answerLimit(p),1048576,p);
 assert.match(read("apps/web/app/api/pharmacy/proxy/[...segments]/route.ts"),/raw\.length>answerLimit\(route\)/);
});

test("two panels asking in the same instant share one read; a later read asks again; one caller leaving does not stop the other",async()=>{
 const real=globalThis.fetch;let asked=0;
 globalThis.fetch=async()=>{asked++;return Response.json({error:"permission_denied"},{status:403});};
 try{
  const leaving=new AbortController(),a=readTogether("/x",leaving.signal),b=readTogether("/x");leaving.abort();
  await assert.rejects(a,{name:"AbortError"});
  assert.deepEqual(await b,{ok:false,status:403,json:{error:"permission_denied"}},"a refusal stays a refusal");
  assert.equal(asked,1);
  await readTogether("/x");assert.equal(asked,2,"nothing is kept");
 }finally{globalThis.fetch=real;}
});

const visit=(url,headers={},method="GET")=>{
 const out={};
 out.handled=writeUpdatingPage({method,url,headers:{accept:"text/html,application/xhtml+xml","sec-fetch-mode":"navigate",...headers}},{writeHead:(s,h)=>{out.status=s;out.headers=h;},end:b=>{out.body=b;}});
 return out;
};
test("a page opened during a release says so in English and French and reloads by itself",()=>{
 const page=visit("/workforce");
 assert.equal(page.status,503);assert.equal(page.headers["Retry-After"],"10");assert.match(page.headers["Cache-Control"],/no-store/);
 assert.match(page.body,/<meta http-equiv="refresh" content="\d+"/i);
 assert.match(page.body,/lang="fr"/);assert.match(page.body,/being updated/i);assert.match(page.body,/mis(e)? à jour/i);
 assert.doesNotMatch(page.body,/<script/i);
});
test("API calls, scripts and writes keep the plain failure their callers understand",()=>{
 assert.equal(visit("/api/hr/proxy/me").handled,false);
 assert.equal(visit("/workforce",{accept:"*/*"}).handled,false);
 assert.equal(visit("/workforce",{"sec-fetch-mode":"cors"}).handled,false);
 assert.equal(visit("/workforce",{},"POST").handled,false);
});

test("the menu does not fetch its pages ahead until a line is reached",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.equal((shell.match(/<Link prefetch=\{false\} href=\{item\.href\}/g)??[]).length,2);
 assert.match(shell,/onPointerOver=\{fetchAhead\} onFocus=\{fetchAhead\}/);
});

test("a refused list is named as not this job's, never as a failed read",()=>{
 const home=read("apps/web/components/identity-and-access/admin-it/Pages.tsx");
 assert.match(home,/refused=regs\.filter\(p=>data\.reads\[p\]\?\.phase==="forbidden"\)/);
 assert.match(read("apps/web/components/hr/pay/Misc.tsx"),/r\.status===403/);
});

test("the patient's page in Reception's phone frame never changes the staff member's language",async()=>{
 const had={window:globalThis.window,document:globalThis.document};
 const open=async(framed,n)=>{
  const jar={cookie:"medicuria"},writes=[];
  const store=new Map(),win={location:{search:"?lang=en",protocol:"https:"},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},addEventListener(){},dispatchEvent(){}};
  win.self=win;win.top=framed?{}:win;
  globalThis.window=win;globalThis.document={documentElement:{},get cookie(){return jar.cookie;},set cookie(v){writes.push(v);}};
  const m=await import("../apps/web/lib/app-shell/lang-sync.ts?case="+n);
  assert.equal(m.readShellLang(),"en","the page itself follows its address");
  m.setShellLang("en");
  return {writes:writes.length,kept:store.size};
 };
 try{
  assert.deepEqual(await open(true,1),{writes:0,kept:0});
  const own=await open(false,2);assert.ok(own.writes>0&&own.kept===1,"a person's own page still keeps the choice");
 }finally{globalThis.window=had.window;globalThis.document=had.document;}
});

test("the priority names are asked for only by a job the queue read says may read them",async()=>{
 const m=await import("../apps/web/lib/triage/priority-names.ts");
 assert.equal(m.priorityRight(),undefined);
 m.notePriorityRight({items:[],canReadPriorityNames:false});assert.equal(m.priorityRight(),false);
 m.notePriorityRight({items:[]});assert.equal(m.priorityRight(),true,"an older server leaves the question to the route");
 assert.match(read("apps/web/lib/clinical-cell.mjs"),/canReadPriorityNames=scope\.staff\.capabilities\.includes\("triage:prioritize"\)/);
 for(const f of ["dashboards/nurse/NurseReportsExtras.tsx","dashboards/triage/TriageDashboard.tsx","dashboards/triage/emergency/useEmergencyReads.ts","nursing/NurseTriage.tsx","triage/TriagePriorityPanel.tsx","triage/TriageCommandPanel.tsx"])
  assert.match(read("apps/web/components/"+f),/usePriorityRight\(\)|priorityRight\(\)===false/,f);
});

test("no sample or demonstration words, and programme records are about a real patient unless a person says otherwise",()=>{
 const c="apps/web/components/";
 assert.doesNotMatch(read(c+"pharmacy/drawn/PharmacyDrawnPages.tsx"),/Example text\. The hospital/);
 assert.doesNotMatch(read(c+"stock-office/StockOfficePages.tsx"),/Sample barcodes|Exemples de codes-barres/);
 assert.match(read(c+"programmes/CareWorkspace.tsx"),/setSynthetic\]=useState\(false\)/);
 assert.match(read(c+"programmes/SurveillanceWorkspace.tsx"),/synthetic:"false"/);
 assert.doesNotMatch(read(c+"imaging-drawn/ImagingDrawnPages.tsx"),/rooms\.map\(r=>r\.resourceRef\)/);
});

test("search: 'nobody matched' is said for an answered search only, in both languages",()=>{
 const s=read("apps/web/components/app-shell/GlobalSearchModal.tsx");
 for(const w of ["No patient matched.","Aucun patient ne correspond.","Your job searches only its own patients.","Votre poste ne cherche que ses propres patients."])assert.ok(s.includes(w),w);
 assert.match(s,/nobody = !allPages && !loading && !problem && answered !== "" && answered === query\.trim\(\)/);
});

test("own workday: an account without a staff file never asks for it; a linked one, or an unread link, does",async()=>{
 const {readMyWorkday}=await import("../apps/web/lib/hr/my-workday.ts");
 const run=async me=>{const asked=[];const r=await readMyWorkday(undefined,async(_m,p)=>{asked.push(p);return p==="me/profile"?me:{ok:true,status:200,data:{shifts:[]}};});return {asked,r};};
 const none=await run({ok:true,status:200,data:{linked:false}});
 assert.deepEqual(none.asked,["me/profile"]);assert.equal(none.r.code,"not_linked");
 for(const me of [{ok:true,status:200,data:{linked:true}},{ok:false,status:503,kind:"unavailable",code:"x",details:[]}])assert.deepEqual((await run(me)).asked,["me/profile","me/workday"]);
});

test("the rights added for drawn pages only read",()=>{
 // Since 25 December the payroll officer also makes the payment file of an approved month (m24:export), as the HR officer does.
 // Since 22 December the IT administrator also saves the clinical review settings (m30:governance_settings), as section 4 of AGENTS.md gives administrators.
 const c=read("deploy/synthetic/init/pilot-roles.catalog");
 for(const l of ["itadmin|content||m30:governance_read,m30:governance_settings","payrollofficer|hr||m24:roster_read,m24:attendance_read,m24:export","payrollaccountant|hr||m24:staff_read,m24:roster_read"])assert.ok(c.includes("\n"+l+"\n"),l);
 const init=read("deploy/synthetic/init/identity-init.sh");
 assert.match(init,/for k in jobitadministrator jobitadministrator2 orgeditor; do\n.*can_view_queue\) VALUES\('\$CELL','\$FAC','\$a',false,false,true,\$V,true\)/);
 assert.match(read("apps/web/components/wards-maternity/WardsHome.tsx"),/if\(!mayOutcomes\)return;/);
});
