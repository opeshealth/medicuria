// The way of a stand-in to the decisions they were given, and the warning about an earlier record. No database.
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import test from "node:test";
import {decisionsOf,earlierOverlaps,mayOpenDirectorView,runningFor,STAND_IN_PAGES,STAND_IN_PATH} from "../apps/web/lib/hr/stand-in-pages.mjs";
import {screenIdForHref} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const sql=read("services/identity/db/director_stand_in_v1.sql");
const from=sql.indexOf("(1,'STAFF_CHANGES'");
const codes=[...sql.slice(from,sql.indexOf("$$;",from)).matchAll(/\(\d+,'([A-Z_]+)','/g)].map(m=>m[1]);

test("every decision that can be handed over has its page, and every page exists",()=>{
 assert.equal(codes.length,20);assert.deepEqual(Object.keys(STAND_IN_PAGES).sort(),[...codes].sort());
 const director=read("apps/web/components/analytics/director/shared.tsx").match(/const ALL:View\[\]=\[([^\]]*)\]/)[1];
 for(const [code,ways] of Object.entries(STAND_IN_PAGES)){
  // the release has its list on the stand-in's own page
  if(code==="RELEASE_UNPAID")assert.match(read("apps/web/components/hr/StandInPage.tsx"),/codes\.includes\("RELEASE_UNPAID"\)[^\n]*<DischargesWaiting/);else assert.ok(ways.length,code);
  for(const [,href,en,fr] of ways){
   const path=href.split("?")[0],view=new URL(href,"http://x").searchParams.get("view");
   assert.ok(en&&fr,code);assert.ok(existsSync(new URL("../apps/web/app"+path+"/page.tsx",import.meta.url))||screenIdForHref(path),href);
   if(path==="/workforce/analytics/director")assert.ok(director.includes('"'+view+'"'),href);
  }
 }
});
test("a stand-in opens only the director's pages of the picked decisions",()=>{
 assert.ok(mayOpenDirectorView(["PURCHASES"],"approvals"));assert.ok(mayOpenDirectorView(["BUDGETS"],"account"));
 for(const view of ["home","money","account","settings","delegation","announce","staff",null,""])assert.ok(!mayOpenDirectorView(["PURCHASES"],view),String(view));
 for(const view of ["settings","delegation","announce","home"])assert.ok(!mayOpenDirectorView(codes,view),view+" is never handed over");
 assert.ok(!mayOpenDirectorView(["RELEASE_UNPAID"],"approvals"));assert.ok(!mayOpenDirectorView([],"approvals"));
 const page=read("apps/web/app/workforce/analytics/director/page.tsx");
 assert.ok(page.indexOf("if(!mayOpenDirectorView(given")>0&&page.indexOf("if(!mayOpenDirectorView(given")<page.indexOf("roleProfile:\"R38A\""),"asked before the page is drawn");
});
test("only the person's own running period counts",()=>{
 const item=(person_id,state,decisions)=>({person_id,state,decisions});
 const page={items:[item("a","ACTIVE",["LEAVE","PAYROLL"]),item("a","ACTIVE",["LEAVE"]),item("a","UPCOMING",["STOCK"]),item("a","ENDED",["STOCK"]),item("a","WAITING",["STOCK"]),item("b","ACTIVE",["BUDGETS"])]};
 assert.deepEqual(decisionsOf(runningFor(page,"a")),["LEAVE","PAYROLL"]);
 for(const [p,who] of [[page,null],[null,"a"],[{},"a"],[{items:[]},"a"]])assert.deepEqual(runningFor(p,who),[]);
 assert.match(read("apps/web/components/app-shell/stand-in-link.tsx"),/runningFor\(d,person\)/);assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/useStandInLink\(/);
 assert.ok(existsSync(new URL("../apps/web/app"+STAND_IN_PATH+"/page.tsx",import.meta.url)));
});
test("an earlier record over the same days and decisions is pointed out",()=>{
 const hr={from:"HR",starts:"2027-01-05",ends:"2027-01-10",open:true,decisions:["LEAVE"]},acting={from:"ACTING",starts:"2027-01-05",ends:"2027-01-10",open:true};
 assert.deepEqual(earlierOverlaps([hr,acting],"2027-01-10","2027-01-12",["LEAVE"]),[hr]);
 assert.deepEqual(earlierOverlaps([hr,acting],"2027-01-01","2027-01-05",["PURCHASES"]),[acting]);
 assert.deepEqual(earlierOverlaps([hr,acting],"2027-01-11","2027-01-12",["LEAVE","PURCHASES"]),[]);
 assert.deepEqual(earlierOverlaps([hr,acting],"2027-01-05","2027-01-06",["REPORTS"]),[]);
 assert.deepEqual(earlierOverlaps([{...hr,open:false},{...acting,from:"NAMED"}],"2027-01-05","2027-01-06",["LEAVE","STOCK"]),[]);
 assert.deepEqual(earlierOverlaps([hr],"","",["LEAVE"]),[]);
});
