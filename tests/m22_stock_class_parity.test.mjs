/**
 * The kinds of goods the store may hold are the same in the web app and the service, with the same refusals in both languages.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const java=read("services/operations-core/src/main/java/org/medicuria/operations/domain/StockClassGuard.java");
const data=JSON.parse(read("apps/web/lib/stores-stock-classes.json"));
const flows=JSON.parse(read("apps/web/lib/operations-screen-flows.json")).flows;
const wb=read("apps/web/components/OperationsWorkbench.tsx");
const panel=read("apps/web/components/StoresControlPanel.tsx");
const catalog=read("services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java");

function javaClasses(){
 const m=/NON_MEDICATION_CLASSES=Set\.of\(([^)]*)\)/s.exec(java);
 assert.ok(m,"NON_MEDICATION_CLASSES not found in StockClassGuard.java");
 return [...m[1].matchAll(/"([A-Z_]+)"/g)].map(x=>x[1]);
}
test("UI stock-class list equals the backend closed list (no drift)",()=>{
 const be=javaClasses();
 assert.ok(be.length>0);
 assert.deepEqual(data.classes.map(c=>c.id).sort(),[...be].sort());
 for(const c of data.classes){assert.ok(c.en.length>2&&c.fr.length>2,c.id);assert.notEqual(c.en,c.fr);}
});
test("UI refusal codes equal the backend codes and have EN and FR text",()=>{
 const be=new Set([...java.matchAll(/WorkflowViolation\("(m22_[a-z_]+)"\)/g)].map(x=>x[1]));
 assert.deepEqual(new Set(Object.keys(data.refusalCodes)),be);
 assert.equal(be.size,3);
 for(const [k,v] of Object.entries(data.refusalCodes)){assert.ok(v.en&&v.fr&&v.en!==v.fr,k);}
});
test("stockClass is an allowed backend field and shown on every screen that creates stock items",()=>{
 assert.ok(/Module\("M22"[\s\S]*?"stockClass"/.test(catalog));
 for(const s of ["M22-S01","M22-S02","M22-S03"]) assert.ok(flows[s].fields.includes("stockClass"),s);
 for(const s of ["M22-S04","M22-S05"]) assert.ok(!flows[s].fields.includes("stockClass"),s);
});
test("selector is a labelled required select fed from the shared list, never a hardcoded copy",()=>{
 assert.ok(wb.includes("STOCK_CLASSES.map"));
 assert.ok(wb.includes('<select id={id} name={field.key}')&&wb.includes('htmlFor={id}'));
 assert.ok(wb.includes('required={prefix==="create"&&recordType==="STOCK_ITEM"}'));
 for(const c of data.classes.map(x=>x.id)){assert.ok(!wb.includes('"'+c+'"')&&!panel.includes('"'+c+'"'),"hardcoded "+c);}
 assert.ok(wb.includes("m22RefusalMessage")&&panel.includes("m22RefusalMessage"));
});
