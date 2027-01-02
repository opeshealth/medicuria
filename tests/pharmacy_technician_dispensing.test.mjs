// Pharmacy technicians dispense at the counter (22 December 2026): what the job may do, what stays with the pharmacist, and that both the
// service and the screens hold the same line. The service's behaviour itself is tested in PharmacyPgIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {pharmacySettingBody,DISPENSING_KEYS} from "../apps/web/lib/pharmacy/settings.ts";
import roleNav from "../apps/web/lib/app-shell/role-nav.mjs";
import {moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";
import {pharmacyRoute} from "../apps/web/components/pharmacy/drawn/route.ts";

const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const rows=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
const held=(who,audience)=>rows.filter(r=>r[0]===who&&r[1]===audience).flatMap(r=>r[3].split(","));
const RELEASE=["medication:release:request","medication:release:consume","medication:release:read","medication:release:confirm"];

test("the technician job holds every right of the counter, on both services",()=>{
 for(const p of ["pharmacy.dispense",...RELEASE])assert.ok(held("pharmtech","pharmacy").includes(p),p);
 for(const p of ["patient:read","allergy:read","medication:read","medication:facility",...RELEASE])assert.ok(held("pharmtech","clinical").includes(p),p);
 assert.ok(held("pharmtech","operations").includes("m22:request"));
 // "care" is what gives the job, and so every person who holds it, the patients registered at the facility.
 for(const who of ["pharmtech","pharmacist"])assert.ok(rows.some(r=>r[0]===who&&r[1]==="clinical"&&r[2]==="care"&&r[3].includes("allergy:read")),who);
 assert.match(read("deploy/synthetic/init/job-accounts.catalog"),/^jobpharmacytechnician\|Pharmacy technician\|pharmtech;$/m,"the job copies these rights and nothing else");
});

test("the technician job never gets a pharmacist's or an approver's right",()=>{
 const all=rows.filter(r=>r[0]==="pharmtech").flatMap(r=>r[3].split(","));
 for(const p of ["pharmacy.exception.resolve","pharmacy.stock.approve","pharmacy.config.review","pharmacy.substitution.approve","medication:override","allergy:record","medication:prescribe"])assert.ok(!all.includes(p),p);
});

test("the service and the web recognise a technician by the same missing right",()=>{
 const service=read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java");
 assert.match(service,/static boolean technician\(Actor a\)\{return !a\.grants\(\)\.contains\(Perm\.EXCEPTION_RESOLVE\);\}/);
 assert.match(read("apps/web/lib/app-shell/load-shell-state.ts"),/includes\("pharmacy\.dispense"\)\?null:known\.pharmacy\.includes\("pharmacy\.exception\.resolve"\)\?"pharmacist":"technician"/);
 const words=read("apps/web/lib/clinical/server-message.ts");
 for(const code of ["pharmacist_required","technician_dispensing_off","allergy_needs_pharmacist","allergy_status_unread"]){assert.ok(service.includes(`"${code}"`),code);assert.match(words,new RegExp(` ${code}:p\\("[^"]+","[^"]+"\\)`),code+" in English and French");}
});

test("the hospital's switch is on until it is changed, and is registered",()=>{
 assert.ok(DISPENSING_KEYS.includes("TECHNICIAN_MAY_DISPENSE"));
 assert.deepEqual(pharmacySettingBody("DISPENSING",{key:"TECHNICIAN_MAY_DISPENSE"}),{required:true});
 assert.deepEqual(pharmacySettingBody("DISPENSING",{key:"TECHNICIAN_MAY_DISPENSE",required:"false"}),{required:false});
 const entry=JSON.parse(read("registers/facility-settings.d/pharmacy-technician-dispense.json"))[0];
 assert.equal(entry.default,true);assert.equal(entry.key,"m13.dispensing.technicianMayDispense");
});

test("the technician's menu opens the dispensing pages and keeps the pages it had",()=>{
 const menu=roleNav.drawn["JOB-PHARMACYTECHNICIAN"],ids=menu.sections.flatMap(x=>x.items).flatMap(i=>i.ids??[]);
 for(const id of ["M13-S01","M13-S02","M08-S01","M13-S06","M13-S07","M22-S01","M22-S03","M21-S01","M37-S01","G-S11"])assert.ok(ids.includes(id),id);
 for(const id of ["M13-S03","M33-S01"])assert.ok(!ids.includes(id),id+" is not a technician's page");
 for(const item of menu.sections.flatMap(x=>x.items))assert.ok(item.en&&item.fr&&item.icon,JSON.stringify(item));
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('drawnRole==="R12"&&shellState.pharmacyDispenser==="technician"'));
 assert.ok(existsSync(new URL("../apps/web/components/pharmacy/drawn/route.ts",import.meta.url)));
});

test("the technician's Inventory and Procurement open the pharmacy's drawn pages, not the general stores forms",()=>{
 const items=roleNav.drawn["JOB-PHARMACYTECHNICIAN"].sections.flatMap(x=>x.items),of=id=>items.filter(i=>i.ids?.includes(id));
 const pharmacist=roleNav.drawn["JOB-PHARMACIST"].sections.flatMap(x=>x.items).find(i=>i.ids?.includes("M22-S01"));
 assert.equal(of("M22-S01").length,1);
 for(const k of ["en","fr","href","area"])assert.equal(of("M22-S01")[0][k],pharmacist[k],k);
 assert.equal(of("M21-S01")[0].en,"Request medicines from the store");
 assert.deepEqual(pharmacyRoute("M21-S01",{}),{page:"procurement"});
 assert.deepEqual(pharmacyRoute("M22-S01",{}),{page:"inventory"});
 // No address is kept back from the drawn pages for this job: the exception that opened the general forms is gone.
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('pharmacyTechnician&&!("none" in pharmacyRoute('));
 assert.ok(!page.includes("M21-|M22-S01$"));
 // What both pages ask of the service is a right this job already holds.
 for(const p of ["m22:request","m22:read"])assert.ok(held("pharmtech","operations").includes(p),p);
});

test("the technician still reaches the drawn purchase requisitions, from a worded button that needs the right to write one",()=>{
 for(const p of ["m21:read","m21:create"])assert.ok(held("pharmtech","operations").includes(p),p);
 const page=read("apps/web/components/stores/PharmacyMedicineRequests.tsx");
 assert.match(page,/rights=useStockRights\(\[RAISES\]\),buys=/);
 // The hospital picks who raises a requisition; the right to write one answers when the stores could not be asked.
 assert.match(read("apps/web/components/stock-office/stock-who-may.ts"),/\[RAISES\]:"m21:create"/);
 assert.match(page,/buys&&<B icon=\{FilePlus\} href="\/workforce\/procurement\/purchase-requisitions">\{say\("Purchase requisitions","Demandes d’achat"\)\}/);
 // The page's own gate: procurement must be open to the job, which it is for a holder of any procurement right.
 assert.match(read("apps/web/components/stock-office/StockPageRoute.tsx"),/statuses\[area\];\n if\(access==="role"\|\|access==="off"\)redirect/);
 const module=JSON.parse(read("apps/web/lib/app-shell/catalog.json")).groups.flatMap(g=>g.modules).find(m=>m.id==="M21");
 const status=permissions=>moduleStatus(module,{[module.originEnv]:"set",MEDICURIA_M21_ENABLED:"true"},{signedIn:true,identityReady:true},{operations:{ok:true,permissions}});
 assert.equal(status(held("pharmtech","operations")),"available");
 assert.equal(status(["m22:read"]),"role");
});
