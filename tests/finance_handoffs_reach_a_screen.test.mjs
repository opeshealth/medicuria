// Work that was ready in the services and that nothing started: stock journals into the accounts, due reports, messages sent again, a stop confirmed again
// and insurer payments placed in an account. Source-level; the PostgreSQL rules are in StoresJournalImportPgTest and AnalyticsPgIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isAllowed,safeQuery} from "../apps/web/lib/billing-and-cashier/proxy-policy.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const U="2f0c6a52-3a53-4d3e-9a53-1f0f8b1c2d3e";
const CX="apps/web/components/billing-and-cashier/cx/",OPS="services/operations-core/",AN="services/analytics-core/";
const page=read(CX+"FinanceHandOffs.tsx");

test("the browser reaches the finance hand-offs and nothing that decides who receives messages",()=>{
 for(const p of ["ledger/stores-journal","relay/deliveries","worklists/uncleared-settlements"])assert.ok(isAllowed("GET",p),p);
 for(const p of ["ledger/stores-journal/import",`relay/deliveries/${U}/requeue`,`invoices/${U}/allocations/${U}/clear-settlement`])assert.ok(isAllowed("POST",p),p);
 for(const p of ["relay/consumers","relay/consumers/X/approve","relay/consumers/X/retire","relay/deliveries"])assert.ok(!isAllowed("POST",p),p);
 assert.ok(!isAllowed("GET","relay/consumers"));
 assert.equal(safeQuery(new URLSearchParams("state=DEAD"),"relay/deliveries").get("state"),"DEAD");
});

test("each list is on a page, in both languages, as the shared table",()=>{
 const books=read(CX+"Books.tsx"),accounts=read(CX+"Accounts.tsx"),words=read(CX+"words.ts")+read(CX+"refusal-words.ts");
 assert.ok(books.includes("<StoresJournalState")&&books.includes("<FailedMessages/>"));
 assert.ok(accounts.includes("<InsurerMoneyToClear"));
 assert.equal(page.match(/<table /g).length,page.match(/<table className="list-rows cx-tb">/g).length);
 const said=[...page.matchAll(/\bw\("([^"]+)"\)/g)].map(m=>m[1]);
 for(const [,list] of page.matchAll(/\{\[("[^\]]+")\]\.map\(h=>/g))said.push(...list.split(",").map(x=>x.slice(1,-1)));
 said.push(...[...page.matchAll(/^const ABOUT.*$/gm)][0][0].match(/:"([^"]+)"/g).map(x=>x.slice(2,-1)));
 assert.ok(said.length>40);
 for(const k of said)assert.ok(words.includes(JSON.stringify(k)+":")||words.includes("["+JSON.stringify(k)+","),"French for: "+k);
});

test("the import interval is a hospital setting, on as shipped and off at 0",()=>{
 const spec=read(OPS+"src/main/java/org/medicuria/operations/FacilitySettings.java").match(/SettingSpec\.number\("stores_journal_import_minutes"[\s\S]*?,(\d+),(\d+),(\d+)\)/);
 const s=JSON.parse(read("registers/facility-settings.d/m19-stores-journal-import.json"))[0];
 assert.deepEqual(spec.slice(1).map(Number),[s.default,s.min,s.max]);assert.equal(s.default,15);assert.equal(s.min,0);
});

test("the workers learn the facilities through an id-only function and can be undone",()=>{
 for(const [dir,name,fn] of [[OPS,"V1996__m19_stores_journals_import_themselves","m19_stores_journal_scopes"],[AN,"V018__m28_reports_run_by_themselves","m28_report_work"]]){
  const up=read(dir+"db/migration/"+name+".sql"),down=read(dir+"db/undo/U"+name.slice(1)+".sql");
  assert.match(up,new RegExp("REVOKE ALL ON FUNCTION \\S+"+fn));assert.ok(down.includes("DROP FUNCTION")&&down.includes(fn));
  for(const [,what] of up.matchAll(/CREATE (?:POLICY|INDEX) (\w+)/g))if(what!=="operations_scoped_domain")assert.ok(down.includes(what),what);
 }
 const w=read(AN+"src/main/java/org/medicuria/analytics/ReportWorker.java");
 for(const step of ["runDue","processQueued","expireDue"])assert.ok(w.includes("reports."+step+"("),step);
});

test("a stop that was not confirmed is sent again, not settled a second time",()=>{
 const drawn=read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx"),old=read("apps/web/components/pharmacy/PharmacyWorkbench.tsx");
 assert.ok(drawn.includes('+"/retry-stop"')&&drawn.includes("Renvoyer l’arrêt"));
 assert.ok(old.includes('retryStop?"/retry-stop":"/resolution"'));
});
