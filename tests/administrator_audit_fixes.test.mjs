// The administrator's dashboard after the audit of 28 December 2026: menu lines that open the real page, no button that does nothing, a health
// page that shows the server, an honest backup check, a restore that asks first, planning registers that say what they are, and the right words.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {SPEC} from "../apps/web/lib/identity-and-access/admin-it/spec.ts";
import {stepLabel,listColumns} from "../apps/web/lib/identity-and-access/admin-it/model.ts";
import {PLANNING} from "../apps/web/lib/identity-and-access/admin-it/planning.ts";
import {SAYS} from "../apps/web/lib/identity-and-access/admin-it/refusals.ts";
import {featureStatuses} from "../apps/web/lib/app-shell/module-status.mjs";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const json=f=>JSON.parse(read(f));
const UI="apps/web/components/identity-and-access/admin-it/",LIB="apps/web/lib/identity-and-access/admin-it/",CP="apps/web/components/facility-configuration/control-panel/",RL="apps/web/components/reliability/";
const ADMINS=["R39","JOB-ITADMINISTRATOR"];
const nav=json("apps/web/lib/app-shell/role-nav.json");
const items=job=>nav.drawn[job].sections.flatMap(s=>s.items);
const line=(job,en)=>items(job).find(i=>i.en===en);
const ok=permissions=>({ok:true,permissions});

test("1. Prices opens the price list for a job that reads billing, and Billing setup stays for one that does not",()=>{
 for(const job of ADMINS){
  const prices=line(job,"Prices");
  assert.equal(prices.href,"/workforce/billing/billing-account?tab=prices",job);
  assert.equal(prices.area,"read.billing",job);
  assert.deepEqual(prices.ids,["M19-S08"],job+": the old page is still the way for a job without the right");
 }
 // The right the menu asks is the one the price list service asks (PriceListService: m19:read).
 assert.equal(featureStatuses({operations:ok(["m19:read"])})["read.billing"],"available");
 assert.equal(featureStatuses({operations:ok(["m19:config_approve"])})["read.billing"],"role");
 assert.match(read("services/operations-core/src/main/java/org/medicuria/operations/billing/PriceListService.java"),/a\.require\("m19:read"\)/);
 const extras=read(CP+"DirectorExtras.tsx");
 assert.match(extras,/const PRICE_LIST="\/workforce\/billing\/billing-account\?tab=prices"/);
 assert.match(extras,/access\?\.\["read\.billing"\]==="available"\?[^\n]*href=\{PRICE_LIST\}[^\n]*Open the price list/);
 assert.match(extras,/href=\{screenPath\("M19-S08"\)\}[^\n]*tr\("Open Billing setup","Ouvrir les paramètres de facturation"\)/,"Billing set-up is no longer called the price list");
});

test("2. Audit search opens the activity log, and the register of the latest 100 says so with a link",()=>{
 for(const job of ADMINS){
  const audit=line(job,"Audit search");
  assert.equal(audit.href,"/workforce/activity-log",job);assert.equal(audit.area,"M34.activity",job);
  assert.deepEqual(audit.ids,["M34-S01","M34-S02"],job);
 }
 assert.equal(featureStatuses({audit:ok(["m34:activity_all"])})["M34.activity"],"available");
 assert.match(read(LIB+"bindings/audit.ts"),/read:\(\)=>auditList\("events",100\)/);
 const page=read(UI+"Register.tsx");
 assert.match(page,/page==="audit"&&<p className="fnote">[^\n]*This page shows the latest 100 entries[^\n]*\n\s*<Link className="lnk" href="\/workforce\/activity-log">/);
 assert.match(page,/Cette page montre les 100 dernières écritures/);
});

