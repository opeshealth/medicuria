// Pharmacy technicians dispense at the counter (22 December 2026): what the job may do, what stays with the pharmacist, and that both the
// service and the screens hold the same line. The service's behaviour itself is tested in PharmacyPgIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {pharmacySettingBody,DISPENSING_KEYS} from "../apps/web/lib/pharmacy/settings.ts";
import roleNav from "../apps/web/lib/app-shell/role-nav.mjs";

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
