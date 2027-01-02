// The owner's pharmacy drawing (5-pharmacy.html, 13 December 2026, "a TOTAL REPLACEMENT of UI"): every drawn sidebar item of the pharmacist
// opens its drawn page and nothing else; screens the drawing does not have are not reachable for the pharmacist or the laboratory; the
// drawn pages use the drawing's own CSS, both languages, the platform list class, and keep the safety checks in the dispense drawer.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const web="apps/web/";
const dir=web+"components/pharmacy/drawn/";

/** route.ts and lab-drawn-route.ts are plain TypeScript with type-only imports: Node strips the types. */
const load=file=>import(new URL("../"+file,import.meta.url).href);

test("every item of the drawn pharmacist sidebar opens a drawn page, in the drawn order",async()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json")).drawn.R11;
 const items=nav.sections.flatMap(s=>s.items);
 // The opening stock file has a page of its own beside the drawn ones (owner, 28 December 2026: the stock is loaded from Excel).
 const own=items.findIndex(i=>i.href==="/workforce/pharmacy/opening-stock");assert.equal(items[own-1].en,"Inventory");items.splice(own,1);
 // So has the counter sale (owner, 2 January 2027: medicines sold without a prescription).
 const sale=items.findIndex(i=>i.href==="/workforce/pharmacy/counter-sales");assert.ok(sale>=0);assert.equal(items[sale].when,"sellsAtCounter");items.splice(sale,1);
 assert.deepEqual(items.map(i=>i.en),["Prescription Queue","Dispensing","Patient Medications","Drug Information","Inventory","Request medicines from the store","Reports","Medication Review","Counselling","Drug Interactions","Stock & Expiry","Returns & Waste","Users & Roles","Settings","Request other items from the store"]);
 assert.equal(nav.allAreas,false,"no All work areas: the drawing has none");
 const {pharmacyRoute}=await load(dir+"route.ts");
 const expected=["queue","dispensing","patients","druginfo","inventory","procurement","reports","review","counselling","interactions","stock","returns","users","settings","stockreq"];
 items.forEach((item,i)=>{
  const [id,query]=item.href?(()=>{const u=new URL(item.href,"https://x");const screen={"/workforce/pharmacy/medication-stock-and-expiry":"M13-S06","/workforce/pharmacy/clinical-release-review":"M13-S03"}[u.pathname];return [screen,Object.fromEntries(u.searchParams)];})():[item.ids[0],{}];
  assert.deepEqual(pharmacyRoute(id,query),{page:expected[i]},item.en);
 });
});

