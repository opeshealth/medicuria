// Every role menu entry either opens for the signed-in role or is not shown (audit finding L-12). A menu entry the role cannot open must never be
// offered and then bounce the person back to "My work"; a page the role cannot open says so with the ?refused=1 notice instead of a silent return.
// Grants are the synthetic stack's: init/secrets.sh + init/personas.catalog + init/pilot-roles.catalog (pilot roles on, as on the demo).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DEMO_ROLES} from "../apps/web/lib/demo-login.mjs";
import {featureStatuses,moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";
import {hiddenMenuEntries} from "../apps/web/lib/app-shell/role-profile.mjs";
import {AUDIENCE_ENV} from "../apps/web/lib/service-token-exchange.mjs";
import roleNav from "../apps/web/lib/app-shell/role-nav.json" with {type:"json"};
import catalog from "../apps/web/lib/app-shell/catalog.json" with {type:"json"};

const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8").replace(/\r\n/g,"\n");

// Effective permissions per synthetic persona, keyed by issuer audience suffix (same reading as tests/synthetic_personas_single_source.test.mjs).
function syntheticPersonas(){
 const seed=read("deploy/synthetic/init/secrets.sh");
 const vars={};
 for(const m of seed.matchAll(/^([A-Z][A-Z0-9_]*)="([^"$]*)"$/gm))vars[m[1]]=m[2];
 const aud={OPS:"operations",PHARM:"pharmacy",CLIN:"clinical",PRIV:"privacy"};
 const personas=new Map();
 const block=seed.slice(seed.indexOf('cat > "$OUT/issuer/personas.txt" <<PERS'),seed.indexOf("\nPERS\n"));
 for(const line of block.split("\n").slice(1)){
  const f=line.split("|");if(f.length<7)continue;
  const ents={};
  for(const e of f.slice(6).join("|").split(";")){
   const [a,v=""]=e.split("=");
   const name=a.startsWith("$")?aud[a.slice(1)]:a.replace("medicuria-synthetic-","");
   const perms=v.startsWith("$")?(vars[v.slice(1)]??""):v;
   ents[name]=[...(ents[name]??[]),...perms.split(",").filter(Boolean)];
  }
  personas.set(f[0],{key:f[0],actor:f[2],ents});
 }
 for(const l of read("deploy/synthetic/init/personas.catalog").split("\n")){
  if(!l||l.startsWith("#"))continue;const f=l.split("|");
  if(f[3]==="existing"||personas.has(f[1]))continue;
  personas.set(f[1],{key:f[1],actor:null,ents:{[f[3]]:(f[4]??"").split(",").filter(Boolean)}});
 }
 // Audiences secrets.sh appends to one persona line (sed "/^key|/ s|$|;medicuria-synthetic-<audience>=<permissions>|").
 const APPEND=new RegExp(String.raw`/\^([a-z0-9]+)\|/ s\|\\\$\|;medicuria-synthetic-([a-z]+)=([^|]*)\|`,"g");
 for(const m of seed.matchAll(APPEND)){
  const p=personas.get(m[1]);if(p)p.ents[m[2]]=[...(p.ents[m[2]]??[]),...m[3].split(",").filter(Boolean)];
 }
 const roster={};
 for(const m of seed.matchAll(/^grant\.\d+\.actor=(\$[A-Z]+)\ngrant\.\d+\.tenant=.*\ngrant\.\d+\.facility=.*\ngrant\.\d+\.capabilities=(.*)$/gm))roster[m[1]]=m[2].split(",");
 const table=seed.slice(seed.indexOf("done <<EOF3"),seed.indexOf("\nEOF3\n",seed.indexOf("done <<EOF3")));
 for(const line of table.split("\n").slice(1)){const f=line.split("|");if(f.length===3)roster[f[0]]=[...f[2].split(","),"patient:read","patient:view","facility:view"];}
 for(const p of personas.values())if(p.actor&&roster[p.actor])p.ents.clinical=[...(p.ents.clinical??[]),...roster[p.actor]];
 for(const l of read("deploy/synthetic/init/pilot-roles.catalog").split("\n")){
  if(!l||l.startsWith("#"))continue;const [key,a,,extra]=l.split("|");const p=personas.get(key);if(!p)continue;
  p.ents[a]=[...new Set([...(p.ents[a]??[]),...extra.split(",").filter(Boolean)])];
 }
 // init/staff-self-profile.sh (run by secrets.sh and refresh-personas.sh): every staff account holds the HR self-service grants; patient portal
 // accounts (portal audience without an m18: staff permission) do not.
 for(const p of personas.values())if(!isPatientAccount(p))p.ents.hr=[...new Set([...(p.ents.hr??[]),...STAFF_SELF_PERMS])];
 return personas;
}
const isPatientAccount=p=>!!p.ents.portal&&!p.ents.portal.some(x=>x.startsWith("m18:"));
const STAFF_SELF_PERMS=read("deploy/synthetic/init/staff-self-profile.sh").match(/^SELF_PERMS=([a-z0-9_:,]+)$/m)[1].split(",");

// Shell service name -> issuer audience suffix, from the synthetic compose files (MEDICURIA_*_OIDC_AUDIENCE: medicuria-synthetic-<suffix>).
const compose=["compose.yaml","compose.e2e.yaml"].map(f=>read("deploy/synthetic/"+f)).join("\n");
const audienceOf=service=>{
 const m=compose.match(new RegExp(AUDIENCE_ENV[service]+":\\s*medicuria-synthetic-([a-z0-9-]+)"));
 return m?m[1]:service;
};
const personas=syntheticPersonas();
const modules=catalog.groups.flatMap(g=>g.modules);
const screenModule=new Map([...catalog.shared.screens.map(s=>[s.id,"SHARED"]),...modules.flatMap(m=>m.screens.map(s=>[s.id,m.id]))]);
// Every origin configured: only the grants decide. The Issue #71 gate is checked both ways (off: the module is not offered; on: the grants decide).
const env=new Proxy({},{get:(_,k)=>typeof k==="string"&&k.startsWith("MEDICURIA_")&&!k.includes("_AUTHORIZATION")&&!k.endsWith("_ENABLED")?"configured":undefined});

/** What the shell computes for one persona: module statuses, the menu entries it hides, and the screens of its role menu. */
function session(persona,{gateOn}){
 const p=personas.get(persona);
 const exchange={};
 for(const m of modules)if(m.service)exchange[m.service]={ok:true,permissions:p.ents[audienceOf(m.service)]??[]};
 const statuses=Object.fromEntries(modules.map(m=>[m.id,moduleStatus(gateOn?{...m,gated:false}:m,env,{signedIn:true,identityReady:true},exchange)]));
 const hidden=new Set(hiddenMenuEntries(Object.fromEntries(Object.entries(exchange).map(([s,r])=>[s,r.permissions]))));
 return {statuses,hidden};
}
const menuScreens=profile=>roleNav.roles[profile].groups.flatMap(g=>g.ids).filter(id=>id!=="G-S04");
// AppShell (components/app-shell/AppShell.tsx): once any module is confirmed, a role menu page is shown only when its module is "available" (or the
// screen is shared) and the server did not list it in hiddenMenu.
const shown=(id,{statuses,hidden})=>{const mod=screenModule.get(id);if(!mod)return false;return (mod==="SHARED"||statuses[mod]==="available")&&!hidden.has(id);};
// The screen page (app/workforce/clinical/[screenId]/page.tsx) refuses a module whose status is "role" or "off".
const opens=(id,{statuses})=>{const mod=screenModule.get(id);return !!mod&&(mod==="SHARED"||statuses[mod]!=="role"&&statuses[mod]!=="off");};

test("every role menu entry the shell shows opens for that role (never a silent bounce)",()=>{
 let checked=0;
 for(const card of DEMO_ROLES){
  if(card.portal)continue;
  assert.ok(personas.has(card.persona),card.id+": persona "+card.persona+" has grants");
  assert.ok(roleNav.roles[card.menu],card.id+": menu "+card.menu);
  for(const gateOn of [false,true]){
   const s=session(card.persona,{gateOn});
   for(const id of menuScreens(card.menu)){
    if(!shown(id,s))continue;
    checked++;
    assert.ok(opens(id,s),`${card.id} (${card.menu}) is offered ${id} but the page would refuse it`);
   }
  }
 }
 assert.ok(checked>500,"the check covered the menus ("+checked+")");
});

test("the platform administrator's menu lists only screens its grants open (L-12)",()=>{
 const card=DEMO_ROLES.find(r=>r.id==="it-admin");
 assert.equal(card.persona,"itadmin");assert.equal(card.menu,"R47");
 const s=session("itadmin",{gateOn:true});
 const dead=menuScreens("R47").filter(id=>!(shown(id,s)&&opens(id,s)));
 assert.deepEqual(dead,[],"R47 entries the IT administrator cannot open: "+dead.join(", "));
 // Offline and fleet screens are watched, never changed, by the administrator. Since 2026-12-19 the IT administrator job also asks for and
 // reviews integration replays, reviews partner apps (M35) and uses the M36 gateway console. Since 2026-12-24 it also keeps the
 // hospital devices (enrol, link, check, retire); held readings (m36:review) stay with the device reviewer.
 const p=personas.get("itadmin");
 const held=Object.values(p.ents).flat().filter(x=>/^m3[5689]:/.test(x));
 assert.deepEqual([...new Set(held)].sort(),["m35:app_review","m35:read","m35:replay_request","m35:replay_review","m36:associate","m36:enrol","m36:gateway","m36:lifecycle","m36:read","m36:verify","m38:history_read","m38:sync_read","m39:fleet_read","m39:route_read"]);
 // IT reads the activity log (owner, 23 December 2026) and nothing else of the audit service, so the menu has no audit screen: the log is in the name menu.
 assert.deepEqual([...new Set(Object.values(p.ents).flat().filter(x=>x.startsWith("m34:")))],["m34:activity_all"]);
 assert.ok(!menuScreens("R47").some(id=>id.startsWith("M34-")),"R47 lists no audit screen");
});

// Role menus no demo sign-in uses yet: nobody can test them, so nothing decides their entries. A new sign-in card for one of them brings it under the next test.
const NO_SIGN_IN_MENUS=["R03","R13","R14","R17","R46","R52","R56"];

test("every entry of every role menu opens for at least one person who signs in with that menu, or is not in the menu",()=>{
 const cards=DEMO_ROLES.filter(r=>!r.portal);
 const profiles=[...new Set(cards.map(r=>r.menu))];
 assert.deepEqual(Object.keys(roleNav.roles).filter(k=>!profiles.includes(k)).sort(),[...NO_SIGN_IN_MENUS].sort(),"menus without a sign-in");
 const dead=[];
 for(const profile of profiles){
  const sessions=cards.filter(r=>r.menu===profile).map(r=>session(r.persona,{gateOn:true}));
  for(const id of menuScreens(profile))if(!sessions.some(s=>shown(id,s)&&opens(id,s)))dead.push(profile+" "+id);
 }
 assert.deepEqual(dead,[],"menu entries no person of the role can open: grant the narrowest permission the server checks, or take the entry out of the menu");
});

test("the grants that open those entries keep every two-person step on two people",()=>{
 const has=(k,x)=>Object.values(personas.get(k).ents).flat().includes(x);
 const never={
  // Doctors book their own appointments and follow-ups (owner approval, 19 December 2026), so m02:book is no longer refused here.
  clinician:["m31:approve","m31:publish"],surgeon:["m31:approve","m31:publish"],
  anaesthetist:["medication:prescribe","medication:administer","medication:authorize"],theatrenurse:["nursing_task:verify"],
  wardnurse:["imaging:request","imaging:verify"],triagenurse:["observation.verify"],wardmanager:["m24:attendance_capture","m24:leave_request","m24:roster_manage"],
  // Technicians dispense (22 December 2026) but never take a pharmacist's or an approver's part.
  pharmtech:["m21:approve","m22:approve","m22:release","pharmacy.exception.resolve","pharmacy.stock.approve","pharmacy.config.review","pharmacy.substitution.approve","medication:override","medication:prescribe","allergy:record"],billing:["m21:receive","m21:approve","m24:payroll_approve","m24:payment_confirm","m24:payroll_prepare","m28:export_approve"],
  storekeeper:["m21:match","m21:approve"],biomedtech:["m36:verify","m36:review","m36:activate"],hrofficer:["m33:account_onboard","m33:account_verify"],
  coveragemaker:["m20:auth_request","m20:auth_record","m20:adjudicate"],privacyreviewer:["m18:proxy_verify","m18:proxy_activate"],
  docauthor:["patient:merge-decide","patient:update"],imagingreporter:["imaging:verify"],dietitian:["allergy:record"],
  integrationengineer:["m36:enrol","m38:sync_submit"],notificationcomposer:["m35:replay_dispatch"],fleetoperator:["m40:recovery_authorize"]
 };
 for(const [k,list] of Object.entries(never))for(const x of list)assert.ok(!has(k,x),k+" must not hold "+x);
 // The audit archive stays apart from every administrator; IT only reads the activity log (checked above).
 for(const k of ["reliabilityoperator","reliabilityapprover","fleetoperator","fleetapprover","integrationengineer","identityreviewer"])
  assert.ok(!Object.values(personas.get(k).ents).flat().some(x=>x.startsWith("m34:")),k+" holds no audit permission");
});

test("a refused screen returns to My work with the visible notice, never silently",()=>{
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 const redirects=[...page.matchAll(/redirect\(([^)]*)\)/g)].map(m=>m[1]);
 assert.ok(redirects.length>=3);
 // Two relocations are not refusals: a laboratory screen with a plain address opens there (guarded just below), and the menu address of the
 // laboratory settings opens the test catalog, whose own page checks the work area again.
  for(const target of redirects)assert.ok(target==='"/workforce?refused=1"'||target==="lab"||target==="LAB_PAGE_ROUTES.catalog","screen gate redirect "+target);
  assert.match(page,/if\(lab===null\)redirect\("\/workforce\?refused=1"\);/,"lab screen without a drawn page returns with the notice");
  assert.match(page,/if\(lab\.startsWith\("\/"\)\)redirect\(lab\);/,"only a plain lab address relocates");
 assert.match(page,/if\(access==="role"\|\|access==="off"\)redirect\("\/workforce\?refused=1"\);/);
 const home=read("apps/web/app/workforce/page.tsx");
 assert.ok(home.includes('refused={query.refused==="1"}'),"My work reads ?refused=1");
 const moduleHome=read("apps/web/components/app-shell/ModuleHome.tsx");
 // While a service has not yet named the rights, a refusal is not certain: the shell then says that pages may be missing, on the same address.
 assert.ok(moduleHome.includes("{refused&&!state.rightsLate&&<p className={styles.refusedNotice} role=\"status\" data-refused-notice>"),"My work shows the refusal notice");
 assert.ok(read("apps/web/components/app-shell/AppShell.tsx").includes("{state.signedIn&&state.rightsLate&&!locked&&<RightsLate lang={lang}/>}"),"late rights are said by the shell in its place");
 assert.match(read("apps/web/components/app-shell/RightsLate.tsx"),/<div role="status"[^>]*data-rights-late/,"the shell's notice is visible and announced");
 // The shell's own filter is the one this test models.
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.ok(shell.includes('const canOpen=(id:string)=>anyConfirmed?state.statuses[id]==="available":isNavigableStatus(state.statuses[id]);'));
 assert.ok(shell.includes('(x.screen.module==="SHARED"||canOpen(x.screen.module))&&usable(x.id,x.screen.route)'));
 // Screens with their own address use the same gate and the same notice.
 const settings=read("apps/web/app/workforce/clinical/[screenId]/page.tsx").replace(/statuses\[ext\.module\]/,"statuses.M39");
 assert.match(settings,/const access=\(await loadShellState\(\)\)\.statuses\.M39;\r?\n\s*if\(access==="role"\|\|access==="off"\)redirect\("\/workforce\?refused=1"\);/);
 const programmes=read("apps/web/app/workforce/programmes/layout.tsx");
 assert.ok(programmes.includes('redirect("/workforce?refused=1")')&&!programmes.includes('redirect("/workforce")'),"programmes refusal shows the notice");
});

