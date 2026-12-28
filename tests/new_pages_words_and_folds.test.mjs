// What the walk of the new pages of 27 December found: raw codes on the screen, a fold without its sign, button words nobody could read.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const web=f=>readFileSync(new URL("../apps/web/"+f,import.meta.url),"utf8").replace(/\r\n/g,"\n");

test("a kind of leave is shown by its name on every page of the staff office",()=>{
 for(const f of ["Home","MyDepartment","StaffFile","StaffWork"]){const s=web("components/hr/people/"+f+".tsx");assert.match(s,/leaveWords\(/,f);assert.doesNotMatch(s,/\{\w+\.leaveType\}/,f);}
 const mine=web("components/dashboards/doctor/drawn/ProfileTabs.tsx");assert.doesNotMatch(mine,/\{r\.leaveType\}|\{x\.code\}<|t:b\.leaveType/);
});
test("the papers of a stock request and the stock card say names and days, not codes",()=>{
 const print=web("components/stock-requests/StockRequestPrint.tsx");
 assert.match(print,/useStockUnitNames\(office,lang\)/);assert.match(print,/unitName\(r\.unitCode\)/);
 const card=web("components/stock-office/Stock360.tsx");
 assert.match(card,/stockDay\(m\.occurredAt,fr\?"fr":"en",facilityDayOf\),codeWord\(m\.movement/);
 assert.match(web("components/stock-office/StockLivePages.tsx"),/stockDay\(r\.expiryDate,acts\.lang,facilityDayOf\)/);
});
test("the stock item names its class, and two cards stand under each other on a phone",()=>{
 assert.match(web("components/record-detail/OperationsItemDetail.tsx"),/key==="stockClass"\)return stockClassName\(text,lang\)/);
 assert.match(web("app/globals.css"),/@media\(max-width:900px\)\{\.cx-grid3\.cx-grid3\.cx-grid3\{grid-template-columns:minmax\(0,1fr\)\}\}/);
});
test("a printed list of the pharmacy stock is offered only to who may read the stock",()=>{
 const s=web("components/print-lists/lists/pharmacy.ts"),status=web("lib/app-shell/module-status.mjs");
 assert.equal(s.match(/module:"M13",read:"pharmacyStock"/g)?.length,6);assert.match(status,/"read\.pharmacyStock":\["pharmacy",\["pharmacy\.read"\]\]/);
});
test("a fold in a register form shows that it opens; the main button of the documents pages keeps its own colour",()=>{
 const css=web("components/drawn-support/support.module.css");
 assert.match(css,/summary::before\{content:""/);assert.match(css,/details\[open\]>summary::before/);
 assert.match(web("app/documents/document-catalog.css"),/:not\([^)]*\.button-primary/);
});

test("who may not decide a staff request reads why, never that the service did not answer; a half-read file is not printed",async()=>{
 const {refusalText}=await import("../apps/web/lib/identity-and-access/staff-accounts.ts");
 for(const code of ["YOU_PREPARED_IT","IT_IS_YOURS","HUMAN_RESOURCES_DECIDES","SECOND_ADMINISTRATOR_DECIDES"])for(const l of ["en","fr"])assert.doesNotMatch(refusalText(l,code),/did not answer|pas répondu/,code);
 assert.match(refusalText("en","anything_else"),/did not answer/);
 assert.match(web("components/support-clinics/register/Workspace.tsx"),/label=\{w\.print\} off=\{conn\?\.parts&&parts===undefined\?w\.loading:null/);
});
