/**
 * Links in the menu: one address per task, no patient data in it, and an unknown task never lights up the wrong entry.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolveScreenId,isNavigableStatus} from "../apps/web/lib/app-shell/navigation-contract.mjs";
const read=p=>readFileSync(p,"utf8");
const catalog=JSON.parse(read("apps/web/lib/app-shell/catalog.json"));
const screens=[...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))];
// 261 canonical screens plus the later registered ones (M19-S08, M20-S07, the ward round M04-S08 and the screens the registers added since): 273 in all.
const TOTAL=273;
test("every screen ID has its own stable and distinct navigation destination",()=>{
 assert.equal(screens.length,TOTAL);
 assert.equal(new Set(screens.map(s=>s.id)).size,TOTAL);
 assert.equal(new Set(screens.map(s=>s.route)).size,TOTAL);
 for(const s of screens)assert.equal(resolveScreenId(catalog,s.route),s.id,s.id+" -> "+s.route);
});
test("all M18 portal task deep links are distinct, valid and patient-data-free",()=>{
 for(const s of screens.filter(s=>s.id.startsWith("M18-")&&s.id!=="M18-S07")){
  const href=s.route+"?lang=fr";
  assert.equal(resolveScreenId(catalog,href),s.id);
  assert.equal(href.includes("patientId"),false);
 }
 assert.equal(resolveScreenId(catalog,"/portal/patient"),"M18-S01");
 assert.equal(resolveScreenId(catalog,"/portal/patient?screen=M18-S99"),null);
});
test("M19 deep links preserve task identity despite accessibility anchors",()=>{
 for(let i=1;i<=7;i++){
  const id="M19-S0"+i;
  assert.equal(resolveScreenId(catalog,"/workforce/revenue/billing?screen="+id+"#app-content"),id);
  assert.equal(resolveScreenId(catalog,"/workforce/revenue/billing#S0"+i),id);
 }
 assert.equal(resolveScreenId(catalog,"/workforce/revenue/billing"),"M19-S01");
});
test("an invalid task is not displayed as the wrong active screen",()=>{
 assert.equal(resolveScreenId(catalog,"/workforce/revenue/billing?screen=M19-S99"),null);
 assert.equal(resolveScreenId(catalog,"/workforce/revenue/billing?screen=M18-S01"),null);
 assert.equal(resolveScreenId(catalog,"/invalid"),null);
});
test("unavailable roles and modules do not expose navigable menu links",()=>{
 for(const s of ["role","off","setup","signin","unreachable"])assert.equal(isNavigableStatus(s),false);
 for(const s of ["available","check"])assert.equal(isNavigableStatus(s),true);
});
test("the source uses URL/history and immutable route tasks, not path-only guesses",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 const m18=read("apps/web/components/patient-portal/PatientPortal.tsx");
 const m19=read("apps/web/components/billing-and-cashier/BillingWorkbench.tsx");
 assert.ok(shell.includes("resolveScreenId(catalog,currentHref)"));
 assert.ok(shell.includes("screen.id===activeScreenId"));
 assert.ok(shell.includes("navigation-intent"));
 assert.ok(shell.includes("--nav-top"));
 assert.ok(m18.includes("popstate")&&m18.includes("window.history.pushState"));
 assert.ok(m19.includes("popstate")&&m19.includes("window.history.pushState"));
});

test("operational runtime map reconciles every distinct task destination with the catalog",()=>{
 const map=JSON.parse(read("registers/navigation-runtime-map-v1.json"));
 assert.equal(map.expectedCount,TOTAL);
 assert.equal(map.verifiedCount,0);
 assert.equal(map.entries.length,TOTAL);
 assert.deepEqual(new Set(map.entries.map(x=>x.screenId)),new Set(screens.map(x=>x.id)));
 for(const row of map.entries){
  const entry=screens.find(x=>x.id===row.screenId);
  assert.equal(row.href,entry.route,row.screenId);
  assert.equal(resolveScreenId(catalog,row.href),row.screenId);
 }
 assert.equal(map.entries.find(x=>x.screenId==="M18-S07").shell,"workforce");
 assert.equal(map.entries.find(x=>x.screenId==="M18-S01").shell,"portal");
});
test("M19 billing page initializes an exact query task and rejects unknown task",()=>{
 const page=read("apps/web/app/workforce/revenue/billing/page.tsx");
 assert.ok(page.includes("notFound()"));
 assert.ok(page.includes("searchParams"));
 assert.ok(page.includes("<BillingWorkbench initial={initial}/>"));
});

test("portal language navigation preserves the current non-sensitive task",()=>{
 const l=read("apps/web/components/patient-portal/PatientPortalLocaleLink.tsx");
 const p=read("apps/web/components/patient-portal/PatientPortal.tsx");
 const gate=read("apps/web/components/patient-portal/PatientPortalGate.tsx");
 const entry=read("apps/web/components/patient-portal/PatientPortalEntry.tsx");
 // The link keeps the address the person is on (the screen is part of that address) and changes only ?lang; no identifier or form value is added to it.
 assert.ok(l.includes('u.searchParams.set("lang",next)')&&l.includes("u.pathname+u.search"));
 assert.ok(!/localStorage|sessionStorage|cookie/.test(l));
 assert.ok(l.includes("medicuria:navigation-change"));
 assert.ok(gate.includes("(await cookies()).has(name)"));
 assert.ok(gate.includes("<PatientPortalEntry locale={locale} initial={initial} present={present} configured={name!==null}"));
 assert.ok(entry.includes("<PatientPortalLocaleLink locale={locale} initial={initial}"));
 assert.ok(entry.includes("present?<PatientPortal initial={initial} initialLocale={locale}"));
 assert.ok(p.includes("changeLocale"));
});