test("staff self-service grants (own gate scan, own workday) reach every staff account and open no HR screen by themselves (SM-02)",()=>{
 assert.deepEqual([...STAFF_SELF_PERMS].sort(),["m24:self_gate_scan","m24:self_workday_read","staff:self_profile"]);
 for(const p of STAFF_SELF_PERMS)assert.doesNotMatch(p,/approve|manage|record|decide|authorize|verify/,p+" is self-service only");
 for(const card of DEMO_ROLES){
  const p=personas.get(card.persona);if(!p)continue;
  if(card.portal){assert.ok(!(p.ents.hr??[]).some(x=>STAFF_SELF_PERMS.includes(x)),card.id+": portal accounts get no staff self-service");continue;}
  for(const x of ["m24:self_gate_scan","m24:self_workday_read"])assert.ok(p.ents.hr.includes(x),card.persona+" holds "+x);
  // Only these grants on the HR audience: the HR module is not offered.
  if(p.ents.hr.every(x=>STAFF_SELF_PERMS.includes(x)))assert.equal(session(card.persona,{gateOn:true}).statuses.M24,"role",card.persona+" sees no HR module");
 }
 // The nurse drawing has a roster page: a ward nurse reads the roster and holds no other HR right.
 assert.deepEqual(personas.get("wardnurse").ents.hr.filter(x=>!STAFF_SELF_PERMS.includes(x)),["m24:roster_read"]);
});

