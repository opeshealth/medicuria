/**
 * Staff see names and reasons, not codes: services by name, an empty list explained, and a button that is off says why.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {serviceWords} from "../apps/web/lib/service-words.ts";
import {serviceName} from "../apps/web/lib/scheduling/client.ts";
const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");

test("a service is shown by name in the reader's language, never by its code",()=>{
 const code={resource_code:"SYNTHETIC_GENERAL_CLINIC"};
 assert.equal(serviceName(code,"en"),"General clinic");
 assert.equal(serviceName(code,"fr"),"Consultation générale");
 assert.equal(serviceName({resource_code:"EYE_ROOM_4"},"en"),"Eye room 4");
 assert.equal(serviceName({...code,resource_name_en:"Room 2",resource_name_fr:"Salle 2"},"fr"),"Salle 2","the hospital's own name comes first");
 assert.equal(serviceName({resource_code:"ROOM_X",name_en:"Quiet room"},"fr"),"Quiet room","a typed name in the other language beats a code");
 assert.equal(serviceName(null,"en"),"");
 assert.equal(serviceWords("OPD2","en"),"OPD2");
 assert.equal(serviceWords("Salle Bleue","fr"),"Salle Bleue");
});

test("an empty list that nobody searched does not ask for another search",()=>{
 assert.match(read("billing-and-cashier/cx/Kit.tsx"),/:q\|\|chip!=="All"\?<Empty[^\n]*Change the search or the filter\./);
 assert.match(read("billing-and-cashier/cx/Kit.tsx"),/title=\{empty\|\|w\("Nothing here"\)\}\/>/);
 assert.match(read("dashboards/office/reception-kit.tsx"),/!emptyIsState&&\(q\|\|chip!=="all"\)&&<span>\{t\.changeSearch\}/);
 assert.match(read("billing-and-cashier/cx/words.ts"),/"Nothing here":/);
});

test("a main button that is off says why in visible words",()=>{
 assert.match(read("dashboards/doctor/DoctorDashboard.tsx"),/className=\{styles\.attendStatus\}[^\n]*data-doctor-attend-why>\{nextWords\}/);
 assert.match(read("pharmacy/drawn/PharmacyDrawnPages.tsx"),/data-why-off/);
 assert.match(read("pharmacy/PharmacyWorkbench.tsx"),/className=\{drawn\.why\}/);
});

test("doctor chart bars are coloured with fill, and Inpatients keeps its actions in the heading row",()=>{
 assert.match(read("dashboards/doctor/drawn/drawn.module.css"),/\.colBar\{fill:var\(--chart-blue\)\}/);
 const page=read("dashboards/doctor/drawn/DoctorInpatients.tsx");
 assert.doesNotMatch(page,/<Links /);
 assert.match(page,/id="ip-title" actions=\{<>/);
});
test("a patient without a bed or without an accepted admission is told what to do, in both languages",async()=>{
 const {serverMessage}=await import("../apps/web/lib/clinical/server-message.ts");
 for(const code of ["encounter_not_in_bed","admission_not_approved"])for(const lang of ["en","fr"]){const words=serverMessage(code,lang);assert.doesNotMatch(words,/_|support code/);assert.match(words,/\bbed\b|\blit\b/);}
});
