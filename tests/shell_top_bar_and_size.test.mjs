// The one top bar, sidebar, phone bar and page size (22 December 2026): what the drawings show and the live system did not.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const shell=read("apps/web/components/app-shell/AppShell.tsx"),css=read("apps/web/components/app-shell/app-shell.module.css"),globals=read("apps/web/app/globals.css");
const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
const {displaySize}=await import("../apps/web/lib/app-shell/display-size.ts");

test("every bar has the lock button, the pharmacist's too",()=>{
 assert.match(shell,/\{state\.signedIn&&<button type="button" className=\{styles\.barIcon\} onClick=\{\(\)=>void lockScreen\(\)\}/);
});
test("the person icon is filled, and the server state never shrinks to a bare dot",()=>{
 assert.match(css,/\.avatar svg\{[^}]*fill:currentColor/);
 assert.doesNotMatch(css,/\.avatar svg\{[^}]*fill:none/);
 assert.doesNotMatch(css,/\.online\{[^}]*font-size:0/);
});
test("the search text is not cut to make room for the key hint, and typing shows that Enter searches",()=>{
 assert.match(css,/\.search\{[^}]*flex-wrap:wrap[^}]*overflow:hidden/);
 assert.doesNotMatch(css,/max-width:1535px\)\{\.search kbd\{display:none\}\}/);
 assert.match(shell,/pressEnter:"Press Enter"/);assert.match(shell,/pressEnter:"Appuyez sur Entrée"/);
 assert.match(css,/\.searchType:placeholder-shown~\.enterHint/);
});
test("the hospital's and department's French names are used in French",()=>{
 assert.match(shell,/useHospitalName\(lang,state\.signedIn\)/);
 assert.match(shell,/departmentName\(me\?\.department\?\?null,lang\)/);
});
test("French menu words are the drawing's",()=>{
 for(const role of ["R01","R06","R08"]){
  const items=nav.drawn[role].sections.flatMap(s=>s.items);
  assert.equal(items.find(i=>i.en==="Handover").fr,"Relève",role);
  assert.equal(nav.drawn[role].sections.at(-1).fr,"Mon département",role);
 }
 assert.ok(nav.drawn.R01.sections.some(s=>s.fr==="Hospitalisés"));
});
test("the pharmacist's menu: Reports opens the pharmacy's own report page, Stock requests closes the pharmacy services",()=>{
 for(const role of ["R11","JOB-PHARMACIST"]){
  const report=nav.drawn[role].sections[0].items.find(i=>i.en==="Reports");
  assert.equal(report.href,"/workforce/pharmacy/clinical-release-review?view=reports");assert.equal(report.area,"M13");
 }
 const job=nav.drawn["JOB-PHARMACIST"];
 assert.equal(job.sections.length,2);assert.equal(job.sections[1].items.at(-1).en,"Request other items from the store");
});
test("a home that paints the hospital seal hides the shell's, and no drawing sheet brings a seal of its own",()=>{
 assert.match(css,/:has\(\[data-support-home\],\[data-seal-home\],\[style\*="--hospital-seal"\]\) \.watermark\{display:none\}/);
 const dir=new URL("../apps/web/styles/drawn/",import.meta.url);
 for(const f of fs.readdirSync(dir))assert.doesNotMatch(fs.readFileSync(new URL(f,dir),"utf8"),/mc-glass::before\{[^}]*data:image/,f);
});
test("the laboratory's menu has its Menu button, which leaves the icons",()=>{
 assert.match(shell,/data-shell-mini/);assert.match(css,/data-side="icons"/);
});
test("page size: as drawn unless the hospital chose large; one value, no release",()=>{
 assert.equal(displaySize({}),"drawn");assert.equal(displaySize({MEDICURIA_DISPLAY_SIZE:"large"}),"large");
 assert.equal(displaySize({MEDICURIA_DISPLAY_SIZE:"LARGE "}),"large");assert.equal(displaySize({MEDICURIA_DISPLAY_SIZE:"x"}),"drawn");
 for(const p of ["workforce","platform"])assert.match(read(`apps/web/app/${p}/layout.tsx`),/size=\{displaySize\(display\)\}/);
 assert.match(read("deploy/synthetic/compose.e2e.yaml"),/MEDICURIA_DISPLAY_SIZE: \$\{MEDICURIA_DISPLAY_SIZE:-drawn\}/);
});
test("the drawn size is for a desktop with a mouse only; the person's own Large text wins; print is untouched",()=>{
 const at=globals.indexOf('@media screen and (min-width:1024px) and (hover:hover) and (pointer:fine)');
 assert.ok(at>0);
 assert.match(globals.slice(at,at+300),/html:not\(\[data-medicuria-text-size="large"\]\):has\(\[data-page-size="drawn"\]\)\{--page-zoom:\.86\}/);
 assert.match(globals,/body\{zoom:var\(--page-zoom\)\}/);
 assert.match(globals,/html\[data-medicuria-text-size="large"\]\{--page-zoom:1\.125\}/);
});
test("what fills the window is measured in the zoomed page's own pixels",()=>{
 for(const p of ["components/app-shell/app-shell.module.css","components/ui/detail-panel.module.css","components/dashboards/kit/in-front-dialog.module.css"])
  assert.doesNotMatch(read("apps/web/"+p).replace(/\/\*[\s\S]*?\*\//g,""),/(?<!max-)height:100dvh|block-size:calc\(100dvh/,p);
 assert.match(shell,/header\.offsetHeight/);
});
test("a known department is named in French, a typed one stays as the hospital typed it; the pharmacy report address opens the report page",async()=>{
 const {departmentName}=await import("../apps/web/lib/service-names.ts");
 assert.equal(departmentName("General Medicine","fr"),"Médecine générale");assert.equal(departmentName("Laboratory Department","fr"),"Laboratoire");
 assert.equal(departmentName("Pavillon Saint Jean","fr"),"Pavillon Saint Jean");assert.equal(departmentName("General Medicine","en"),"General Medicine");assert.equal(departmentName(null,"fr"),null);
 const {pharmacyRoute}=await import("../apps/web/components/pharmacy/drawn/route.ts");
 assert.deepEqual(pharmacyRoute("M13-S03",{view:"reports"}),{page:"reports"});
});