// Added 2026-12-22 (audit of the training accounts): lines the drawings 13 and 19 give a job were hidden because the job could not read the page.
const DRAWN_LINES={
 programmelead:["R55L",["Coverage dashboard","Use and access report","Cost centres and service costing","Financing and spending report","Waiver and social support"]],
 surgeon:["R20",["Theatre settings","Anaesthesia chart"]],anaesthetist:["R21",["Theatre settings","Anaesthesia chart"]],theatrenurse:["R22",["Anaesthesia chart","Stock requests"]],
};
test("the drawn lines of the programme lead and the theatre jobs are on their menu, to read only",()=>{
 const keys=Object.keys(roleNav.permissions).filter(k=>k.startsWith("/"));
 for(const [persona,[profile,lines]] of Object.entries(DRAWN_LINES)){
  const {hidden}=session(persona,{gateOn:true}),items=roleNav.drawn[profile].sections.flatMap(s=>s.items);
  for(const line of lines){
   const item=items.find(i=>i.en===line);assert.ok(item,persona+": "+line+" is drawn");
   // AppShell's entryKey: the screen id, else the longest address that the line starts with.
   const key=(item.ids??[]).find(id=>roleNav.permissions[id])??keys.filter(k=>item.href===k||item.href?.startsWith(k+"/")||item.href?.startsWith(k+"#")).sort((a,b)=>b.length-a.length)[0];
   assert.ok(key&&!hidden.has(key),persona+" is offered "+line);
  }
  // Reading only: no right to change the settings, to record anaesthesia for another job, or to command or approve in the programmes.
  const held=Object.values(personas.get(persona).ents).flat();
  assert.ok(!held.some(x=>/^m14:configure/.test(x)||/^programmes:.*:(command|approve|sign|manage)$/.test(x)),persona+" holds no right to change them");
  assert.equal(held.includes("m14:anaesthesia"),persona==="anaesthetist",persona);
 }
});
test("the surgeon keeps the drawn lines for booking, readiness, recovery and the registers",()=>{
 const {hidden}=session("surgeon",{gateOn:true}),items=roleNav.drawn.R20.sections.flatMap(s=>s.items);
 for(const line of ["Book a procedure","Readiness","Recovery","Registers and reports"]){
  const item=items.find(i=>i.en===line);assert.ok(item?.fr,line+" is drawn, in both languages");
  // A line without an entry in permissions needs no right to be shown (AppShell, usable).
  for(const id of item.ids)assert.ok(!roleNav.permissions[id]||!hidden.has(id),"the surgeon is offered "+line+" ("+id+")");
 }
});
test("the hospital director and the IT administrator change the work-by-job setting by a right that opens nothing else, and gain nothing by it",()=>{
 const jobs=new Map(read("deploy/synthetic/init/job-accounts.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>[l.split("|")[0],l.split("|")[2].split(/[;,]/).filter(Boolean)]));
 const clinical=job=>new Set(jobs.get(job).flatMap(m=>personas.get(m)?.ents.clinical??[]));
 const holders=["jobhospitaldirector","jobitadministrator"];
 for(const job of holders)assert.ok(clinical(job).has("authority:work_by_job"),job);
 // The rights the setting opens (PractitionerRegistryJdbc.OPENED_BY_JOB), read from the service so that the two never differ.
 const source=read("services/clinical-core/src/main/java/org/medicuria/facility/PractitionerRegistryJdbc.java");
 const opened=[...source.match(/OPENED_BY_JOB=Set\.of\(([^)]*)\)/)[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 assert.ok(opened.length>=8);
 for(const right of [...opened,"authority:grant","authority:record","authority:verify"])for(const job of holders)assert.ok(!clinical(job).has(right),job+" does not hold "+right);
 for(const job of jobs.keys())assert.equal(clinical(job).has("authority:work_by_job"),holders.includes(job),job);
});
test("a job that only looks at the anaesthesia chart or the theatre settings is not offered their forms",()=>{
 const of=permissions=>{const s=featureStatuses({operations:{ok:true,permissions}});return ["read.theatreAnaesthesiaEntry","read.theatreMedicineEntry","read.theatreSettingsPropose","read.theatreSettingsApprove"].map(k=>s[k]==="role");};
 assert.deepEqual(of(["m14:read"]),[true,true,true,true]);
 assert.deepEqual(of(["m14:read","m14:anaesthesia"]),[false,false,true,true]);
 assert.deepEqual(of(["m14:read","m14:recovery"]),[true,false,true,true]);
 assert.deepEqual(of(["m14:read","m14:configure"]),[true,true,false,true]);
 assert.equal(featureStatuses({})["read.theatreSettingsPropose"],"check","not known: the service answers");
 const bench=read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),panel=read("apps/web/components/surgery-and-theatre/M14ConfigPanel.tsx");
 assert.match(bench,/caseDialog\(caseRow&&details&&\(mayChart\?\{anaes:/);assert.match(bench,/canRecord=\{mayGive\}/);
 // The form opens in front, from the button of the page head: both are offered only to a job that may propose.
 assert.match(panel,/\{mayPropose&&kinds\.length>0&&<InFrontDialog open=\{adding\}/);assert.match(panel,/\{state==="ready"&&mayPropose&&kinds\.length>0&&<button type="button" className="button-primary b" aria-haspopup="dialog"/);assert.match(panel,/mayDecide&&e\.status==="DRAFT"/);assert.match(panel,/mayDecide&&e\.status==="ACTIVE"/);
 assert.match(panel,/Your job cannot change them\./);assert.match(panel,/votre poste ne permet pas de les modifier\./);
});
