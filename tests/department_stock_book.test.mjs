// Owner, 28 December 2026: each department holds its own stock (medicines and the other things it needs), asks the stores for it from the department
// pages, and sees what it holds and its history: received, used, adjusted, returned, expired, with who and when.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const OPS="services/operations-core/src/main/java/org/medicuria/operations/";

test("the book is only ever added to, PostgreSQL works out what is held, and never below nothing",()=>{
 const sql=read("services/operations-core/db/migration/V1850__m22_department_stock_book.sql");
 assert.match(sql,/kind IN\('RECEIVED','USED','RETURNED','EXPIRED','ADJUSTED'\)/);
 assert.match(sql,/IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'the stock book of a department is only ever added to'/);
 assert.match(sql,/NEW\.balance_after:=held;/);assert.match(sql,/IF held<0 THEN RAISE EXCEPTION/);
 assert.match(sql,/CREATE UNIQUE INDEX department_stock_movements_command_once[^\n]+\(cell_id,facility_id,actor_id,command_id\)/,"a repeated request adds no line");
 for(const t of ["department_stock_balances","department_stock_movements"])assert.ok(sql.includes("'"+t+"'"),t+" has forced row-level security");
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/TO medicuria_operations_runtime/);
 assert.match(sql,/GRANT SELECT,INSERT ON medicuria_operations\.department_stock_movements TO medicuria_operations_runtime;/,"no UPDATE, no DELETE on the book");
 assert.match(sql,/m39_attach_cell_write_fence\(\)/);
 const undo=read("services/operations-core/db/undo/U1850__m22_department_stock_book.sql");
 assert.match(undo,/a department wrote in its stock book: keep V1850/);
});