test("3. a drawn tool is a button only when a service carries it out: the two dead buttons are gone",()=>{
 const page=read(UI+"Register.tsx");
 assert.match(page,/s\.tools\.filter\(x=>BINDINGS\[page\]\?\.tools\?\.\[x\.id\]\)\.map\(/);
 assert.doesNotMatch(page,/\{s\.tools\.map\(/);
 // The drawing still has them; no binding gives them a service, so the page does not show them.
 const drawn=Object.fromEntries(Object.entries(SPEC.screens).flatMap(([k,s])=>s.tools.map(t=>[k+"."+t.id,t.en])));
 assert.equal(drawn["health.telemetry"],"Explore logs and traces");assert.equal(drawn["apps.catalogue"],"View API catalogue");
 assert.doesNotMatch(read(LIB+"bindings/reliability.ts"),/telemetry\s*:/);assert.doesNotMatch(read(LIB+"bindings/integrations.ts"),/catalogue\s*:/);
 // The two that work stay.
 assert.match(read(LIB+"bindings/audit.ts"),/tools:\{verify:/);assert.match(read(LIB+"bindings/reliability.ts"),/tools:\{now:/);
});

test("4. Service health reads the measures by the service's own names and shows the server and the links on the drawn page, once",()=>{
 const kinds=read("services/reliability-core/src/main/java/org/medicuria/reliability/domain/Domain.java").match(/SIGNAL_KINDS=Set\.of\(([^)]*)\)/)[1];
 const binding=read(LIB+"bindings/reliability.ts");
 for(const kind of ["LATENCY_P95_MS","BACKLOG","SATURATION_PCT"]){assert.ok(kinds.includes('"'+kind+'"'),kind);assert.ok(binding.includes("sig."+kind),kind);}
 assert.doesNotMatch(binding,/responseMs|capacityPct|sig\.backlog/);
 assert.match(binding,/is shown above this list\./);assert.match(binding,/est affiché au-dessus de cette liste\./);assert.doesNotMatch(binding,/is under Other forms/);
 const page=read(UI+"Register.tsx");
 assert.match(page,/page==="health"&&phase!=="forbidden"&&phase!=="signin"&&<HealthPanels\/>/);
 assert.match(page,/page==="health"\?<ServerShownAbove\.Provider value=\{true\}>\{below\}<\/ServerShownAbove\.Provider>:below/);
 assert.match(read(RL+"HealthPanels.tsx"),/<RlScope><ServerPanel\/><ServiceLinks\/><\/RlScope>/);
 const health=read(RL+"Health.tsx");
 assert.match(health,/const above=useContext\(ServerShownAbove\)/);
 assert.equal(health.match(/<ServerPanel\/>/g).length,2);
 for(const m of health.matchAll(/[^\n]*<ServerPanel\/>[^\n]*/g))assert.match(m[0],/\{!above&&<><ServerPanel\/><ServiceLinks\/><\/>\}/,"shown by the Health screen only when the page above does not show them");
 const ui=read(RL+"ui.tsx");
 assert.match(ui,/export function RlScope\(/);assert.match(ui,/export const ServerShownAbove=createContext\(false\)/);
 // The frame of the reliability screens still gives its heading and language box.
 assert.match(ui,/export function RlFrame\([\s\S]*<h1>\{screenLabel\(SCREEN\[active\],lang\)\}<\/h1>/);
});

test("5. a restore asks in front, naming the backup and what it does; the backup check says that the server checks",()=>{
 const runs=read(RL+"BackupRuns.tsx");
 assert.match(runs,/r\.status==="APPROVED"&&<ActionButton label=\{t\("bk\.runAction"\)\}[^\n]*onClick=\{\(\)=>setAsking\(r\)\}/,"the row button only opens the question");
 assert.equal(runs.match(/restore-requests\/\$\{r\.id\}\/execution/g).length,1,"the restore is sent from one place: the question");
 const ask=runs.slice(runs.indexOf("<InFrontDialog open={asking!==null}"));
 assert.match(ask,/restore-requests\/\$\{r\.id\}\/execution/);
 for(const w of ["Run this restore?","Lancer cette restauration ?","partWord(lang,asking.target)","takenAt(asking)","empty restore database","base de restauration vide","runs once","ne se lance qu’une fois","Do not run","Ne pas lancer"])assert.ok(ask.includes(w),w);
 // What the question says is what the service does: the backup is loaded into the target's restore database, refused when it is not empty.
 const service=read("services/reliability-core/src/main/java/org/medicuria/reliability/LogicalBackupService.java");
 assert.match(service,/loads it into the target's restore database/);assert.match(service,/restore_target_not_empty/);

 const binding=read(LIB+"bindings/reliability.ts");
 assert.doesNotMatch(binding,/restoreReadinessEvidence:s\(v\.res\)/,"Passed or Failed is no longer sent as the evidence");
 assert.match(binding,/verify:\{noReason:true,instead:\[EVIDENCE\]/);
 assert.match(binding,/restoreReadinessEvidence:s\(v\.evidence\)\.trim\(\)/);
 assert.match(binding,/x\.length>=3&&x\.length<=160\?null:"evidence_length"/);assert.ok(SAYS.evidence_length?.[0]&&SAYS.evidence_length?.[1]);
 assert.match(service,/evidence\.length\(\)>=3&&evidence\.length\(\)<=160/,"the same limits as the service");
 assert.match(binding,/You do not choose the result\./);assert.match(binding,/Vous ne choisissez pas le résultat\./);
 assert.match(binding,/r\.data\?\.status==="VERIFIED"\?CHECK_PASSED:CHECK_FAILED/,"the form says what the server found");
 const verify=SPEC.screens.backups.acts.find(a=>a.id==="verify");
 assert.equal(stepLabel("backups",verify,"en"),"Check the backup file");assert.equal(stepLabel("backups",verify,"fr"),"Contrôler le fichier de sauvegarde");
 assert.match(read(UI+"Register.tsx"),/fields:binding\?\.acts\?\.\[a\.id\]\?\.instead\?\?a\.fields\?\?\[\]/);
 // Last restore test: from what the list carries (the state and who checked), never an empty column.
 assert.match(binding,/restore:testWord\(r,ctx\)/);assert.doesNotMatch(binding,/restore:""/);
 assert.match(binding,/"Pas encore testée":"Not tested yet"/);
 assert.match(read("services/reliability-core/src/main/java/org/medicuria/reliability/BackupService.java"),/static final String BK="SELECT [^"]*status,recorded_by,verified_by/);
});

test("6. the four planning registers say what they are, name the real pages, and stand last in their menu group",()=>{
 assert.deepEqual(Object.keys(PLANNING).sort(),["facility","locations","publications","services"]);
 const known=new Set(json("apps/web/lib/app-shell/catalog.json").groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>s.route))));
 const statuses=featureStatuses({});
 for(const [page,plan] of Object.entries(PLANNING)){
  assert.ok(SPEC.screens[page],page);
  for(const text of plan.say){assert.ok(text.length>60,page);}
  assert.match(plan.say[0],/planning register/);assert.match(plan.say[1],/registre de planification/);
  assert.ok(plan.open.length>=2,page);
  for(const l of plan.open){
   assert.ok(l.label[0]&&l.label[1]&&l.icon,page);
   assert.match(l.href,/^\/workforce\/[a-z-]+(\/[a-z-]+)*(\?[a-zA-Z=&-]+)?$/,l.href+": plain words, no screen code");
   const path=l.href.split("?")[0];
   assert.ok(known.has(path)||path==="/workforce/hr/list/units",l.href);
   assert.ok(/^M\d\d$/.test(l.area)||Object.hasOwn(statuses,l.area),l.area+" is a right the shell knows");
  }
 }
 const hrefs=page=>PLANNING[page].open.map(l=>l.href.split("?")[0]);
 assert.ok(hrefs("facility").includes("/workforce/admissions/bed-board")&&hrefs("facility").includes("/workforce/hr/list/units"));
 assert.ok(hrefs("locations").includes("/workforce/admissions/bed-board"));
 assert.ok(PLANNING.services.open.some(l=>l.href==="/workforce/billing/billing-account?tab=prices"));
 assert.ok(PLANNING.publications.open.some(l=>l.href.endsWith("view=settings&section=history")));
 // The pages the buttons name exist: the HR list of departments, and the areas and the history of the control panel.
 assert.match(read("apps/web/lib/hr/people/catalogue.ts"),/"key":"units"[^\n]*"Departments and units"/);
 assert.match(read("apps/web/components/facility-configuration/SettingsArea.tsx"),/profile:\["areaProfile","areaTree","areaPoints"/);
 assert.match(read("apps/web/components/facility-configuration/text.ts"),/DECIDE:SectionKey\[\]=\["approvals","workflows",\.\.\.SECTIONS,"history"\]/);
 const page=read(UI+"Register.tsx");
 assert.match(page,/<Head icon=\{s\.icon\} title=\{name\}[^\n]*\n\s*<PlanningNotice page=\{page\} lang=\{lang\}\/>/,"at the top of the page, under its heading");
 assert.match(page,/plan\.open\.filter\(l=>access\?\.\[l\.area\]!=="role"\)/,"no button to a page that would refuse this job");
 assert.match(page,/"Registre de planification":"Planning register"/);
 // Nothing is deleted: the four lines are still in both menus, after every other line of Hospital set-up.
 const names=["Facility hierarchy","Locations","Service catalogue","Configuration changes"];
 for(const job of ADMINS){
  const group=nav.drawn[job].sections.find(s=>s.en==="Hospital set-up").items.map(i=>i.en);
  assert.deepEqual(group.slice(-4),names,job);
  assert.deepEqual(group.slice(0,-4),["Beds and wards","Prices","Insurance payers and plans","Hospital catalogues","Opening stock"],job);
  for(const n of names)assert.ok(line(job,n).ids?.length,n);
 }
 assert.equal(items("JOB-ITADMINISTRATOR").length,54,"every line kept");assert.equal(items("R39").length,28);
});

test("7. the Modules page shows the release gate from what the shell knows, and names or sets no reference",()=>{
 const page=read(CP+"Modules.tsx");
 assert.match(page,/export const gateClosed=\(id:string,on:boolean,statuses:[^)]*\):boolean=>on&&GATED\.has\(id\)&&statuses\?\.\[id\]==="off"/);
 assert.match(page,/const GATED=new Set\(catalog\.groups\.flatMap\(g=>g\.modules\)\.filter\(m=>m\.gated\)\.map\(m=>m\.id\)\)/);
 assert.match(page,/Waiting for the hospital’s release reference/);assert.match(page,/En attente de la référence de mise en service de l’hôpital/);
 assert.match(page,/\{gated\?<Pill tone="warn" icon=\{Hourglass\}>/);
 assert.doesNotMatch(page,/AUTHORIZATION_REF|MEDICURIA_/);
 // The shell marks a gated module without its reference "off" (module-status.mjs), which is what the page reads.
 assert.match(read("apps/web/lib/app-shell/module-status.mjs"),/if\(module\.gated&&!moduleAuthorized\(module\.id,env\)\)return STATUS\.OFF;/);
 const gated=json("apps/web/lib/app-shell/catalog.json").groups.flatMap(g=>g.modules).filter(m=>m.gated).map(m=>m.id);
 for(const id of ["M14","M17","M20"])assert.ok(gated.includes(id),id);
});

test("8. the history of settings is searched by setting as one types, and printed through the one print engine",()=>{
 const page=read(CP+"History.tsx");
 assert.match(page,/export const settingFits=/);
 assert.match(page,/<input type="search" value=\{typed\}[^\n]*onChange=\{e=>\{setTyped\(e\.target\.value\);setPage\(0\);\}\}/);
 assert.match(page,/\.filter\(l=>\(!category\|\|l\.section===category\|\|l\.also===category\)&&fits\(l,typed\)\)/);
 assert.match(page,/narrowed&&more&&found\.length<\(page\+1\)\*SHOWN\?/,"a search that found too little can look further back, like a category");
 assert.match(page,/import \{printRegister\} from "\.\.\/\.\.\/print\/print-register"/);
 assert.match(page,/<Head about="history"[^\n]*>\n[^\n]*\n\s*<button type="button" className="button-secondary" aria-haspopup="dialog" disabled=\{!found\.length\} onClick=\{printList\}><Printer aria-hidden="true"\/>\{tr\("Print list","Imprimer la liste"\)\}<\/button>\n\s*<\/Head>/,"the page action stands in the page head");
 assert.match(page,/printRegister\(\{title:t\.history,filters:chosen,table:\{columns:\[/);
 assert.doesNotMatch(page,/window\.print\(/);
 // The matching itself, run as the page runs it.
 const fold=text=>text.normalize("NFD").replace(/\p{M}+/gu,"").toLowerCase();
 const settingFits=new Function("fold","return "+page.match(/export const settingFits=([\s\S]*?\n\};)/)[1].replace(/:\{name:string;lines:string\[\];area:string\}|:string|:boolean/g,"").replace(/;$/,""))(fold);
 const one={name:"Délai de paiement",lines:["30 → 45"],area:"Billing and cashier"};
 assert.equal(settingFits(one,"delai"),true);assert.equal(settingFits(one,"PAIEMENT billing"),true);assert.equal(settingFits(one,"45"),true);
 assert.equal(settingFits(one,"pharmacy"),false);assert.equal(settingFits(one,"  "),true);
});

test("9. the incident form asks for nothing it throws away: the service takes no owner at declaration",()=>{
 assert.match(read("services/reliability-core/src/main/java/org/medicuria/reliability/IncidentService.java"),/public record Declare\(String title,String severity,String serviceKey,String impact\)\{\}/);
 assert.ok(SPEC.screens.incidents.f.find(f=>f.k==="owner").req,"the drawing asks for it");
 const binding=read(LIB+"bindings/reliability.ts");
 assert.match(binding,/create:\{without:\["owner"\],about:\["The person who takes the incident in hand becomes its owner\."/);
 assert.match(read(UI+"Register.tsx"),/fields:\[\.\.\.s\.f\.filter\(f=>!make\?\.without\?\.includes\(f\.k\)\),\.\.\.\(make\?\.add\?\?\[\]\)\]/);
 assert.match(read("services/reliability-core/src/main/java/org/medicuria/reliability/IncidentService.java"),/owner_id=COALESCE\(owner_id,\?\)/,"the person who acknowledges it becomes the owner");
});

test("10. the words say what happens: who accepts a link, approve, publish, withdraw; no column of one repeated word",()=>{
 const accounts=read(UI+"StaffAccounts.tsx");
 assert.match(accounts,/Waiting for the hospital director to accept/);assert.match(accounts,/En attente d’acceptation par le directeur de l’hôpital/);
 assert.doesNotMatch(accounts,/Waiting for Human Resources to accept|Human Resources were asked to link/);
 // Accepting needs the right to approve staff records, which the director's job holds.
 assert.match(read("services/hr-payroll-core/src/main/java/org/medicuria/hr/ProfileService.java"),/public Reply decideLink\(Actor a,UUID cmd,UUID id,LinkDecision d\)\{\s*a\.require\(Perm\.STAFF_APPROVE\);/);
 const act=(page,id)=>SPEC.screens[page].acts.find(a=>a.id===id);
 assert.deepEqual(["en","fr"].map(l=>stepLabel("templates",act("templates","send"),l)),["Approve","Approuver"]);
 assert.deepEqual(["en","fr"].map(l=>stepLabel("templates",act("templates","ok"),l)),["Publish","Publier"],"two steps never carry one name");
 const templates=read(LIB+"bindings/templates.ts");
 assert.match(templates,/send:\{about:\[[^\n]*run:async row=>opsTransition\("M31",row,"APPROVE"\)\}/);assert.match(templates,/ok:\{about:\[[^\n]*run:async row=>opsTransition\("M31",row,"PUBLISH"\)\}/);
 assert.deepEqual(["en","fr"].map(l=>stepLabel("consents",act("consents","ask"),l)),["Withdraw consent","Retirer le consentement"]);
 assert.match(read(LIB+"bindings/privacy.ts"),/ask:\{noReason:true,about:\["This withdraws the consent now\.[^\n]*directives\/"\+row\.key\+"\/revoke"/);
 // Other pages keep the drawing's words.
 assert.equal(stepLabel("publications",act("publications","send"),"en"),"Send for approval");
 const reviews=read(LIB+"bindings/reviews.ts");
 assert.doesNotMatch(reviews,/Not recorded|Non enregistré/);assert.match(reviews,/columns:\["who","grant","due"\]/);
 assert.deepEqual(listColumns(SPEC.screens.reviews,["who","grant","due"]).map(f=>f.en),["Person","Access held","Review by"]);
});
