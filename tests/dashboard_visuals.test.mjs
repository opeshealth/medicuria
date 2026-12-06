// Overview visuals of the management and finance dashboards: built only from figures the board read; unknown figures are not drawn as zero.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {OFFICE_DASHBOARDS} from "../apps/web/lib/dashboards/office.mjs";
const ctx={lang:"en",now:new Date("2026-12-06T10:00:00Z"),digits:{}};
const visual=(board,id)=>OFFICE_DASHBOARDS[board].visuals.find(v=>v.id===id);

test("occupancy ring uses the service's own percentage and says the beds in words",()=>{
 const v=visual("management","occupancy");
 const out=v.build({census:{facility:{occupancyPercent:62.5,occupied:5,bedsInService:8}}},ctx);
 assert.equal(out.value,62.5);assert.match(out.centerText,/62\.5 %/);assert.match(out.caption,/5 of 8 beds/);
 assert.equal(v.build({census:{facility:{}}},ctx),null,"an unknown percentage is not drawn as 0");
});
test("patient movements bar lists every figure, including zeros",()=>{
 const out=visual("management","flow").build({flow:{facility:{admissions:3,discharged:0,transfersOut:1,deceased:0}}},ctx);
 assert.deepEqual(out.segments.map(s=>[s.key,s.value]),[["in",3],["out",0],["tr",1],["dc",0]]);
 assert.equal(visual("management","flow").build({flow:{}},ctx),null);
});
test("claims and invoices bars count what was read",()=>{
 const c=visual("finance","claims").build({claims:[{status:"SUBMITTED"},{status:"SUBMITTED"},{status:"PAID"}]},ctx);
 assert.equal(c.segments.reduce((s,g)=>s+g.value,0),3);
 const i=visual("finance","invoices").build({invoices:[{disputeOpen:true},{},{}]},ctx);
 assert.deepEqual(i.segments.map(s=>s.value),[2,1]);
 assert.throws(()=>visual("finance","claims").build({claims:"x"},ctx));
});
test("the kit visuals are flat: no shadow, gradient or animation",()=>{
 const css=readFileSync(new URL("../apps/web/components/dashboards/kit/visuals.module.css",import.meta.url),"utf8").replace(/\/\*[\s\S]*?\*\//g,"");
 for(const bad of ["box-shadow","gradient","animation","transition","backdrop-filter","#"])assert.ok(!css.includes(bad),"found "+bad);
});
test("the office dashboard renders the visuals section",()=>{
 const src=readFileSync(new URL("../apps/web/components/dashboards/office/OfficeDashboard.tsx",import.meta.url),"utf8");
 assert.match(src,/board\.visuals/);assert.match(src,/<VisualView /);
});