test("a confirmed delivery enters the stock of the department, for supplies and for medicines, and a count goes through the book",()=>{
 assert.match(read(OPS+"StockRequestService.java"),/if \(got > 0\) DepartmentStockService\.receivedItem\(jdbc, a, \(String\) r\.get\("unit_code"\)/);
 assert.ok(!read(OPS+"StockRequestService.java").includes("SET cupboard_quantity=LEAST(cupboard_quantity+?"),"the cupboard figure follows the book, it is not written beside it");
 assert.match(read(OPS+"MedicineRequestService.java"),/DepartmentStockService\.receivedMedicine\(jdbc, a, \(String\) r\.get\("unit_code"\)/);
 assert.match(read(OPS+"StockOfficeService.java"),/DepartmentStockService\.countedItem\(jdbc, a, /);
});

test("the service checks the right and the membership, writes the audit in the same transaction, and takes nothing that is not there",()=>{
 const s=read(OPS+"DepartmentStockService.java");
 assert.equal((s.match(/a\.require\("m22:request"\);/g)??[]).length,4);
 assert.match(s,/public Map<String, Object> record\([\s\S]+requests\.requireMember\(a, code, false\);[\s\S]+insufficient_department_stock[\s\S]+requests\.audit\(a, "DEPARTMENT_STOCK_" \+ req\.kind\(\)/);
 assert.match(s,/if \(change < 0 && held \+ change < 0\)/,"a line written by hand never takes what is not there, also when doses took the book below zero");
 assert.match(s,/static final Set<String> BY_HAND = Set\.of\("USED", "RETURNED", "EXPIRED", "ADJUSTED"\);/,"a delivery is never written by hand");
 const api=read(OPS+"DepartmentStockApi.java");
 assert.match(api,/@RequestMapping\("\/api\/v1\/operations\/M22\/stores\/department-stock"\)/);assert.match(api,/requireAuthoritativeGrant/);
});

test("goods sent back are in one place: the stores are told of a return, and a return they receive leaves the book",()=>{
 const s=read(OPS+"DepartmentStockService.java"),c=read(OPS+"StockControlService.java"),page=read("apps/web/components/stock-requests/DepartmentStock.tsx");
 assert.match(s,/if \("RETURNED"\.equals\(req\.kind\(\)\)\) tellStores\(a, code, /);assert.match(s,/'RETURN','department-stock'/);
 assert.match(s,/if \(from\.isEmpty\(\)\) return;/,"a batch is never invented");
 assert.match(s,/fields->>'fromBook' IS NOT NULL", a\.cell\(\), a\.facility\(\), reference\)\.isEmpty\(\)\) return;/,"a return the department wrote is not taken twice");
 assert.match(c,/if\("ISSUE"\.equals\(kind\)\)DepartmentStockService\.issuedItem\(jdbc,actor,unit,item,[^\n]+\n\s+else DepartmentStockService\.returnedItem\(jdbc,actor,unit,item,/);
 assert.match(page,/line\.storesTold\?w\.storesTold:w\.storesNotTold/);
});

test("the contract names the operations, and the proxy lets through exactly those of the browser",()=>{
 const paths=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stock-requests-v1.json")).paths;
 const base="/api/v1/operations/M22/stores/department-stock/{unitCode}";
 assert.deepEqual(Object.keys(paths[base]),["get"]);assert.deepEqual(Object.keys(paths[base+"/movements"]),["get","post"]);
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.match(proxy,/extraGet\.push\(new RegExp\("\^M22\/stores\/department-stock\/"\+stockReqUnit\+"\(\?:\/movements\)\?\$"\)\);/);
 assert.match(proxy,/extraPost\.push\(m22DepartmentBook\);/);
 assert.deepEqual(Object.keys(paths[base+"/article-settings"]),["post"]);
 assert.match(proxy,/extraPost\.push\(new RegExp\("\^M22\/stores\/department-stock\/"\+stockReqUnit\+"\/article-settings\$"\)\);/);
 // The doses come from the clinical service with its own identity: a browser can never write one.
 assert.deepEqual(Object.keys(paths["/api/v1/operations/M22/stores/department-stock/doses"]),["post"]);
 assert.equal((proxy.match(/department-stock/g)??[]).length,3);assert.ok(!/department-stock\/doses/.test(proxy));
});

test("the page has its words in English and French, and its form asks what the server asks",async()=>{
 const {DEPARTMENT_STOCK_TEXT:T,changeText,noteNeeded}=await import("../apps/web/lib/stock-requests/department-stock-text.ts");
 assert.deepEqual(Object.keys(T.en).sort(),Object.keys(T.fr).sort());
 for(const k of Object.keys(T.en))if(typeof T.en[k]==="string"&&!["article","note","actions"].includes(k))assert.notEqual(T.en[k],T.fr[k],k);
 for(const k of ["RECEIVED","USED","RETURNED","EXPIRED","ADJUSTED","CORRECTED"]){assert.ok(T.en.kinds[k]);assert.ok(T.fr.kinds[k]);}
 assert.equal(changeText(10),"+10");assert.equal(changeText(-3),"\u22123");assert.equal(changeText(0),"0");
 assert.equal(noteNeeded("USED",2,5),false);assert.equal(noteNeeded("EXPIRED",1,5),true);assert.equal(noteNeeded("RETURNED",1,5),true);
 assert.equal(noteNeeded("ADJUSTED",5,5),false);assert.equal(noteNeeded("ADJUSTED",4,5),true);
 const page=read("apps/web/components/stock-requests/DepartmentStock.tsx");
 assert.match(page,/<table className="list-rows" data-department-stock>/);assert.match(page,/<table className="list-rows" data-department-book>/);
 assert.match(page,/href=\{REQUESTS\+"\/new"\}/,"the head asks the stores from the department page");
 assert.match(read("apps/web/components/hr/people/MyDepartment.tsx"),/href="\/workforce\/stock-requests\/department-stock" data-my-department-stock=""/);
 assert.match(read("apps/web/app/workforce/stock-requests/department-stock/page.tsx"),/guardDepartmentPage\(\)/);
});