test("a record address opens the drawn page that holds it; any other screen is not reachable for the pharmacist",async()=>{
 const {pharmacyRoute}=await load(dir+"route.ts");
 const id="6f1c2a3b-1d2e-4f50-8a1b-1234567890ab";
 assert.deepEqual(pharmacyRoute("M13-S01",{order:id}),{page:"queue",focus:{order:id}});
 assert.deepEqual(pharmacyRoute("M13-S06",{medicine:"AMOX500"}),{page:"druginfo",focus:{medicine:"AMOX500"}});
 assert.deepEqual(pharmacyRoute("M13-S06",{batch:id}),{page:"inventory",focus:{batch:id}});
 assert.deepEqual(pharmacyRoute("M13-S06",{view:"expiry"}),{page:"stock",focus:{view:"expiry"}});
 assert.deepEqual(pharmacyRoute("M13-S06",{view:"out"}),{page:"stock",focus:{view:"out"}});
 assert.deepEqual(pharmacyRoute("M13-S03",{view:"interactions"}),{page:"interactions"});
 for(const x of ["M04-S01","M19-S01","M11-S01","M37-S01","M28-S02"])assert.deepEqual(pharmacyRoute(x,{}),{none:true},x);
 const page=read(web+"app/workforce/clinical/[screenId]/page.tsx");
 assert.match(page,/const pharmacyDrawn=drawnRole==="R11"\|\|/);
 const start=page.indexOf('if(pharmacyDrawn)'),block=page.slice(start,page.indexOf("// </total-pharmacy-lab>",start));
 assert.match(block,/if\("none" in route\)redirect\("\/workforce\?refused=1"\)/);
 assert.match(block,/if\(lab===null\)redirect\("\/workforce\?refused=1"\)/);
 // Kept pending owner decision (patient safety): the one old pharmacy screen left is the substitution flow, opened from the drawer's "Change medicine".
 assert.deepEqual(pharmacyRoute("M13-S02",{view:"substitution"}),{page:"substitution"});
 assert.deepEqual(pharmacyRoute("M13-S02",{}),{page:"dispensing"});
 // The workbench renders only its drawn flows for the pharmacist: substitution (pending owner decision, above) and the drawn detail pages (prescription, drug, batch, expiry, out of stock, interaction list), which are built inside it and read their record from the address.
  assert.deepEqual([...block.matchAll(/<PharmacyWorkbench [^>]*>/g)].map(m=>m[0]),['<PharmacyWorkbench screen="M13-S02"/>','<PharmacyWorkbench screen={screenId as PharmacyScreen} records={shellState.pharmacyRecords===true} approves={shellState.pharmacyAccounts===true} technician={pharmacyTechnician}/>','<PharmacyWorkbench screen="M13-S03"/>'],"only the substitution flow and the drawn detail pages");
 assert.match(block,/if\(route\.page==="substitution"\)return <PharmacyWorkbench screen="M13-S02"\/>;/);
 assert.doesNotMatch(block,/LabWorkbench/,"no older laboratory screen for these roles");
 const drawer=read(web+"components/pharmacy/drawn/dispense.tsx");
 assert.match(drawer,/onClick=\{\(\)=>onCare\("subst"\)\}>\{say\("Change medicine"/,"Change medicine opens its own drawer, as drawn, on the same prescription");
 // Lab result amendment (append-only correction of a verified result) stays reachable: the drawn Report panel's Correct.
 assert.match(read(web+"components/lab/drawn/LabFlow.tsx"),/post\("results\/"\+s\(r\.resultId\)\+"\/amendments"/);
 assert.match(block,/<LabDrawnScreen page=/);
 assert.match(read(web+"components/lab/LabPageRoute.tsx"),/<LabDrawnScreen page=\{page\}\/>/);
 const guard=read(web+"components/record-detail/guard.ts");
 assert.match(guard,/R11:\{prescription:/);assert.match(guard,/R15:\{labOrder:/);
});

test("the laboratory role reaches its drawn screens only, and every step is a drawn panel",async()=>{
 const {labRoute}=await load(web+"components/lab/lab-drawn-route.ts");
 for(const [x,pg] of [["M11-S01","samples"],["M11-S04","samples"],["M11-S05","worklist"],["M11-S06","worklist"],["M11-S07","results"],["M11-S08","results"],["M11-S09","results"]])assert.equal(labRoute(x),pg,x);
 assert.equal(labRoute("M28-S04"),"/workforce/laboratory/reports");
 for(const x of ["M13-S01","M04-S01","M19-S01"])assert.equal(labRoute(x),null,x);
 assert.equal(JSON.parse(read(web+"lib/app-shell/role-nav.json")).drawn.R15.allAreas,false);
 assert.match(read(web+"components/app-shell/AppShell.tsx"),/drawn\?\.allAreas!==false/);
 const flow=read(web+"components/lab/drawn/LabFlow.tsx"),frame=read(web+"components/lab/drawn/LabDrawnFrame.tsx");
 for(const route of ['"/accept"','"/call"','"/collect"','"/receive"','"/reject"','"/results"','"/supersede"','"/verifications"','"/report"','"/amendments"','"/attempts"','"/acknowledge"','post("orders",'])assert.ok(flow.includes(route),route);
 assert.match(flow,/checks\.length<2/,"two identity checks at collection");
 assert.match(flow,/readBackConfirmed:true/,"critical acknowledgement with read-back");
 assert.match(flow,/<CriticalAlert /,"the platform's one critical alert");
 assert.doesNotMatch(flow+frame,/LabWorkbench|LabPatientTask|LabSpecimenSteps|LabResultSteps|OrderList|BenchList/,"no older laboratory screen inside the drawn frame");
 assert.match(frame,/<\/Dw6>\s*\{awaiting&&!blocked&&<section[^>]*><ExpectedResultWorklist lang=\{lang\}\/>/,"the clinician follow-up list (not in the drawing) is outside the drawing's scope");
 assert.doesNotMatch(read(web+"components/lab/LabDrawnPages.tsx"),/TaskLink|screenPath\("M11-S0|patientsScope|"Still pending"|reportNames\[/);
});

test("the drawn pages are built from the drawing's own scoped sheet, flat, with the section 6 control sizes",()=>{
 const kit=read(dir+"kit.tsx"),classes=read(dir+"dw-classes.tsx"),css=read(dir+"pharmacy-drawn-overrides.module.css");
 // The drawing's rules come from its own scoped sheet (Dw5 loads styles/drawn/5-pharmacy.css); the screens emit its class names.
 assert.match(read(web+"components/drawn/Dw5.tsx"),/styles\/drawn\/5-pharmacy\.css/);
 assert.match(kit,/<Dw5 className=\{over\.host\}>/,"the frame is the drawing's scope");
 for(const [name,drawn] of [["q","ph-q"],["sec","ph-sec"],["line","ph-line"],["f","ph-f"],["check","ph-check"],["two","ph-two"],["paper","ph-paper"]])assert.match(classes,new RegExp(name+':"'+drawn+'"'),"the drawing's class "+drawn);
 // Only what section 6 and the app's place change is restated, after the drawing's sheet; colours only through tokens.
 assert.match(css,/\.host:global\(\.dw-5\) :global\(\.page\)\{position:static;width:auto;height:auto;overflow:visible/);
 assert.match(css,/\.host:global\(\.dw-5\) :global\(\.bar\) :global\(\.b\)\{height:44px\}/);
 assert.match(css,/\.host:global\(\.dw-5\) td :global\(\.b\)\{height:32px\}/);
 assert.match(css,/:focus-visible\{outline:3px solid var\(--link\)/);
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/#[0-9a-fA-F]{3,8}\b|rgba?\(/,"no colour literal: tokens only");
 assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g,""),/box-shadow|gradient|text-shadow/);
 const pages=read(dir+"PharmacyDrawnPages.tsx")+kit;
 assert.match(pages,/"list-rows",css\.tbl/,"every drawn table carries the platform list class");
 assert.doesNotMatch(read(dir+"PharmacyDrawnPages.tsx"),/PharmacyWorkbench|TabbedScreenStack|DrawnFirst/,"no old pharmacy screen is rendered under a drawn page");
 assert.ok(!existsSync(new URL("../"+dir+"pharmacy-pages.module.css",import.meta.url)),"the copied drawing sheet is gone: the drawing's own scoped sheet replaces it");
});

test("the dispense drawer keeps the safety checks",()=>{
 const d=read(dir+"dispense.tsx");
 assert.match(d,/usePatientAllergyStatus/,"allergy read");
 assert.match(d,/interactionScreen\//,"interaction screening");
 assert.match(d,/interactionReview\//,"interaction review recorded before the release");
 assert.match(d,/witnessRequired/,"controlled-medicine witness");
 assert.match(d,/release-consumption/,"second check by the service");
 assert.match(d,/scr\?\.blocked/,"a blocking interaction stops the dispense");
});

test("every drawn page title has English and French",()=>{
 const src=read(dir+"PharmacyDrawnPages.tsx");
 const block=src.slice(src.indexOf("PHARMACY_PAGE_TITLE"),src.indexOf("export function PharmacyDrawnPage"));
 const pairs=[...block.matchAll(/\["([^"]+)","([^"]+)"\]/g)];
 assert.equal(pairs.length,14);for(const [,en,fr] of pairs)assert.ok(en&&fr,en);
});
